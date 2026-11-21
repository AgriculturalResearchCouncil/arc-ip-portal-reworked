import { Router } from "express";
import { z } from "zod";
import { auditMutation } from "../audit";
import { asyncHandler } from "../asyncHandler";
import { requireRoles } from "../auth/middleware";
import { query } from "../db/query";
import { getPool, sql } from "../db/pool";
import { HttpError } from "../errors";
import { parseBody, nonEmptyString, idSchema } from "../validation";
import { upload } from "../middleware/upload";
import { parseDocumentDescription, storeDocument } from "../documents/storage";
import { notifyPatentCase } from "../notifications";

const router = Router();
const assessmentRouter = Router();
const attorneys = ["MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"];
const caseReaders = ["MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"];
const phases = ["PROVISIONAL", "PCT", "NATIONAL"] as const;
const statuses = ["DRAFT", "FILED", "OFFICE_ACTION", "GRANTED", "CLOSED"] as const;

assessmentRouter.get("/:id/patent", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const assessmentId = parseBody(idSchema, req.params.id);
  const result = await query("SELECT * FROM dbo.patent_assessments WHERE assessmentId=@id",
    (request) => request.input("id", sql.Int, assessmentId));
  if (!result.recordset[0]) throw new HttpError(404, "Patent assessment not found", "not_found");
  res.json({ assessment: result.recordset[0] });
}));

assessmentRouter.put("/:id/patent", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const assessmentId = parseBody(idSchema, req.params.id);
  const report = parseBody(z.record(z.string(), z.unknown()), req.body);
  const assessment = await query("SELECT id FROM dbo.assessments WHERE id=@id",
    (request) => request.input("id", sql.Int, assessmentId));
  if (!assessment.recordset[0]) throw new HttpError(404, "Assessment not found", "not_found");
  const result = await query(
    `MERGE dbo.patent_assessments WITH (HOLDLOCK) AS target
     USING (SELECT id AS assessmentId FROM dbo.assessments WITH (UPDLOCK,HOLDLOCK)
       WHERE id=@assessmentId AND status IN ('IN_PROGRESS','SUBMITTED') AND seniorSignedAt IS NULL) AS source
       ON target.assessmentId=source.assessmentId
     WHEN MATCHED THEN UPDATE SET priorArtJson=@report,updatedAt=SYSUTCDATETIME()
     WHEN NOT MATCHED THEN INSERT(assessmentId,priorArtJson) VALUES(source.assessmentId,@report)
     OUTPUT inserted.*;`,
    (request) => request.input("assessmentId", sql.Int, assessmentId).input("report", sql.NVarChar(sql.MAX), JSON.stringify(report)));
  if (!result.recordset[0]) throw new HttpError(409, "Signed-off assessments cannot be changed", "workflow_conflict");
  await auditMutation(req.user!, "patent.assessment.save", "assessment", assessmentId);
  res.json({ assessment: result.recordset[0] });
}));

assessmentRouter.patch("/:id/patent/prior-art", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const assessmentId = parseBody(idSchema, req.params.id);
  const { review } = parseBody(z.object({ review: z.string().trim().min(1).max(10000) }), req.body);
  const result = await query(
    `MERGE dbo.patent_assessments WITH (HOLDLOCK) AS target
     USING (SELECT a.id AS assessmentId FROM dbo.assessments a WITH (UPDLOCK,HOLDLOCK)
       JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
       WHERE a.id=@assessmentId AND mechanism.code='PATENT'
         AND a.status IN ('IN_PROGRESS','SUBMITTED') AND a.seniorSignedAt IS NULL) AS source
       ON target.assessmentId=source.assessmentId
     WHEN MATCHED AND (target.priorArtJson IS NULL OR
       (ISJSON(target.priorArtJson)=1 AND LEFT(LTRIM(target.priorArtJson),1)='{'))
       THEN UPDATE SET priorArtJson=JSON_MODIFY(COALESCE(target.priorArtJson,'{}'),'$.writtenPriorArtReview',@review),updatedAt=SYSUTCDATETIME()
     WHEN NOT MATCHED THEN INSERT(assessmentId,priorArtJson)
       VALUES(source.assessmentId,JSON_MODIFY('{}','$.writtenPriorArtReview',@review))
     OUTPUT inserted.*;`,
    (request) => request.input("assessmentId", sql.Int, assessmentId).input("review", sql.NVarChar(sql.MAX), review));
  if (!result.recordset[0]) {
    throw new HttpError(409, "Assessment is not editable or its prior-art data is invalid", "workflow_conflict");
  }
  await auditMutation(req.user!, "patent.assessment.save", "assessment", assessmentId);
  res.json({ assessment: result.recordset[0] });
}));

