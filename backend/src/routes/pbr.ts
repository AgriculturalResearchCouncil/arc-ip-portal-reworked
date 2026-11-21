import { Router } from "express";
import { z } from "zod";
import { auditMutation } from "../audit";
import { asyncHandler } from "../asyncHandler";
import { requireRoles } from "../auth/middleware";
import { query } from "../db/query";
import { getPool, sql } from "../db/pool";
import { HttpError } from "../errors";
import { assertPbrReady } from "../workflow/stateMachine";
import { parseBody, nonEmptyString, idSchema } from "../validation";
import { notifyRoles, notifyUsers } from "../notifications";

const router = Router();
const assessmentRouter = Router();
const editRoles = ["MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"];

router.get("/applications", asyncHandler(async (req, res) => {
  const isManager = req.user!.roles.some((role) => ["ADMIN", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY"].includes(role));
  const result = await query(
    `SELECT a.*,p.disclosureId,d.title AS disclosureTitle FROM dbo.pbr_applications a
     JOIN dbo.pbrs p ON p.id=a.pbrId JOIN dbo.disclosures d ON d.id=p.disclosureId
     WHERE @isManager=1 OR d.createdBy=@userId ORDER BY a.createdAt DESC`,
    (request) => request.input("isManager", sql.Bit, isManager).input("userId", sql.Int, req.user!.id));
  res.json(result.recordset);
}));

router.get("/applications/:id", asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const isManager = req.user!.roles.some((role) => ["ADMIN", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY"].includes(role));
  const result = await query(
    `SELECT a.id,a.pbrId,a.jurisdictionId,a.applicationNumber,a.filedAt,a.status,a.submittedAt,a.createdAt,
       p.disclosureId,d.title AS disclosureTitle,j.name AS jurisdictionName
     FROM dbo.pbr_applications a JOIN dbo.pbrs p ON p.id=a.pbrId
     JOIN dbo.disclosures d ON d.id=p.disclosureId LEFT JOIN dbo.Jurisdictions j ON j.id=a.jurisdictionId
     WHERE a.id=@id AND (@isManager=1 OR d.createdBy=@userId)`,
    (request) => request.input("id", sql.Int, id).input("isManager", sql.Bit, isManager).input("userId", sql.Int, req.user!.id));
  if (!result.recordset[0]) throw new HttpError(404, "PBR application not found", "not_found");
  res.json({ application: result.recordset[0] });
}));

router.get("/applications/:id/submit-form", requireRoles("USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query(
    `SELECT a.*,d.createdBy AS disclosureOwner FROM dbo.pbr_applications a
     JOIN dbo.pbrs p ON p.id=a.pbrId JOIN dbo.disclosures d ON d.id=p.disclosureId WHERE a.id=@id`,
    (request) => request.input("id", sql.Int, id));
  const application = result.recordset[0] as { disclosureOwner: number } | undefined;
  if (!application) throw new HttpError(404, "PBR application not found", "not_found");
  if (!req.user!.roles.some((role) => ["ADMIN", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY"].includes(role))
      && application.disclosureOwner !== req.user!.id) {
    throw new HttpError(403, "You do not have access to this PBR application", "forbidden");
  }
  res.json({ application });
}));

router.post("/applications/:id/submit-form", requireRoles("USER"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const formData = parseBody(z.record(z.string(), z.unknown()), req.body);
  const app = await query<{ disclosureOwner: number; status: string }>(
    "SELECT d.createdBy AS disclosureOwner,a.status FROM dbo.pbr_applications a JOIN dbo.pbrs p ON p.id=a.pbrId JOIN dbo.disclosures d ON d.id=p.disclosureId WHERE a.id=@id",
    (request) => request.input("id", sql.Int, id));
  if (!app.recordset[0]) throw new HttpError(404, "PBR application not found", "not_found");
  if (app.recordset[0].disclosureOwner !== req.user!.id) throw new HttpError(403, "Only the disclosure creator may submit this PBR application", "forbidden");
  if (app.recordset[0].status === "SUBMITTED") throw new HttpError(409, "PBR application was already submitted", "workflow_conflict");
  const result = await query("UPDATE dbo.pbr_applications SET formDataJson=@formData,submittedBy=@userId,submittedAt=SYSUTCDATETIME(),status='SUBMITTED' OUTPUT inserted.* WHERE id=@id",
    (request) => request.input("id", sql.Int, id).input("userId", sql.Int, req.user!.id)
      .input("formData", sql.NVarChar(sql.MAX), JSON.stringify(formData)));
  await auditMutation(req.user!, "pbr.application.submit", "pbr_application", id);
  res.json({ application: result.recordset[0] });
}));

assessmentRouter.get("/:id/pbr", requireRoles("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), asyncHandler(async (req, res) => {
  const assessmentId = parseBody(idSchema, req.params.id);
  const result = await query(
    `SELECT varietyOverview,innovationNovelty,commercialPotential,strategicAlignment,ownershipConfirmation,
       collaboratorRights,fundingAgreements,conclusion,isClarity,isUniformity,isStability,isNovelty
     FROM dbo.pbr_assessments WHERE assessmentId=@id`,
    (request) => request.input("id", sql.Int, assessmentId));
  if (!result.recordset[0]) throw new HttpError(404, "PBR assessment not found", "not_found");
  res.json({ assessment: result.recordset[0] });
}));

