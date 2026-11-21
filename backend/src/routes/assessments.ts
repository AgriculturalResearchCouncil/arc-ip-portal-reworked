import { Router } from "express";
import { z } from "zod";
import { auditMutation } from "../audit";
import { asyncHandler } from "../asyncHandler";
import { requireRoles } from "../auth/middleware";
import { query } from "../db/query";
import { getPool, sql } from "../db/pool";
import { HttpError } from "../errors";
import { parseBody, nonEmptyString, idSchema } from "../validation";
import { notifyRoles, notifyUsers } from "../notifications";
import { createAssessment } from "../workflow/createAssessment";

const router = Router();
const managerRoles = ["MANAGER_IP", "SENIOR_MANAGER", "ADMIN"];
const commentWindows = {
  assessment: ["ASSESSMENT_SUMMARY", "PROTECTION_MECHANISM"],
  pbr: ["PBR_PRIOR_VARIETY", "PBR_OVERVIEW", "PBR_INNOVATION", "PBR_COMMERCIAL", "PBR_ALIGNMENT", "PBR_OWNERSHIP", "PBR_COLLABORATORS", "PBR_AGREEMENTS"],
  patent: ["PATENT_PRIORART_SUMMARY", "PATENT_FILING_RECOMMENDATION"]
};

async function lockAssessment(transaction: sql.Transaction, id: number) {
  const result = await new sql.Request(transaction).input("id", sql.Int, id)
    .query<{ status: string; disclosureId: number; seniorSignedAt: Date | null; mechanismCode: string | null }>(
      `SELECT a.status,a.disclosureId,a.seniorSignedAt,m.code AS mechanismCode
       FROM dbo.assessments a WITH (UPDLOCK,HOLDLOCK)
       LEFT JOIN dbo.ProtectionMechanisms m ON m.id=a.protectionMechanismId WHERE a.id=@id`);
  if (!result.recordset[0]) throw new HttpError(404, "Assessment not found", "not_found");
  return result.recordset[0];
}

async function requirePriorReview(transaction: sql.Transaction, id: number, mechanismCode: string | null) {
  if (!mechanismCode) {
    throw new HttpError(409, "This assessment has no protection mechanism; create a new assessment for the appropriate type", "workflow_conflict");
  }
  if (mechanismCode === "PATENT") {
    const result = await new sql.Request(transaction).input("id", sql.Int, id).query<{ review: string | null }>(
      `SELECT j.value AS review FROM dbo.patent_assessments p
       CROSS APPLY OPENJSON(CASE WHEN ISJSON(p.priorArtJson)=1 THEN p.priorArtJson ELSE '{}' END) j
       WHERE p.assessmentId=@id AND j.[key]='writtenPriorArtReview' AND j.type=1`);
    if (!result.recordset[0]?.review?.trim()) {
      throw new HttpError(409, "Save a written patent prior-art review before submitting or signing off", "workflow_conflict");
    }
  } else if (mechanismCode === "PBR") {
    const result = await new sql.Request(transaction).input("id", sql.Int, id).query<{ hasAssessment: number; hasReview: number }>(
      `SELECT CASE WHEN EXISTS(SELECT 1 FROM dbo.pbr_assessments WHERE assessmentId=@id
         AND conclusion IN ('Suitable','AdditionalData','NotRecommended')
         AND isClarity IS NOT NULL AND isUniformity IS NOT NULL AND isStability IS NOT NULL AND isNovelty IS NOT NULL
         AND (conclusion<>'Suitable' OR (isClarity=1 AND isUniformity=1 AND isStability=1 AND isNovelty=1)))
         THEN 1 ELSE 0 END AS hasAssessment,
       CASE WHEN EXISTS(SELECT 1 FROM dbo.assessment_comments WHERE assessmentId=@id AND windowKey='PBR_PRIOR_VARIETY'
         AND LEN(LTRIM(RTRIM(comment)))>0) THEN 1 ELSE 0 END AS hasReview`);
    if (!result.recordset[0].hasAssessment) throw new HttpError(409, "Save the PBR assessment with a conclusion and all four protectability answers before submitting or signing off", "workflow_conflict");
    if (!result.recordset[0].hasReview) throw new HttpError(409, "Record a written prior-variety review before submitting or signing off", "workflow_conflict");
  }
}