assessmentRouter.post("/:id/patent/priorart-doc", requireRoles(...caseReaders), upload.single("file"), asyncHandler(async (req, res) => {
  const assessmentId = parseBody(idSchema, req.params.id);
  if (!req.file) throw new HttpError(400, "A document file is required", "validation_error");
  const parent = await query("SELECT id FROM dbo.assessments WHERE id=@id", (request) => request.input("id", sql.Int, assessmentId));
  if (!parent.recordset[0]) throw new HttpError(404, "Assessment not found", "not_found");
  const document = await storeDocument(req.file, req.user!.id, { assessmentId }, parseDocumentDescription(req.body));
  await auditMutation(req.user!, "patent.prior_art.upload", "document", document.id, { assessmentId });
  res.status(201).json({ document });
}));

assessmentRouter.get("/:id/patent/strategy", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const assessmentId = parseBody(idSchema, req.params.id);
  const result = await query("SELECT * FROM dbo.patent_strategies WHERE assessmentId=@id ORDER BY id",
    (request) => request.input("id", sql.Int, assessmentId));
  res.json(result.recordset);
}));

assessmentRouter.post("/:id/patent/strategy", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const assessmentId = parseBody(idSchema, req.params.id);
  const strategy = parseBody(z.record(z.string(), z.unknown()), req.body);
  const assessment = await query("SELECT id FROM dbo.assessments WHERE id=@id", (request) => request.input("id", sql.Int, assessmentId));
  if (!assessment.recordset[0]) throw new HttpError(404, "Assessment not found", "not_found");
  const result = await query("INSERT dbo.patent_strategies(assessmentId,strategyJson,createdBy) OUTPUT inserted.* VALUES(@id,@strategy,@userId)",
    (request) => request.input("id", sql.Int, assessmentId).input("strategy", sql.NVarChar(sql.MAX), JSON.stringify(strategy))
      .input("userId", sql.Int, req.user!.id));
  const saved = result.recordset[0] as { id: number };
  await auditMutation(req.user!, "patent.strategy.create", "patent_strategy", saved.id, { assessmentId });
  res.status(201).json({ strategy: saved });
}));

router.post("/strategy/:strategyId/cases", requireRoles(...attorneys), asyncHandler(async (req, res) => {
  const strategyId = parseBody(idSchema, req.params.strategyId);
  const body = parseBody(z.object({ title: nonEmptyString.max(250).optional() }).default({}), req.body);
  const strategy = await query<{ assessmentId: number; disclosureId: number; title: string }>(
    "SELECT s.assessmentId,a.disclosureId,d.title FROM dbo.patent_strategies s JOIN dbo.assessments a ON a.id=s.assessmentId JOIN dbo.disclosures d ON d.id=a.disclosureId WHERE s.id=@id",
    (request) => request.input("id", sql.Int, strategyId));
  if (!strategy.recordset[0]) throw new HttpError(404, "Patent strategy not found", "not_found");
  const result = await query(
    "INSERT dbo.patent_cases(disclosureId,strategyId,title,caseType,phase,createdBy) OUTPUT inserted.* VALUES(@disclosureId,@strategyId,@title,'PROVISIONAL','PROVISIONAL',@userId)",
    (request) => request.input("disclosureId", sql.Int, strategy.recordset[0].disclosureId).input("strategyId", sql.Int, strategyId)
      .input("title", sql.NVarChar(250), body.title ?? strategy.recordset[0].title).input("userId", sql.Int, req.user!.id));
  const patentCase = result.recordset[0] as { id: number };
  await auditMutation(req.user!, "patent.case.create", "patent_case", patentCase.id, { strategyId });
  await notifyPatentCase(patentCase.id, "Patent case created", `A provisional patent case was created from strategy ${strategyId}.`);
  res.status(201).json({ patentCase });
}));