assessmentRouter.get("/:id/pbr/strategy", requireRoles(...editRoles), asyncHandler(async (req, res) => {
  const assessmentId = parseBody(idSchema, req.params.id);
  const result = await query(
    `SELECT s.* FROM dbo.pbr_strategies s JOIN dbo.pbrs p ON p.id=s.pbrId WHERE p.assessmentId=@id ORDER BY s.id`,
    (request) => request.input("id", sql.Int, assessmentId));
  res.json(result.recordset);
}));

assessmentRouter.put("/:id/pbr", requireRoles(...editRoles), asyncHandler(async (req, res) => {
  const assessmentId = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({
    varietyOverview: z.string().max(4000).default(""),
    innovationNovelty: z.string().max(3000).default(""),
    commercialPotential: z.string().max(3000).default(""),
    strategicAlignment: z.string().max(3000).default(""),
    ownershipConfirmation: z.string().max(1500).default(""),
    collaboratorRights: z.string().max(1500).default(""),
    fundingAgreements: z.string().max(1500).default(""),
    conclusion: z.enum(["Suitable", "AdditionalData", "NotRecommended"]),
    isClarity: z.boolean().default(false),
    isUniformity: z.boolean().default(false),
    isStability: z.boolean().default(false),
    isNovelty: z.boolean().default(false)
  }), req.body);
  const words = (value: string) => value.trim().split(/\s+/).filter(Boolean).length;
  if (words(body.varietyOverview) > 200 || [body.innovationNovelty, body.commercialPotential, body.strategicAlignment].some((value) => words(value) > 150)) {
    throw new HttpError(400, "PBR overview and narrative word limits exceeded", "validation_error");
  }
  if (body.conclusion === "Suitable" && ![body.isClarity, body.isUniformity, body.isStability, body.isNovelty].every(Boolean)) {
    throw new HttpError(400, "All four protectability answers are required for a suitable conclusion", "validation_error");
  }
  const selectionMask = Number(body.isClarity) | (Number(body.isUniformity) << 1) | (Number(body.isStability) << 2) | (Number(body.isNovelty) << 3);
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  let saved: Record<string, unknown> | undefined;
  try {
    const assessment = await new sql.Request(transaction).input("id", sql.Int, assessmentId)
      .query<{ disclosureId: number; status: string; seniorSignedAt: Date | null }>(
        "SELECT disclosureId,status,seniorSignedAt FROM dbo.assessments WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
    if (!assessment.recordset[0]) throw new HttpError(404, "Assessment not found", "not_found");
    if (assessment.recordset[0].status === "SIGNED_OFF" || assessment.recordset[0].seniorSignedAt) {
      throw new HttpError(409, "Signed-off assessments are immutable", "workflow_conflict");
    }
    let pbr = await new sql.Request(transaction).input("id", sql.Int, assessmentId)
      .query<{ id: number; status: string }>("SELECT id,status FROM dbo.pbrs WHERE assessmentId=@id");
    if (!pbr.recordset[0]) {
      const available = await new sql.Request(transaction).input("disclosureId", sql.Int, assessment.recordset[0].disclosureId)
        .query<{ id: number; status: string }>(
          "SELECT TOP 1 id,status FROM dbo.pbrs WITH (UPDLOCK,HOLDLOCK) WHERE disclosureId=@disclosureId AND assessmentId IS NULL AND status<>'CLOSED' ORDER BY createdAt");
      if (available.recordset[0]) {
        await new sql.Request(transaction).input("id", sql.Int, available.recordset[0].id).input("assessmentId", sql.Int, assessmentId)
          .query("UPDATE dbo.pbrs SET assessmentId=@assessmentId,updatedAt=SYSUTCDATETIME() WHERE id=@id");
        pbr = available;
      } else {
        pbr = await new sql.Request(transaction).input("disclosureId", sql.Int, assessment.recordset[0].disclosureId)
          .input("assessmentId", sql.Int, assessmentId).input("userId", sql.Int, req.user!.id)
          .query<{ id: number; status: string }>(
            "INSERT dbo.pbrs(disclosureId,assessmentId,createdBy) OUTPUT inserted.id,inserted.status VALUES(@disclosureId,@assessmentId,@userId)");
      }
    }
    if (pbr.recordset[0].status === "CLOSED") throw new HttpError(409, "Closed PBR assessments are immutable", "workflow_conflict");
    const result = await new sql.Request(transaction).input("assessmentId", sql.Int, assessmentId).input("pbrId", sql.Int, pbr.recordset[0].id)
      .input("userId", sql.Int, req.user!.id).input("mask", sql.TinyInt, selectionMask)
      .input("overview", sql.NVarChar(4000), body.varietyOverview).input("novelty", sql.NVarChar(3000), body.innovationNovelty)
      .input("commercial", sql.NVarChar(3000), body.commercialPotential).input("alignment", sql.NVarChar(3000), body.strategicAlignment)
      .input("ownership", sql.NVarChar(1500), body.ownershipConfirmation).input("collaborators", sql.NVarChar(1500), body.collaboratorRights)
      .input("funding", sql.NVarChar(1500), body.fundingAgreements).input("conclusion", sql.NVarChar(40), body.conclusion)
      .input("clarity", sql.Bit, body.isClarity).input("uniformity", sql.Bit, body.isUniformity)
      .input("stability", sql.Bit, body.isStability).input("isNovelty", sql.Bit, body.isNovelty).query(
    `MERGE dbo.pbr_assessments WITH (HOLDLOCK) AS target
     USING (SELECT @assessmentId AS assessmentId) AS source ON target.assessmentId=source.assessmentId
     WHEN MATCHED THEN UPDATE SET pbrId=@pbrId,assessorId=@userId,selectionMask=@mask,varietyOverview=@overview,
       innovationNovelty=@novelty,commercialPotential=@commercial,strategicAlignment=@alignment,
       ownershipConfirmation=@ownership,collaboratorRights=@collaborators,fundingAgreements=@funding,
       conclusion=@conclusion,isClarity=@clarity,isUniformity=@uniformity,isStability=@stability,isNovelty=@isNovelty
     WHEN NOT MATCHED THEN INSERT(pbrId,assessmentId,assessorId,selectionMask,varietyOverview,innovationNovelty,commercialPotential,strategicAlignment,ownershipConfirmation,collaboratorRights,fundingAgreements,conclusion,isClarity,isUniformity,isStability,isNovelty)
       VALUES(@pbrId,@assessmentId,@userId,@mask,@overview,@novelty,@commercial,@alignment,@ownership,@collaborators,@funding,@conclusion,@clarity,@uniformity,@stability,@isNovelty)
     OUTPUT inserted.*;`);
    saved = result.recordset[0] as Record<string, unknown>;
    await new sql.Request(transaction).input("id", sql.Int, pbr.recordset[0].id)
      .query("UPDATE dbo.pbrs SET status='ASSESSED',updatedAt=SYSUTCDATETIME() WHERE id=@id AND status<>'CLOSED'");
    await new sql.Request(transaction).input("userId", sql.Int, req.user!.id).input("id", sql.Int, assessmentId)
      .input("details", sql.NVarChar(sql.MAX), JSON.stringify({ conclusion: body.conclusion }))
      .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,'pbr.assessment.save','pbr_assessment',@id,@details)");
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  res.json({ assessment: saved });
}));