async function saveComment(id: number, windowKey: string, comment: string, userId: number) {
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin();
  try {
    const assessment = await lockAssessment(transaction, id);
    if (assessment.status === "SIGNED_OFF" || assessment.seniorSignedAt) {
      throw new HttpError(409, "Signed-off assessments are immutable", "workflow_conflict");
    }
    const result = await new sql.Request(transaction).input("id", sql.Int, id).input("windowKey", sql.NVarChar(80), windowKey)
      .input("comment", sql.NVarChar(sql.MAX), comment).input("userId", sql.Int, userId)
      .query("INSERT dbo.assessment_comments(assessmentId,windowKey,comment,commentedBy) OUTPUT inserted.* VALUES(@id,@windowKey,@comment,@userId)");
    await new sql.Request(transaction).input("userId", sql.Int, userId).input("id", sql.Int, id)
      .input("details", sql.NVarChar(sql.MAX), JSON.stringify({ windowKey }))
      .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,'assessment.comment.create','assessment',@id,@details)");
    await transaction.commit();
    return result.recordset[0];
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function submitAssessment(id: number, userId: number, action: string) {
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin();
  try {
    const assessment = await lockAssessment(transaction, id);
    if (assessment.status !== "IN_PROGRESS" || assessment.seniorSignedAt) {
      throw new HttpError(409, "Assessment cannot be submitted", "workflow_conflict");
    }
    await requirePriorReview(transaction, id, assessment.mechanismCode);
    const result = await new sql.Request(transaction).input("id", sql.Int, id)
      .query("UPDATE dbo.assessments SET status='SUBMITTED',submittedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id");
    await new sql.Request(transaction).input("userId", sql.Int, userId).input("id", sql.Int, id)
      .input("action", sql.NVarChar(100), action)
      .input("details", sql.NVarChar(sql.MAX), JSON.stringify(action === "assessment.update" ? { status: "SUBMITTED" } : {}))
      .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,@action,'assessment',@id,@details)");
    await transaction.commit();
    return result.recordset[0];
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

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
  const assessment = await createAssessment(disclosureId, protectionMechanismId, req.user!.id);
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

router.get("/:id/decisions", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const assessment = await query("SELECT id FROM dbo.assessments WHERE id=@id", (request) => request.input("id", sql.Int, id));
  if (!assessment.recordset[0]) throw new HttpError(404, "Assessment not found", "not_found");
  const result = await query(
    `SELECT e.id,e.createdAt,u.displayName AS decidedBy,
       JSON_VALUE(e.detailsJson,'$.decision') AS decision,JSON_VALUE(e.detailsJson,'$.comments') AS comments
     FROM dbo.audit_events e JOIN dbo.users u ON u.id=e.userId
     WHERE e.resourceType='assessment' AND e.resourceId=@id
       AND e.action IN ('assessment.senior.signoff','assessment.senior.return')
     ORDER BY e.createdAt DESC,e.id DESC`,
    (request) => request.input("id", sql.Int, id));
  res.json(result.recordset);
}));

router.post("/:id/comments", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({ windowKey: z.string().trim().min(1).max(80), comment: nonEmptyString.max(4000) }), req.body);
  const comment = await saveComment(id, body.windowKey, body.comment, req.user!.id);
  res.status(201).json({ comment });
}));

router.put("/:id/comments/:window", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const windowKey = parseBody(z.string().trim().min(1).max(80), req.params.window);
  const { comments } = parseBody(z.object({ comments: nonEmptyString.max(4000) }), req.body);
  const comment = await saveComment(id, windowKey, comments, req.user!.id);
  res.status(201).json({ comment });
}));

router.put("/:id", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const { status } = parseBody(z.object({ status: z.enum(["IN_PROGRESS", "SUBMITTED"]) }).partial()
    .refine((value) => Object.keys(value).length > 0), req.body);
  if (status === "SUBMITTED") {
    const assessment = await submitAssessment(id, req.user!.id, "assessment.update");
    await notifyRoles(["SENIOR_MANAGER"], "Assessment submitted", `Assessment ${id} is ready for senior-manager sign-off.`, "assessment", id);
    res.json({ assessment });
    return;
  }
  const result = await query("UPDATE dbo.assessments SET status=COALESCE(@status,status),submittedAt=CASE WHEN @status='SUBMITTED' THEN SYSUTCDATETIME() ELSE submittedAt END,updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id AND seniorSignedAt IS NULL",
    (request) => request.input("id", sql.Int, id).input("status", sql.NVarChar(30), status ?? null));
  if (!result.recordset[0]) throw new HttpError(404, "Assessment not found or signed off", "not_found");
  await auditMutation(req.user!, "assessment.update", "assessment", id, { status });
  res.json({ assessment: result.recordset[0] });
}));