router.get("/cases", requireRoles(...caseReaders), asyncHandler(async (_req, res) => {
  const result = await query("SELECT * FROM dbo.patent_cases ORDER BY parentCaseId,id");
  res.json(result.recordset);
}));

router.get("/strategy/:strategyId/cases", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const strategyId = parseBody(idSchema, req.params.strategyId);
  const result = await query("SELECT * FROM dbo.patent_cases WHERE strategyId=@id ORDER BY id",
    (request) => request.input("id", sql.Int, strategyId));
  res.json(result.recordset);
}));

router.put("/cases/:id", requireRoles(...attorneys), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({
    title: nonEmptyString.max(250).optional(),
    applicationNumber: z.string().trim().max(100).nullable().optional()
  }).refine((value) => Object.keys(value).length > 0, "Provide at least one field"), req.body);
  const result = await query(
    "UPDATE dbo.patent_cases SET title=COALESCE(@title,title),applicationNumber=CASE WHEN @setNumber=1 THEN @number ELSE applicationNumber END,updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id AND status IN ('DRAFT','FILED')",
    (request) => request.input("id", sql.Int, id).input("title", sql.NVarChar(250), body.title ?? null)
      .input("setNumber", sql.Bit, body.applicationNumber !== undefined).input("number", sql.NVarChar(100), body.applicationNumber ?? null));
  if (!result.recordset[0]) throw new HttpError(404, "Patent case not found or is not editable", "not_found");
  await auditMutation(req.user!, "patent.case.update", "patent_case", id, { fieldsSubmitted: Object.keys(body) });
  await notifyPatentCase(id, "Patent case updated", `Patent case ${id} was updated.`);
  res.json({ patentCase: result.recordset[0] });
}));

router.post("/cases/:id/attorney", requireRoles("MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const { attorneyUserId } = parseBody(z.object({ attorneyUserId: idSchema }), req.body);
  const attorney = await query(`SELECT u.id FROM dbo.users u WHERE u.id=@id AND u.isActive=1 AND EXISTS(
      SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
      WHERE ur.userId=u.id AND r.name='PATENT_ATTORNEY')`,
    (request) => request.input("id", sql.Int, attorneyUserId));
  if (!attorney.recordset[0]) throw new HttpError(400, "Active patent attorney not found", "validation_error");
  const result = await query("UPDATE dbo.patent_cases SET attorneyUserId=@attorney,updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id",
    (request) => request.input("id", sql.Int, id).input("attorney", sql.Int, attorneyUserId));
  if (!result.recordset[0]) throw new HttpError(404, "Patent case not found", "not_found");
  await auditMutation(req.user!, "patent.case.assign_attorney", "patent_case", id, { attorneyUserId });
  await notifyPatentCase(id, "Patent attorney assigned", `A patent attorney was assigned to case ${id}.`);
  res.json({ patentCase: result.recordset[0] });
}));

router.post("/cases/:id/review", requireRoles("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({ decision: z.enum(["Approve", "Reject"]), comments: z.string().max(4000).optional() }), req.body);
  const result = await query(
    "UPDATE dbo.patent_cases SET reviewDecision=@decision,reviewComments=@comments,reviewedBy=@userId,reviewedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id AND status='DRAFT' AND reviewDecision IS NULL",
    (request) => request.input("id", sql.Int, id).input("decision", sql.NVarChar(20), body.decision)
      .input("comments", sql.NVarChar(sql.MAX), body.comments ?? null).input("userId", sql.Int, req.user!.id));
  if (!result.recordset[0]) throw new HttpError(409, "Patent case is missing or has already been reviewed", "workflow_conflict");
  await auditMutation(req.user!, "patent.case.review", "patent_case", id, { decision: body.decision });
  await notifyPatentCase(id, "Patent case reviewed", `Patent case ${id} was reviewed: ${body.decision}.`);
  res.json({ patentCase: result.recordset[0] });
}));

