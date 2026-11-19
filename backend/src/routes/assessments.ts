import { Router } from "express";
import { z } from "zod";
import { auditMutation } from "../audit";
import { asyncHandler } from "../asyncHandler";
import { requireRoles } from "../auth/middleware";
import { query } from "../db/query";
import { sql } from "../db/pool";
import { HttpError } from "../errors";
import { parseBody, nonEmptyString, idSchema } from "../validation";
import { notifyRoles, notifyUsers } from "../notifications";

const router = Router();
const managerRoles = ["MANAGER_IP", "SENIOR_MANAGER", "ADMIN"];
const commentWindows = {
  assessment: ["ASSESSMENT_SUMMARY", "PROTECTION_MECHANISM"],
  pbr: ["PBR_OVERVIEW", "PBR_INNOVATION", "PBR_COMMERCIAL", "PBR_ALIGNMENT", "PBR_OWNERSHIP", "PBR_COLLABORATORS", "PBR_AGREEMENTS"],
  patent: ["PATENT_PRIORART_SUMMARY", "PATENT_FILING_RECOMMENDATION", "PATENT_OA_SUMMARY"]
};

router.get("/", requireRoles(...managerRoles), asyncHandler(async (_req, res) => {
  const assessments = await query(`SELECT a.*,u.displayName AS assessorName,d.title AS disclosureTitle,
    mechanism.code AS mechanismCode,mechanism.name AS mechanismName
    FROM dbo.assessments a JOIN dbo.users u ON u.id=a.assessorId
    JOIN dbo.disclosures d ON d.id=a.disclosureId
    LEFT JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
    ORDER BY a.createdAt DESC`);
  res.json(assessments.recordset);
}));

router.get("/:id", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query(`SELECT a.*,d.title AS disclosureTitle,
    mechanism.code AS mechanismCode,mechanism.name AS mechanismName
    FROM dbo.assessments a JOIN dbo.disclosures d ON d.id=a.disclosureId
    LEFT JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId WHERE a.id=@id`,
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Assessment not found", "not_found");
  res.json(result.recordset[0]);
}));

router.post("/", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const { disclosureId, protectionMechanismId } = parseBody(z.object({
    disclosureId: idSchema,
    protectionMechanismId: idSchema
  }), req.body);
  const mechanism = await query("SELECT id FROM dbo.ProtectionMechanisms WHERE id=@id AND isActive=1",
    (request) => request.input("id", sql.Int, protectionMechanismId));
  if (!mechanism.recordset[0]) throw new HttpError(422, "Select an active protection mechanism", "invalid_protection_mechanism");
  const result = await query("INSERT dbo.assessments(disclosureId,assessorId,protectionMechanismId) OUTPUT inserted.* VALUES(@disclosureId,@assessorId,@protectionMechanismId)",
    (request) => request.input("disclosureId", sql.Int, disclosureId).input("assessorId", sql.Int, req.user!.id)
      .input("protectionMechanismId", sql.Int, protectionMechanismId));
  const assessment = result.recordset[0] as { id: number };
  await auditMutation(req.user!, "assessment.create", "assessment", assessment.id);
  res.status(201).json({ assessment });
}));

router.get("/:id/comments", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const windowKey = typeof req.query.windowKey === "string" ? req.query.windowKey.slice(0, 80) : null;
  const result = await query(
    `SELECT c.id,c.assessmentId,c.windowKey,c.comment,u.displayName AS commentedBy,c.createdAt
     FROM dbo.assessment_comments c JOIN dbo.users u ON u.id=c.commentedBy
     WHERE c.assessmentId=@id AND (@windowKey IS NULL OR c.windowKey=@windowKey) ORDER BY c.createdAt`,
    (request) => request.input("id", sql.Int, id).input("windowKey", sql.NVarChar(80), windowKey));
  res.json(result.recordset);
}));