router.post("/:id/submit", requireRoles(...managerRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const assessment = await submitAssessment(id, req.user!.id, "assessment.submit");
  await notifyRoles(["SENIOR_MANAGER"], "Assessment submitted", `Assessment ${id} is ready for senior-manager sign-off.`, "assessment", id);
  res.json({ assessment });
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
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin();
  let disclosureId: number;
  let modes: { hasPbr: boolean; hasPatent: boolean };
  let signedAssessment: Record<string, unknown>;
  try {
    const assessment = await lockAssessment(transaction, id);
    if (assessment.status !== "SUBMITTED" || assessment.seniorSignedAt) {
      throw new HttpError(409, "Submit the assessment before senior sign-off", "workflow_conflict");
    }
    const modeResult = await new sql.Request(transaction).input("id", sql.Int, id)
      .query<{ hasPbr: boolean; hasPatent: boolean }>(
        "SELECT CASE WHEN EXISTS(SELECT 1 FROM dbo.pbr_assessments WHERE assessmentId=@id) THEN 1 ELSE 0 END AS hasPbr,CASE WHEN EXISTS(SELECT 1 FROM dbo.patent_assessments WHERE assessmentId=@id) THEN 1 ELSE 0 END AS hasPatent");
    modes = modeResult.recordset[0];
    if (body.decision !== "AdditionalInfoRequired") {
      await requirePriorReview(transaction, id, assessment.mechanismCode);
      const required = [...commentWindows.assessment,
        ...(modes.hasPbr ? commentWindows.pbr : []),
        ...(modes.hasPatent ? commentWindows.patent : [])];
      const comments = await new sql.Request(transaction).input("id", sql.Int, id)
        .query<{ windowKey: string }>("SELECT DISTINCT windowKey FROM dbo.assessment_comments WHERE assessmentId=@id");
      const existing = new Set(comments.recordset.map((item) => item.windowKey));
      const missing = required.filter((window) => !existing.has(window));
      if (missing.length) throw new HttpError(409, `Required comments are missing for: ${missing.join(", ")}`, "workflow_conflict");
    }
    const result = await new sql.Request(transaction).input("id", sql.Int, id).input("decision", sql.NVarChar(40), body.decision)
      .input("comments", sql.NVarChar(sql.MAX), body.comments).input("userId", sql.Int, req.user!.id)
      .query(`UPDATE dbo.assessments SET decision=@decision,decisionComments=@comments,
        seniorSignedBy=CASE WHEN @decision='AdditionalInfoRequired' THEN NULL ELSE @userId END,
        seniorSignedAt=CASE WHEN @decision='AdditionalInfoRequired' THEN NULL ELSE SYSUTCDATETIME() END,
        status=CASE WHEN @decision='AdditionalInfoRequired' THEN 'IN_PROGRESS' ELSE 'SIGNED_OFF' END,
        updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id`);
    await new sql.Request(transaction).input("userId", sql.Int, req.user!.id).input("id", sql.Int, id)
      .input("action", sql.NVarChar(100), body.decision === "AdditionalInfoRequired" ? "assessment.senior.return" : "assessment.senior.signoff")
      .input("details", sql.NVarChar(sql.MAX), JSON.stringify({ decision: body.decision, comments: body.comments }))
      .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,@action,'assessment',@id,@details)");
    disclosureId = assessment.disclosureId;
    signedAssessment = result.recordset[0];
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  const disclosure = await query<{ createdBy: number }>("SELECT createdBy FROM dbo.disclosures WHERE id=@id",
    (request) => request.input("id", sql.Int, disclosureId));
  if (body.decision === "AdditionalInfoRequired") {
    await notifyRoles(["MANAGER_IP"], "Assessment returned for revision",
      `Assessment ${id} requires additional information. Review the senior manager's comments.`, "assessment", id);
    res.json({ assessment: signedAssessment });
    return;
  }
  const decisionMessage = `Assessment ${id} was signed off with decision: ${body.decision}.`;
  await notifyRoles(["MANAGER_IP"], "Assessment signed off", decisionMessage, "assessment", id);
  await notifyUsers(disclosure.recordset.map((row) => row.createdBy), "Assessment decision recorded", decisionMessage, "assessment", id);
  if (modes.hasPbr) {
    await notifyRoles(["MANAGER_IP"], "PBR assessment decision", `${decisionMessage} Review the PBR recommendation and next steps.`, "assessment", id);
    await notifyUsers(disclosure.recordset.map((row) => row.createdBy), "PBR decision recorded", `${decisionMessage} Follow the PBR application prompt if one is available.`, "assessment", id);
  }
  if (modes.hasPatent) {
    await notifyRoles(["MANAGER_IP"], "Patent assessment decision", `${decisionMessage} Review patent strategy and filing next steps.`, "assessment", id);
    await notifyUsers(disclosure.recordset.map((row) => row.createdBy), "Patent decision recorded", decisionMessage, "assessment", id);
  }
  res.json({ assessment: signedAssessment });
}));

export default router;