router.post("/cases/:id/documents", requireRoles(...attorneys), upload.single("file"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  if (!req.file) throw new HttpError(400, "A document file is required", "validation_error");
  const parent = await query("SELECT id FROM dbo.patent_cases WHERE id=@id", (request) => request.input("id", sql.Int, id));
  if (!parent.recordset[0]) throw new HttpError(404, "Patent case not found", "not_found");
  const document = await storeDocument(req.file, req.user!.id, { patentCaseId: id }, parseDocumentDescription(req.body));
  await auditMutation(req.user!, "patent.document.upload", "document", document.id, { patentCaseId: id });
  await notifyPatentCase(id, "Patent case document added", `A document was added to patent case ${id}.`, "document", document.id);
  res.status(201).json({ document });
}));

router.get("/renewals", requireRoles(...caseReaders), asyncHandler(async (_req, res) => {
  const result = await query(
    `SELECT r.*,c.title AS caseTitle,c.applicationNumber,g.grantNumber,g.grantedAt,d.title AS disclosureTitle
     FROM dbo.patent_renewals r JOIN dbo.patent_cases c ON c.id=r.patentCaseId
     JOIN dbo.patent_grants g ON g.patentCaseId=c.id JOIN dbo.disclosures d ON d.id=c.disclosureId
     ORDER BY r.renewalYear,c.id`);
  res.json(result.recordset);
}));

router.get("/renewals/:id", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query(
    `SELECT r.*,c.title AS caseTitle,c.applicationNumber,g.grantNumber,g.grantedAt,d.title AS disclosureTitle
     FROM dbo.patent_renewals r JOIN dbo.patent_cases c ON c.id=r.patentCaseId
     JOIN dbo.patent_grants g ON g.patentCaseId=c.id JOIN dbo.disclosures d ON d.id=c.disclosureId
     WHERE r.id=@id`,
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Renewal not found", "not_found");
  res.json({ renewal: result.recordset[0] });
}));

router.get("/renewals/:id/instruct-attorney", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query("SELECT * FROM dbo.patent_renewals WHERE id=@id",
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Renewal not found", "not_found");
  res.json({ renewal: result.recordset[0] });
}));

router.post("/renewals/:id/instruct-attorney", requireRoles("MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  parseBody(z.record(z.string(), z.unknown()), req.body ?? {});
  const result = await query(
    "UPDATE dbo.patent_renewals SET instructedAt=SYSUTCDATETIME(),status='INSTRUCTED' OUTPUT inserted.* WHERE id=@id AND status IN ('PENDING','INSTRUCTED')",
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Renewal not found or already paid", "not_found");
  await auditMutation(req.user!, "patent.renewal.instruct", "patent_renewal", id);
  await notifyPatentCase(result.recordset[0].patentCaseId as number, "Patent renewal instructed", `Renewal ${id} was instructed to the patent attorney.`, "patent_renewal", id);
  res.json({ renewal: result.recordset[0] });
}));

router.get("/renewals/:id/mark-paid", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query("SELECT * FROM dbo.patent_renewals WHERE id=@id",
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Renewal not found", "not_found");
  res.json({ renewal: result.recordset[0] });
}));

router.post("/renewals/:id/mark-paid", requireRoles("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({ paidAt: z.coerce.date().optional() }).default({}), req.body ?? {});
  const result = await query(
    "UPDATE dbo.patent_renewals SET paidAt=@paidAt,status='PAID' OUTPUT inserted.* WHERE id=@id AND status IN ('PENDING','INSTRUCTED')",
    (request) => request.input("id", sql.Int, id).input("paidAt", sql.DateTime2, body.paidAt ?? new Date()));
  if (!result.recordset[0]) throw new HttpError(404, "Renewal not found or already paid", "not_found");
  await auditMutation(req.user!, "patent.renewal.paid", "patent_renewal", id);
  await notifyPatentCase(result.recordset[0].patentCaseId as number, "Patent renewal marked paid", `Renewal ${id} was marked paid.`, "patent_renewal", id);
  res.json({ renewal: result.recordset[0] });
}));