assessmentRouter.post("/:id/pbr/strategy", requireRoles(...editRoles), asyncHandler(async (req, res) => {
  const assessmentId = parseBody(idSchema, req.params.id);
  const strategyJson = parseBody(z.record(z.string(), z.unknown()), req.body ?? {});
  const pbr = await query<{ id: number; status: string }>("SELECT id,status FROM dbo.pbrs WHERE assessmentId=@assessmentId",
    (request) => request.input("assessmentId", sql.Int, assessmentId));
  if (!pbr.recordset[0]) throw new HttpError(409, "Save the PBR assessment before creating a strategy", "workflow_conflict");
  if (pbr.recordset[0].status === "CLOSED") throw new HttpError(409, "Closed PBR strategies are immutable", "workflow_conflict");
  const result = await query("INSERT dbo.pbr_strategies(pbrId,strategy,strategyJson,createdBy) OUTPUT inserted.* VALUES(@pbrId,'PBR',@strategy,@userId)",
    (request) => request.input("pbrId", sql.Int, pbr.recordset[0].id).input("strategy", sql.NVarChar(sql.MAX), JSON.stringify(strategyJson))
      .input("userId", sql.Int, req.user!.id));
  const strategy = result.recordset[0] as { id: number };
  await auditMutation(req.user!, "pbr.strategy.create", "pbr_strategy", strategy.id, { pbrId: pbr.recordset[0].id });
  res.status(201).json({ strategy });
}));