router.post("/:id/comments", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({ windowKey: z.string().trim().min(1).max(80), comment: nonEmptyString.max(4000) }), req.body);
  const assessment = await query<{ status: string }>("SELECT status FROM dbo.assessments WHERE id=@id", (request) => request.input("id", sql.Int, id));
  if (!assessment.recordset[0]) throw new HttpError(404, "Assessment not found", "not_found");
  if (assessment.recordset[0].status === "SIGNED_OFF") throw new HttpError(409, "Signed-off assessments are immutable", "workflow_conflict");
  const result = await query("INSERT dbo.assessment_comments(assessmentId,windowKey,comment,commentedBy) OUTPUT inserted.* VALUES(@id,@windowKey,@comment,@userId)",
    (request) => request.input("id", sql.Int, id).input("windowKey", sql.NVarChar(80), body.windowKey)
      .input("comment", sql.NVarChar(sql.MAX), body.comment).input("userId", sql.Int, req.user!.id));
  await auditMutation(req.user!, "assessment.comment.create", "assessment", id, { windowKey: body.windowKey });
  res.status(201).json({ comment: result.recordset[0] });
}));

router.put("/:id/comments/:window", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const windowKey = parseBody(z.string().trim().min(1).max(80), req.params.window);
  const { comments } = parseBody(z.object({ comments: nonEmptyString.max(4000) }), req.body);
  const assessment = await query<{ status: string }>("SELECT status FROM dbo.assessments WHERE id=@id", (request) => request.input("id", sql.Int, id));
  if (!assessment.recordset[0]) throw new HttpError(404, "Assessment not found", "not_found");
  if (assessment.recordset[0].status === "SIGNED_OFF") throw new HttpError(409, "Signed-off assessments are immutable", "workflow_conflict");
  const result = await query("INSERT dbo.assessment_comments(assessmentId,windowKey,comment,commentedBy) OUTPUT inserted.* VALUES(@id,@windowKey,@comment,@userId)",
    (request) => request.input("id", sql.Int, id).input("windowKey", sql.NVarChar(80), windowKey)
      .input("comment", sql.NVarChar(sql.MAX), comments).input("userId", sql.Int, req.user!.id));
  await auditMutation(req.user!, "assessment.comment.create", "assessment", id, { windowKey });
  res.status(201).json({ comment: result.recordset[0] });
}));

router.put("/:id", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const { status } = parseBody(z.object({ status: z.enum(["IN_PROGRESS", "SUBMITTED"]) }).partial()
    .refine((value) => Object.keys(value).length > 0), req.body);
  const result = await query("UPDATE dbo.assessments SET status=COALESCE(@status,status),submittedAt=CASE WHEN @status='SUBMITTED' THEN SYSUTCDATETIME() ELSE submittedAt END,updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id AND seniorSignedAt IS NULL",
    (request) => request.input("id", sql.Int, id).input("status", sql.NVarChar(30), status ?? null));
  if (!result.recordset[0]) throw new HttpError(404, "Assessment not found or signed off", "not_found");
  await auditMutation(req.user!, "assessment.update", "assessment", id, { status });
  res.json({ assessment: result.recordset[0] });
}));

router.post("/:id/submit", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query("UPDATE dbo.assessments SET status='SUBMITTED',submittedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id AND status='IN_PROGRESS' AND seniorSignedAt IS NULL",
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(409, "Assessment cannot be submitted", "workflow_conflict");
  await auditMutation(req.user!, "assessment.submit", "assessment", id);
  await notifyRoles(["SENIOR_MANAGER"], "Assessment submitted", `Assessment ${id} is ready for senior-manager sign-off.`, "assessment", id);
  res.json({ assessment: result.recordset[0] });
}));

router.get("/:id/submit", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query("SELECT * FROM dbo.assessments WHERE id=@id",
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Assessment not found", "not_found");
  res.json({ assessment: result.recordset[0] });
}));