router.get("/cases/:id", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query("SELECT * FROM dbo.patent_cases WHERE id=@id", (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Patent case not found", "not_found");
  const children = await query("SELECT * FROM dbo.patent_cases WHERE parentCaseId=@id ORDER BY id", (request) => request.input("id", sql.Int, id));
  const officeActions = await query("SELECT * FROM dbo.patent_office_actions WHERE patentCaseId=@id ORDER BY dueDate", (request) => request.input("id", sql.Int, id));
  res.json({ patentCase: result.recordset[0], children: children.recordset, officeActions: officeActions.recordset });
}));

router.get("/cases/:id/children", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query("SELECT * FROM dbo.patent_cases WHERE parentCaseId=@id ORDER BY id",
    (request) => request.input("id", sql.Int, id));
  res.json(result.recordset);
}));

router.get("/cases/:id/attorney", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query<{ id: number | null; email: string | null; displayName: string | null; roleNames: string }>(
    `SELECT u.id,u.email,u.displayName,COALESCE(roleSet.roles,'') AS roleNames
     FROM dbo.patent_cases c LEFT JOIN dbo.users u ON u.id=c.attorneyUserId
     OUTER APPLY (SELECT STRING_AGG(r.name,',') AS roles FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=u.id) roleSet
     WHERE c.id=@id`,
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Patent case not found", "not_found");
  const attorney = result.recordset[0].id ? {
    id: result.recordset[0].id,
    email: result.recordset[0].email,
    displayName: result.recordset[0].displayName,
    roles: result.recordset[0].roleNames ? result.recordset[0].roleNames.split(",") : []
  } : null;
  res.json({ attorney });
}));

router.get("/cases/:id/review", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query("SELECT id,reviewDecision,reviewComments,reviewedBy,reviewedAt FROM dbo.patent_cases WHERE id=@id",
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Patent case not found", "not_found");
  res.json({ review: result.recordset[0] });
}));

router.get("/cases/:id/documents", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query(
    "SELECT id,patentCaseId,uploadedBy,fileName,description,mimeType,fileSize,createdAt FROM dbo.documents WHERE patentCaseId=@id ORDER BY createdAt DESC",
    (request) => request.input("id", sql.Int, id));
  res.json(result.recordset);
}));

router.get("/cases/:id/office-actions", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query("SELECT * FROM dbo.patent_office_actions WHERE patentCaseId=@id ORDER BY dueDate",
    (request) => request.input("id", sql.Int, id));
  res.json(result.recordset);
}));

router.post("/cases", requireRoles(...attorneys), asyncHandler(async (req, res) => {
  const body = parseBody(z.object({ disclosureId: idSchema, title: nonEmptyString.max(250) }), req.body);
  const result = await query("INSERT dbo.patent_cases(disclosureId,title,caseType,phase,createdBy) OUTPUT inserted.* VALUES(@disclosureId,@title,'PROVISIONAL','PROVISIONAL',@userId)",
    (request) => request.input("disclosureId", sql.Int, body.disclosureId).input("title", sql.NVarChar(250), body.title).input("userId", sql.Int, req.user!.id));
  const patentCase = result.recordset[0] as { id: number };
  await auditMutation(req.user!, "patent.case.create", "patent_case", patentCase.id);
  await notifyPatentCase(patentCase.id, "Patent case created", `Provisional patent case ${patentCase.id} was created.`);
  res.status(201).json({ patentCase });
}));