router.get("/strategy/:strategyId/countries", requireRoles(...editRoles), asyncHandler(async (req, res) => {
  const strategyId = parseBody(idSchema, req.params.strategyId);
  const result = await query(
    `SELECT c.id,c.code,c.name FROM dbo.pbr_strategies s
     JOIN dbo.pbr_country_selections selection ON selection.pbrId=s.pbrId
     JOIN dbo.countries c ON c.id=selection.countryId WHERE s.id=@id ORDER BY c.name`,
    (request) => request.input("id", sql.Int, strategyId));
  res.json(result.recordset);
}));

router.put("/strategy/:strategyId/countries", requireRoles(...editRoles), asyncHandler(async (req, res) => {
  const strategyId = parseBody(idSchema, req.params.strategyId);
  const { countryIds } = parseBody(z.object({ countryIds: z.array(idSchema).min(1).max(300) })
    .refine((value) => new Set(value.countryIds).size === value.countryIds.length, "Country IDs must be unique"), req.body);
  const strategy = await query<{ pbrId: number; status: string }>(
    "SELECT s.pbrId,p.status FROM dbo.pbr_strategies s JOIN dbo.pbrs p ON p.id=s.pbrId WHERE s.id=@id",
    (request) => request.input("id", sql.Int, strategyId));
  if (!strategy.recordset[0]) throw new HttpError(404, "PBR strategy not found", "not_found");
  if (strategy.recordset[0].status === "CLOSED") throw new HttpError(409, "Closed PBR strategies are immutable", "workflow_conflict");
  const found = await query(`SELECT id FROM dbo.countries WHERE id IN (${countryIds.map((_item, index) => `@c${index}`).join(",")}) AND isActive=1`,
    (request) => countryIds.reduce((bound, countryId, index) => bound.input(`c${index}`, sql.Int, countryId), request));
  if (found.recordset.length !== countryIds.length) throw new HttpError(400, "One or more countries are invalid", "validation_error");
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    await new sql.Request(transaction).input("id", sql.Int, strategy.recordset[0].pbrId)
      .query("DELETE dbo.pbr_country_selections WHERE pbrId=@id");
    for (const countryId of countryIds) await new sql.Request(transaction).input("id", sql.Int, strategy.recordset[0].pbrId)
      .input("countryId", sql.Int, countryId).query("INSERT dbo.pbr_country_selections(pbrId,countryId) VALUES(@id,@countryId)");
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  await auditMutation(req.user!, "pbr.countries.update", "pbr", strategy.recordset[0].pbrId, { countryIds });
  res.json({ countryIds });
}));