router.post("/:id/senior-signoff", requireRoles("SENIOR_MANAGER", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({
    decision: z.enum(["Suitable", "AdditionalInfoRequired", "NotRecommended"]),
    comments: nonEmptyString.max(4000)
  }), req.body);
  const assessment = await query<{ status: string; disclosureId: number }>("SELECT status,disclosureId FROM dbo.assessments WHERE id=@id",
    (request) => request.input("id", sql.Int, id));
  if (!assessment.recordset[0]) throw new HttpError(404, "Assessment not found", "not_found");
  if (assessment.recordset[0].status !== "SUBMITTED") throw new HttpError(409, "Submit the assessment before senior sign-off", "workflow_conflict");
  const modes = await query<{ hasPbr: boolean; hasPatent: boolean }>(
    "SELECT CASE WHEN EXISTS(SELECT 1 FROM dbo.pbr_assessments WHERE assessmentId=@id) THEN 1 ELSE 0 END AS hasPbr,CASE WHEN EXISTS(SELECT 1 FROM dbo.patent_assessments WHERE assessmentId=@id) THEN 1 ELSE 0 END AS hasPatent",
    (request) => request.input("id", sql.Int, id));
  const required = [...commentWindows.assessment,
    ...(modes.recordset[0].hasPbr ? commentWindows.pbr : []),
    ...(modes.recordset[0].hasPatent ? commentWindows.patent : [])];
  const comments = await query<{ windowKey: string }>("SELECT DISTINCT windowKey FROM dbo.assessment_comments WHERE assessmentId=@id",
    (request) => request.input("id", sql.Int, id));
  const existing = new Set(comments.recordset.map((item) => item.windowKey));
  const missing = required.filter((window) => !existing.has(window));
  if (missing.length) throw new HttpError(409, `Required comments are missing for: ${missing.join(", ")}`, "workflow_conflict");
  const result = await query("UPDATE dbo.assessments SET decision=@decision,decisionComments=@comments,seniorSignedBy=@userId,seniorSignedAt=SYSUTCDATETIME(),status='SIGNED_OFF',updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id AND seniorSignedAt IS NULL",
    (request) => request.input("id", sql.Int, id).input("decision", sql.NVarChar(40), body.decision)
      .input("comments", sql.NVarChar(sql.MAX), body.comments).input("userId", sql.Int, req.user!.id));
  if (!result.recordset[0]) throw new HttpError(409, "Assessment was already signed off", "workflow_conflict");
  await auditMutation(req.user!, "assessment.senior.signoff", "assessment", id, { decision: body.decision });
  const disclosure = await query<{ createdBy: number }>("SELECT createdBy FROM dbo.disclosures WHERE id=@id",
    (request) => request.input("id", sql.Int, assessment.recordset[0].disclosureId));
  const decisionMessage = `Assessment ${id} was signed off with decision: ${body.decision}.`;
  await notifyRoles(["MANAGER_IP"], "Assessment signed off", decisionMessage, "assessment", id);
  await notifyUsers(disclosure.recordset.map((row) => row.createdBy), "Assessment decision recorded", decisionMessage, "assessment", id);
  if (modes.recordset[0].hasPbr) {
    await notifyRoles(["MANAGER_IP"], "PBR assessment decision", `${decisionMessage} Review the PBR recommendation and next steps.`, "assessment", id);
    await notifyUsers(disclosure.recordset.map((row) => row.createdBy), "PBR decision recorded", `${decisionMessage} Follow the PBR application prompt if one is available.`, "assessment", id);
  }
  if (modes.recordset[0].hasPatent) {
    await notifyRoles(["MANAGER_IP"], "Patent assessment decision", `${decisionMessage} Review patent strategy and filing next steps.`, "assessment", id);
    await notifyUsers(disclosure.recordset.map((row) => row.createdBy), "Patent decision recorded", decisionMessage, "assessment", id);
  }
  res.json({ assessment: result.recordset[0] });
}));

export default router;