router.post("/cases/:id/children", requireRoles(...attorneys), asyncHandler(async (req, res) => {
  const parentId = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({ caseType: z.enum(["PCT", "NATIONAL"]), applicationNumber: z.string().max(100).optional(), countryIds: z.array(idSchema).max(300).optional() })
    .refine((value) => !value.countryIds || new Set(value.countryIds).size === value.countryIds.length, "Country IDs must be unique"), req.body);
  const parentResult = await query<{ id: number; phase: string; disclosureId: number; title: string; status: string }>(
    "SELECT id,phase,disclosureId,title,status FROM dbo.patent_cases WHERE id=@id", (request) => request.input("id", sql.Int, parentId));
  const parent = parentResult.recordset[0];
  if (!parent) throw new HttpError(404, "Parent patent case not found", "not_found");
  const expectedParent = body.caseType === "PCT" ? "PROVISIONAL" : "PCT";
  if (parent.phase !== expectedParent || parent.status !== "FILED") throw new HttpError(409, `A ${body.caseType} case requires a filed ${expectedParent} parent`, "workflow_conflict");
  const countryIds = body.countryIds ?? [];
  if (body.caseType === "NATIONAL" && !countryIds.length) throw new HttpError(409, "Select countries for a national-phase case", "workflow_conflict");
  if (countryIds.length) {
    const found = await query(`SELECT id FROM dbo.countries WHERE isActive=1 AND id IN (${countryIds.map((_item, index) => `@c${index}`).join(",")})`,
      (request) => countryIds.reduce((bound, countryId, index) => bound.input(`c${index}`, sql.Int, countryId), request));
    if (found.recordset.length !== new Set(countryIds).size) throw new HttpError(400, "Invalid country selection", "validation_error");
  }
  const result = await query(
    "INSERT dbo.patent_cases(parentCaseId,disclosureId,title,caseType,phase,status,applicationNumber,createdBy) OUTPUT inserted.* VALUES(@parentId,@disclosureId,@title,@type,@type,'DRAFT',@number,@userId)",
    (request) => request.input("parentId", sql.Int, parentId).input("disclosureId", sql.Int, parent.disclosureId)
      .input("title", sql.NVarChar(250), parent.title).input("type", sql.NVarChar(30), body.caseType)
      .input("number", sql.NVarChar(100), body.applicationNumber ?? null).input("userId", sql.Int, req.user!.id));
  const patentCase = result.recordset[0] as { id: number };
  for (const countryId of countryIds) await query("INSERT dbo.patent_case_countries(patentCaseId,countryId) VALUES(@caseId,@countryId)",
    (request) => request.input("caseId", sql.Int, patentCase.id).input("countryId", sql.Int, countryId));
  await auditMutation(req.user!, "patent.case.child.create", "patent_case", patentCase.id, { parentId, caseType: body.caseType, countryIds });
  await notifyPatentCase(patentCase.id, "Patent phase advanced", `${body.caseType} case ${patentCase.id} was created from case ${parentId}.`);
  res.status(201).json({ patentCase });
}));

router.post("/cases/:id/file", requireRoles(...attorneys), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const { applicationNumber } = parseBody(z.object({ applicationNumber: z.string().trim().min(1).max(100).optional() }), req.body);
  const result = await query("UPDATE dbo.patent_cases SET status='FILED',applicationNumber=COALESCE(@number,applicationNumber),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id AND status='DRAFT'",
    (request) => request.input("id", sql.Int, id).input("number", sql.NVarChar(100), applicationNumber ?? null));
  if (!result.recordset[0]) throw new HttpError(409, "Patent case not found or cannot be filed", "workflow_conflict");
  await auditMutation(req.user!, "patent.case.file", "patent_case", id);
  await notifyPatentCase(id, "Patent case filed", `Patent case ${id} was filed.`);
  res.json({ patentCase: result.recordset[0] });
}));

router.post("/cases/:id/office-actions", requireRoles(...attorneys), upload.single("file"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({ dueDate: z.coerce.date(), description: nonEmptyString }), req.body);
  if (!req.file) throw new HttpError(400, "A document file is required", "validation_error");
  const parent = await query("SELECT id FROM dbo.patent_cases WHERE id=@id AND status IN ('FILED','OFFICE_ACTION')",
    (request) => request.input("id", sql.Int, id));
  if (!parent.recordset[0]) throw new HttpError(409, "Only filed patent cases may receive office actions", "workflow_conflict");
  const document = await storeDocument(req.file, req.user!.id, { patentCaseId: id }, parseDocumentDescription(req.body));
  const result = await query("INSERT dbo.patent_office_actions(patentCaseId,dueDate,description,documentId) OUTPUT inserted.* VALUES(@id,@dueDate,@description,@documentId)",
    (request) => request.input("id", sql.Int, id).input("dueDate", sql.DateTime2, body.dueDate)
      .input("description", sql.NVarChar(sql.MAX), body.description).input("documentId", sql.Int, document.id));
  await query("UPDATE dbo.patent_cases SET status='OFFICE_ACTION',updatedAt=SYSUTCDATETIME() WHERE id=@id", (request) => request.input("id", sql.Int, id));
  await auditMutation(req.user!, "patent.office_action.create", "patent_case", id, { documentId: document.id });
  await notifyPatentCase(id, "Patent office action received", `A new office action was recorded for patent case ${id}.`, "patent_case", id);
  res.status(201).json({ officeAction: result.recordset[0], document });
}));