router.get("/strategy/:strategyId/close", requireRoles(...editRoles), asyncHandler(async (req, res) => {
  const strategyId = parseBody(idSchema, req.params.strategyId);
  const result = await query(
    `SELECT p.*,a.id AS applicationId,a.status AS applicationStatus FROM dbo.pbr_strategies s
     JOIN dbo.pbrs p ON p.id=s.pbrId LEFT JOIN dbo.pbr_applications a ON a.pbrId=p.id WHERE s.id=@id`,
    (request) => request.input("id", sql.Int, strategyId));
  if (!result.recordset[0]) throw new HttpError(404, "PBR strategy not found", "not_found");
  res.json({ pbr: result.recordset[0] });
}));

router.post("/strategy/:strategyId/close", requireRoles("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), asyncHandler(async (req, res) => {
  const strategyId = parseBody(idSchema, req.params.strategyId);
  const strategy = await query<{ pbrId: number; disclosureId: number }>(
    "SELECT s.pbrId,p.disclosureId FROM dbo.pbr_strategies s JOIN dbo.pbrs p ON p.id=s.pbrId WHERE s.id=@id",
    (request) => request.input("id", sql.Int, strategyId));
  if (!strategy.recordset[0]) throw new HttpError(404, "PBR strategy not found", "not_found");
  const pbrId = strategy.recordset[0].pbrId;
  const assessed = await query<{ selectionMask: number }>("SELECT TOP 1 selectionMask FROM dbo.pbr_assessments WHERE pbrId=@id ORDER BY createdAt DESC",
    (request) => request.input("id", sql.Int, pbrId));
  const countries = await query("SELECT countryId FROM dbo.pbr_country_selections WHERE pbrId=@id", (request) => request.input("id", sql.Int, pbrId));
  if (!assessed.recordset[0] || assessed.recordset[0].selectionMask < 1 || !countries.recordset.length) {
    throw new HttpError(409, "Complete the PBR assessment and country selection before closing", "workflow_conflict");
  }
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  let closedPbr: Record<string, unknown>;
  let app: Record<string, unknown>;
  try {
    const current = await new sql.Request(transaction).input("id", sql.Int, pbrId)
      .query("SELECT status FROM dbo.pbrs WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
    if (!current.recordset[0] || current.recordset[0].status === "CLOSED") {
      throw new HttpError(409, "PBR is already closed or unavailable", "workflow_conflict");
    }
    const existingApplication = await new sql.Request(transaction).input("id", sql.Int, pbrId)
      .query("SELECT id FROM dbo.pbr_applications WITH (UPDLOCK,HOLDLOCK) WHERE pbrId=@id");
    if (existingApplication.recordset[0]) throw new HttpError(409, "A PBR application already exists", "workflow_conflict");
    const updated = await new sql.Request(transaction).input("id", sql.Int, pbrId).input("userId", sql.Int, req.user!.id)
      .query("UPDATE dbo.pbrs SET status='CLOSED',closedBy=@userId,closedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id");
    const application = await new sql.Request(transaction).input("id", sql.Int, pbrId)
      .query("INSERT dbo.pbr_applications(pbrId,status) OUTPUT inserted.* VALUES(@id,'REQUESTED')");
    closedPbr = updated.recordset[0] as Record<string, unknown>;
    app = application.recordset[0] as Record<string, unknown>;
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  await auditMutation(req.user!, "pbr.close", "pbr", pbrId, { applicationId: app.id });
  const disclosureOwner = await query<{ createdBy: number }>("SELECT createdBy FROM dbo.disclosures WHERE id=@id",
    (request) => request.input("id", sql.Int, strategy.recordset[0].disclosureId));
  await notifyRoles(["SENIOR_MANAGER"], "PBR report closed", `PBR strategy ${strategyId} has been closed.`, "pbr", pbrId);
  await notifyUsers(disclosureOwner.recordset.map((row) => row.createdBy), "PBR application requested", `Complete the application form for PBR strategy ${strategyId}.`, "pbr_application", Number(app.id));
  res.json({ pbr: closedPbr, application: app });
}));
router.get("/", requireRoles(...editRoles), asyncHandler(async (_req, res) => {
  const result = await query("SELECT p.*,d.title AS disclosureTitle FROM dbo.pbrs p JOIN dbo.disclosures d ON d.id=p.disclosureId ORDER BY p.createdAt DESC");
  res.json({ pbrs: result.recordset });
}));

router.post("/", requireRoles(...editRoles), asyncHandler(async (req, res) => {
  const { disclosureId } = parseBody(z.object({ disclosureId: idSchema }), req.body);
  const result = await query("INSERT dbo.pbrs(disclosureId,createdBy) OUTPUT inserted.* VALUES(@disclosureId,@userId)",
    (request) => request.input("disclosureId", sql.Int, disclosureId).input("userId", sql.Int, req.user!.id));
  const pbr = result.recordset[0] as { id: number };
  await auditMutation(req.user!, "pbr.create", "pbr", pbr.id);
  res.status(201).json({ pbr });
}));

router.put("/:id/assessment", requireRoles(...editRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({
    selectionMask: z.number().int().min(1).max(15),
    comments: nonEmptyString.nullable().optional()
  }), req.body);
  assertPbrReady(body.selectionMask, ["selected"]);
  const existing = await query("SELECT id FROM dbo.pbrs WHERE id=@id AND status='DRAFT'",
    (request) => request.input("id", sql.Int, id));
  if (!existing.recordset[0]) throw new HttpError(404, "Open PBR not found", "not_found");
  const result = await query("INSERT dbo.pbr_assessments(pbrId,assessorId,selectionMask,comments) OUTPUT inserted.* VALUES(@id,@userId,@mask,@comments)",
    (request) => request.input("id", sql.Int, id).input("userId", sql.Int, req.user!.id)
      .input("mask", sql.TinyInt, body.selectionMask).input("comments", sql.NVarChar(sql.MAX), body.comments ?? null));
  await query("UPDATE dbo.pbrs SET status='ASSESSED',updatedAt=SYSUTCDATETIME() WHERE id=@id",
    (request) => request.input("id", sql.Int, id));
  await auditMutation(req.user!, "pbr.assessment.save", "pbr", id, { selectionMask: body.selectionMask });
  res.json({ assessment: result.recordset[0] });
}));