router.post("/cases/:id/office-actions/:actionId/respond", requireRoles(...attorneys), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const actionId = parseBody(idSchema, req.params.actionId);
  const { response } = parseBody(z.object({ response: nonEmptyString }), req.body);
  const result = await query("UPDATE dbo.patent_office_actions SET response=@response,respondedAt=SYSUTCDATETIME(),status='CLOSED' OUTPUT inserted.id WHERE id=@actionId AND patentCaseId=@id AND respondedAt IS NULL",
    (request) => request.input("id", sql.Int, id).input("actionId", sql.Int, actionId).input("response", sql.NVarChar(sql.MAX), response));
  if (!result.recordset[0]) throw new HttpError(404, "Open office action not found", "not_found");
  const openActions = await query<{ count: number }>("SELECT COUNT(*) AS count FROM dbo.patent_office_actions WHERE patentCaseId=@id AND respondedAt IS NULL",
    (request) => request.input("id", sql.Int, id));
  if (openActions.recordset[0].count === 0) await query("UPDATE dbo.patent_cases SET status='FILED',updatedAt=SYSUTCDATETIME() WHERE id=@id AND status='OFFICE_ACTION'",
    (request) => request.input("id", sql.Int, id));
  await auditMutation(req.user!, "patent.office_action.respond", "patent_case", id, { actionId });
  await notifyPatentCase(id, "Patent office action answered", `Office action ${actionId} for case ${id} was answered.`);
  res.json({ responded: true });
}));

router.get("/cases/:id/office-actions/:actionId/respond", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const actionId = parseBody(idSchema, req.params.actionId);
  const result = await query("SELECT * FROM dbo.patent_office_actions WHERE id=@actionId AND patentCaseId=@id",
    (request) => request.input("id", sql.Int, id).input("actionId", sql.Int, actionId));
  if (!result.recordset[0]) throw new HttpError(404, "Office action not found", "not_found");
  res.json({ officeAction: result.recordset[0] });
}));

router.post("/cases/:id/office-actions/:actionId/close", requireRoles(...attorneys), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const actionId = parseBody(idSchema, req.params.actionId);
  const { response } = parseBody(z.object({ response: nonEmptyString }), req.body);
  const result = await query(
    "UPDATE dbo.patent_office_actions SET response=@response,respondedAt=SYSUTCDATETIME(),status='CLOSED' OUTPUT inserted.id WHERE id=@actionId AND patentCaseId=@id AND respondedAt IS NULL",
    (request) => request.input("id", sql.Int, id).input("actionId", sql.Int, actionId).input("response", sql.NVarChar(sql.MAX), response));
  if (!result.recordset[0]) throw new HttpError(404, "Open office action not found", "not_found");
  const openActions = await query<{ count: number }>("SELECT COUNT(*) AS count FROM dbo.patent_office_actions WHERE patentCaseId=@id AND respondedAt IS NULL",
    (request) => request.input("id", sql.Int, id));
  if (openActions.recordset[0].count === 0) await query("UPDATE dbo.patent_cases SET status='FILED',updatedAt=SYSUTCDATETIME() WHERE id=@id AND status='OFFICE_ACTION'",
    (request) => request.input("id", sql.Int, id));
  await auditMutation(req.user!, "patent.office_action.close", "patent_case", id, { actionId });
  await notifyPatentCase(id, "Patent office action closed", `Office action ${actionId} for case ${id} was closed.`);
  res.json({ closed: true });
}));

router.get("/cases/:id/office-actions/:actionId/close", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const actionId = parseBody(idSchema, req.params.actionId);
  const result = await query("SELECT * FROM dbo.patent_office_actions WHERE id=@actionId AND patentCaseId=@id",
    (request) => request.input("id", sql.Int, id).input("actionId", sql.Int, actionId));
  if (!result.recordset[0]) throw new HttpError(404, "Office action not found", "not_found");
  res.json({ officeAction: result.recordset[0] });
}));

router.get("/cases/:id/grant", requireRoles(...caseReaders), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query("SELECT * FROM dbo.patent_grants WHERE patentCaseId=@id",
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Patent grant not found", "not_found");
  res.json({ grant: result.recordset[0] });
}));

router.post("/cases/:id/grant", requireRoles(...attorneys), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({ grantNumber: z.string().max(100).optional(), grantedAt: z.coerce.date().optional() }), req.body);
  const caseResult = await query<{ phase: string; status: string }>("SELECT phase,status FROM dbo.patent_cases WHERE id=@id",
    (request) => request.input("id", sql.Int, id));
  if (!caseResult.recordset[0]) throw new HttpError(404, "Patent case not found", "not_found");
  if (caseResult.recordset[0].phase !== "NATIONAL" || caseResult.recordset[0].status !== "FILED") {
    throw new HttpError(409, "Only filed national-phase cases can be granted", "workflow_conflict");
  }
  const open = await query("SELECT 1 FROM dbo.patent_office_actions WHERE patentCaseId=@id AND respondedAt IS NULL",
    (request) => request.input("id", sql.Int, id));
  if (open.recordset.length) throw new HttpError(409, "Respond to all office actions before grant", "workflow_conflict");
  const grantedAt = body.grantedAt ?? new Date();
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    await new sql.Request(transaction).input("id", sql.Int, id).input("grantNumber", sql.NVarChar(100), body.grantNumber ?? null)
      .input("grantedAt", sql.DateTime2, grantedAt).query("INSERT dbo.patent_grants(patentCaseId,grantNumber,grantedAt) VALUES(@id,@grantNumber,@grantedAt)");
    await new sql.Request(transaction).input("id", sql.Int, id).query("UPDATE dbo.patent_cases SET status='GRANTED',updatedAt=SYSUTCDATETIME() WHERE id=@id");
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  await auditMutation(req.user!, "patent.grant", "patent_case", id);
  await notifyPatentCase(id, "Patent granted", `National-phase patent case ${id} was granted.`);
  res.json({ granted: true });
}));

router.post("/cases/:id/renewals", requireRoles(...attorneys), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({ year: z.number().int().min(1), paidAt: z.coerce.date().optional(), fee: z.number().nonnegative().optional() }), req.body);
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const granted = await new sql.Request(transaction).input("id", sql.Int, id).query("SELECT id FROM dbo.patent_cases WITH (UPDLOCK,HOLDLOCK) WHERE id=@id AND status='GRANTED'");
    if (!granted.recordset[0]) throw new HttpError(409, "Only granted cases can be renewed", "workflow_conflict");
    const count = await new sql.Request(transaction).input("id", sql.Int, id).query<{ count: number }>("SELECT COUNT(*) AS count FROM dbo.patent_renewals WHERE patentCaseId=@id");
    if (count.recordset[0].count >= 20) throw new HttpError(409, "Maximum 20 renewals reached", "workflow_conflict");
    await new sql.Request(transaction).input("id", sql.Int, id).input("year", sql.SmallInt, body.year)
      .input("paidAt", sql.DateTime2, body.paidAt ?? null).input("fee", sql.Decimal(12, 2), body.fee ?? null)
      .query("INSERT dbo.patent_renewals(patentCaseId,renewalYear,paidAt,fee) VALUES(@id,@year,@paidAt,@fee)");
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  await auditMutation(req.user!, "patent.renewal.create", "patent_case", id, { year: body.year });
  await notifyPatentCase(id, "Patent renewal scheduled", `Renewal year ${body.year} was recorded for patent case ${id}.`, "patent_case", id);
  res.status(201).json({ renewed: true });
}));

export default router;
export { assessmentRouter as patentAssessmentRouter };