router.put("/:id/strategy", requireRoles(...editRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({
    strategies: z.array(z.object({ strategy: z.string().trim().min(1).max(40), selected: z.boolean(), rationale: z.string().max(4000).optional() })).min(1).max(30)
  }).refine((value) => new Set(value.strategies.map((item) => item.strategy)).size === value.strategies.length, "Strategies must be unique"), req.body);
  const existing = await query("SELECT id FROM dbo.pbrs WHERE id=@id AND status<>'CLOSED'",
    (request) => request.input("id", sql.Int, id));
  if (!existing.recordset[0]) throw new HttpError(404, "Open PBR not found", "not_found");
  await query("DELETE dbo.pbr_strategies WHERE pbrId=@id", (request) => request.input("id", sql.Int, id));
  for (const item of body.strategies) {
    await query("INSERT dbo.pbr_strategies(pbrId,strategy,selected,rationale) VALUES(@id,@strategy,@selected,@rationale)",
      (request) => request.input("id", sql.Int, id).input("strategy", sql.NVarChar(40), item.strategy)
        .input("selected", sql.Bit, item.selected).input("rationale", sql.NVarChar(sql.MAX), item.rationale ?? null));
  }
  await auditMutation(req.user!, "pbr.strategy.update", "pbr", id, { count: body.strategies.length });
  res.json({ updated: true });
}));

router.put("/:id/countries", requireRoles(...editRoles), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const { countryIds } = parseBody(z.object({ countryIds: z.array(idSchema).min(1).max(300) })
    .refine((value) => new Set(value.countryIds).size === value.countryIds.length, "Country IDs must be unique"), req.body);
  const pbr = await query("SELECT id FROM dbo.pbrs WHERE id=@id AND status<>'CLOSED'", (request) => request.input("id", sql.Int, id));
  if (!pbr.recordset[0]) throw new HttpError(404, "Open PBR not found", "not_found");
  const found = await query(`SELECT id FROM dbo.countries WHERE id IN (${countryIds.map((_item, index) => `@c${index}`).join(",")}) AND isActive=1`,
    (request) => countryIds.reduce((bound, countryId, index) => bound.input(`c${index}`, sql.Int, countryId), request));
  if (found.recordset.length !== countryIds.length) throw new HttpError(400, "One or more countries are invalid", "validation_error");
  await query("DELETE dbo.pbr_country_selections WHERE pbrId=@id", (request) => request.input("id", sql.Int, id));
  for (const countryId of countryIds) await query("INSERT dbo.pbr_country_selections(pbrId,countryId) VALUES(@id,@countryId)",
    (request) => request.input("id", sql.Int, id).input("countryId", sql.Int, countryId));
  await auditMutation(req.user!, "pbr.countries.update", "pbr", id, { countryIds });
  res.json({ countryIds });
}));

router.post("/:id/close", requireRoles("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const pbr = await query<{ status: string }>("SELECT status FROM dbo.pbrs WHERE id=@id", (request) => request.input("id", sql.Int, id));
  if (!pbr.recordset[0]) throw new HttpError(404, "PBR not found", "not_found");
  if (pbr.recordset[0].status === "CLOSED") throw new HttpError(409, "PBR is already closed", "workflow_conflict");
  const result = await query("UPDATE dbo.pbrs SET status='CLOSED',closedBy=@userId,closedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id",
    (request) => request.input("id", sql.Int, id).input("userId", sql.Int, req.user!.id));
  await auditMutation(req.user!, "pbr.close", "pbr", id);
  const disclosure = await query<{ createdBy: number }>(
    "SELECT d.createdBy FROM dbo.pbrs p JOIN dbo.disclosures d ON d.id=p.disclosureId WHERE p.id=@id",
    (request) => request.input("id", sql.Int, id));
  await notifyRoles(["SENIOR_MANAGER"], "PBR report closed", `PBR report ${id} has been closed.`, "pbr", id);
  await notifyUsers(disclosure.recordset.map((row) => row.createdBy), "PBR application requested", `Complete the application form for PBR report ${id}.`, "pbr", id);
  res.json({ pbr: result.recordset[0] });
}));

router.post("/:id/application", requireRoles("PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const { applicationNumber, filedAt } = parseBody(z.object({
    applicationNumber: z.string().trim().max(100).optional(),
    filedAt: z.coerce.date().optional()
  }), req.body);
  const parent = await query<{ status: string }>("SELECT status FROM dbo.pbrs WHERE id=@id", (request) => request.input("id", sql.Int, id));
  if (!parent.recordset[0]) throw new HttpError(404, "PBR not found", "not_found");
  if (parent.recordset[0].status === "CLOSED") throw new HttpError(409, "Cannot create an application for a closed PBR", "workflow_conflict");
  const countries = await query("SELECT countryId FROM dbo.pbr_country_selections WHERE pbrId=@id", (request) => request.input("id", sql.Int, id));
  const assessment = await query<{ selectionMask: number }>("SELECT TOP 1 selectionMask FROM dbo.pbr_assessments WHERE pbrId=@id ORDER BY createdAt DESC",
    (request) => request.input("id", sql.Int, id));
  if (!assessment.recordset[0]) throw new HttpError(409, "Complete a PBR assessment before application", "workflow_conflict");
  assertPbrReady(assessment.recordset[0].selectionMask, countries.recordset.map((row) => String((row as { countryId: number }).countryId)));
  const result = await query("INSERT dbo.pbr_applications(pbrId,applicationNumber,filedAt,status) OUTPUT inserted.* VALUES(@id,@number,@filedAt,@status)",
    (request) => request.input("id", sql.Int, id).input("number", sql.NVarChar(100), applicationNumber ?? null)
      .input("filedAt", sql.DateTime2, filedAt ?? null).input("status", sql.NVarChar(30), filedAt ? "FILED" : "DRAFT"));
  await query("UPDATE dbo.pbrs SET status='APPLICATION_CREATED',updatedAt=SYSUTCDATETIME() WHERE id=@id",
    (request) => request.input("id", sql.Int, id));
  const application = result.recordset[0] as { id: number };
  await auditMutation(req.user!, "pbr.application.create", "pbr_application", application.id, { pbrId: id });
  res.status(201).json({ application });
}));

export default router;
export { assessmentRouter as pbrAssessmentRouter };
