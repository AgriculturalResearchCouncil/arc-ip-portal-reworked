"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pbrAssessmentRouter = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const audit_1 = require("../audit");
const asyncHandler_1 = require("../asyncHandler");
const middleware_1 = require("../auth/middleware");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const errors_1 = require("../errors");
const stateMachine_1 = require("../workflow/stateMachine");
const validation_1 = require("../validation");
const notifications_1 = require("../notifications");
const recordAccess_1 = require("../recordAccess");
const router = (0, express_1.Router)();
const assessmentRouter = (0, express_1.Router)();
exports.pbrAssessmentRouter = assessmentRouter;
const editRoles = ["MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"];
const recordReaders = [...recordAccess_1.recordReaderRoles, "PATENT_ATTORNEY"];
const requireSuitablePbrAssessment = async (pbrId) => {
    const approval = await (0, query_1.query)(`SELECT a.id FROM dbo.pbrs p
      JOIN dbo.assessments a ON a.id=p.assessmentId
      JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
      WHERE p.id=@id AND mechanism.code='PBR' AND a.status='SIGNED_OFF'
        AND a.decision='Suitable' AND a.seniorSignedAt IS NOT NULL`,
      (request) => request.input("id", pool_1.sql.Int, pbrId));
    if (!approval.recordset[0])
        throw new errors_1.HttpError(409, "PBR Phase 2 actions require a suitable senior-manager sign-off", "workflow_conflict");
};
router.get("/applications", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const isManager = (0, recordAccess_1.canReadAllRecords)(req.user) || req.user.roles.includes("PATENT_ATTORNEY");
    const result = await (0, query_1.query)(`SELECT a.*,p.disclosureId,d.title AS disclosureTitle FROM dbo.pbr_applications a
     JOIN dbo.pbrs p ON p.id=a.pbrId JOIN dbo.disclosures d ON d.id=p.disclosureId
     WHERE @isManager=1 OR d.createdBy=@userId ORDER BY a.createdAt DESC`, (request) => request.input("isManager", pool_1.sql.Bit, isManager).input("userId", pool_1.sql.Int, req.user.id));
    res.json(result.recordset);
}));
router.get("/applications/:id", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const isManager = (0, recordAccess_1.canReadAllRecords)(req.user) || req.user.roles.includes("PATENT_ATTORNEY");
    const result = await (0, query_1.query)(`SELECT a.id,a.pbrId,a.jurisdictionId,a.applicationNumber,a.filedAt,a.status,a.submittedAt,a.createdAt,
       p.disclosureId,d.title AS disclosureTitle,j.name AS jurisdictionName
     FROM dbo.pbr_applications a JOIN dbo.pbrs p ON p.id=a.pbrId
     JOIN dbo.disclosures d ON d.id=p.disclosureId LEFT JOIN dbo.Jurisdictions j ON j.id=a.jurisdictionId
     WHERE a.id=@id AND (@isManager=1 OR d.createdBy=@userId)`, (request) => request.input("id", pool_1.sql.Int, id).input("isManager", pool_1.sql.Bit, isManager).input("userId", pool_1.sql.Int, req.user.id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "PBR application not found", "not_found");
    res.json({ application: result.recordset[0] });
}));
router.get("/applications/:id/submit-form", (0, middleware_1.requireRoles)("USER", ...recordReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT a.*,d.createdBy AS disclosureOwner FROM dbo.pbr_applications a
     JOIN dbo.pbrs p ON p.id=a.pbrId JOIN dbo.disclosures d ON d.id=p.disclosureId WHERE a.id=@id`, (request) => request.input("id", pool_1.sql.Int, id));
    const application = result.recordset[0];
    if (!application)
        throw new errors_1.HttpError(404, "PBR application not found", "not_found");
    if (!(0, recordAccess_1.canReadAllRecords)(req.user) && !req.user.roles.includes("PATENT_ATTORNEY")
        && application.disclosureOwner !== req.user.id) {
        throw new errors_1.HttpError(403, "You do not have access to this PBR application", "forbidden");
    }
    res.json({ application });
}));
router.post("/applications/:id/submit-form", (0, middleware_1.requireRoles)("USER"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const formData = (0, validation_1.parseBody)(zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()), req.body);
    const app = await (0, query_1.query)("SELECT d.createdBy AS disclosureOwner,a.status FROM dbo.pbr_applications a JOIN dbo.pbrs p ON p.id=a.pbrId JOIN dbo.disclosures d ON d.id=p.disclosureId WHERE a.id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!app.recordset[0])
        throw new errors_1.HttpError(404, "PBR application not found", "not_found");
    if (app.recordset[0].disclosureOwner !== req.user.id)
        throw new errors_1.HttpError(403, "Only the disclosure creator may submit this PBR application", "forbidden");
    if (app.recordset[0].status === "SUBMITTED")
        throw new errors_1.HttpError(409, "PBR application was already submitted", "workflow_conflict");
    const result = await (0, query_1.query)("UPDATE dbo.pbr_applications SET formDataJson=@formData,submittedBy=@userId,submittedAt=SYSUTCDATETIME(),status='SUBMITTED' OUTPUT inserted.* WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id).input("userId", pool_1.sql.Int, req.user.id)
        .input("formData", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify(formData)));
    await (0, audit_1.auditMutation)(req.user, "pbr.application.submit", "pbr_application", id);
    res.json({ application: result.recordset[0] });
}));
assessmentRouter.get("/:id/pbr", (0, middleware_1.requireRoles)(...recordReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT varietyOverview,innovationNovelty,commercialPotential,strategicAlignment,ownershipConfirmation,
       collaboratorRights,fundingAgreements,conclusion,isClarity,isUniformity,isStability,isNovelty
     FROM dbo.pbr_assessments WHERE assessmentId=@id`, (request) => request.input("id", pool_1.sql.Int, assessmentId));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "PBR assessment not found", "not_found");
    res.json({ assessment: result.recordset[0] });
}));
assessmentRouter.get("/:id/pbr/strategy", (0, middleware_1.requireRoles)(...recordReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT s.* FROM dbo.pbr_strategies s JOIN dbo.pbrs p ON p.id=s.pbrId WHERE p.assessmentId=@id ORDER BY s.id`, (request) => request.input("id", pool_1.sql.Int, assessmentId));
    res.json(result.recordset);
}));
assessmentRouter.put("/:id/pbr", (0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        varietyOverview: zod_1.z.string().max(4000).default(""),
        innovationNovelty: zod_1.z.string().max(3000).default(""),
        commercialPotential: zod_1.z.string().max(3000).default(""),
        strategicAlignment: zod_1.z.string().max(3000).default(""),
        ownershipConfirmation: zod_1.z.string().max(1500).default(""),
        collaboratorRights: zod_1.z.string().max(1500).default(""),
        fundingAgreements: zod_1.z.string().max(1500).default(""),
        conclusion: zod_1.z.enum(["Suitable", "AdditionalData", "NotRecommended"]),
        isClarity: zod_1.z.boolean(),
        isUniformity: zod_1.z.boolean(),
        isStability: zod_1.z.boolean(),
        isNovelty: zod_1.z.boolean()
    }), req.body);
    const words = (value) => value.trim().split(/\s+/).filter(Boolean).length;
    if (words(body.varietyOverview) > 200 || [body.innovationNovelty, body.commercialPotential, body.strategicAlignment].some((value) => words(value) > 150)) {
        throw new errors_1.HttpError(400, "PBR overview and narrative word limits exceeded", "validation_error");
    }
    if (body.conclusion === "Suitable" && ![body.isClarity, body.isUniformity, body.isStability, body.isNovelty].every(Boolean)) {
        throw new errors_1.HttpError(400, "All four protectability answers are required for a suitable conclusion", "validation_error");
    }
    const selectionMask = Number(body.isClarity) | (Number(body.isUniformity) << 1) | (Number(body.isStability) << 2) | (Number(body.isNovelty) << 3);
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    let saved;
    try {
        const assessment = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, assessmentId)
            .query("SELECT disclosureId,status,seniorSignedAt FROM dbo.assessments WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
        if (!assessment.recordset[0])
            throw new errors_1.HttpError(404, "Assessment not found", "not_found");
        if (assessment.recordset[0].status !== "IN_PROGRESS" || assessment.recordset[0].seniorSignedAt) {
            throw new errors_1.HttpError(409, "PBR assessment changes are only allowed while in progress or after a senior-manager return", "workflow_conflict");
        }
        let pbr = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, assessmentId)
            .query("SELECT id,status FROM dbo.pbrs WHERE assessmentId=@id");
        if (!pbr.recordset[0]) {
            const available = await new pool_1.sql.Request(transaction).input("disclosureId", pool_1.sql.Int, assessment.recordset[0].disclosureId)
                .query("SELECT TOP 1 id,status FROM dbo.pbrs WITH (UPDLOCK,HOLDLOCK) WHERE disclosureId=@disclosureId AND assessmentId IS NULL AND status<>'CLOSED' ORDER BY createdAt");
            if (available.recordset[0]) {
                await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, available.recordset[0].id).input("assessmentId", pool_1.sql.Int, assessmentId)
                    .query("UPDATE dbo.pbrs SET assessmentId=@assessmentId,updatedAt=SYSUTCDATETIME() WHERE id=@id");
                pbr = available;
            }
            else {
                pbr = await new pool_1.sql.Request(transaction).input("disclosureId", pool_1.sql.Int, assessment.recordset[0].disclosureId)
                    .input("assessmentId", pool_1.sql.Int, assessmentId).input("userId", pool_1.sql.Int, req.user.id)
                    .query("INSERT dbo.pbrs(disclosureId,assessmentId,createdBy) OUTPUT inserted.id,inserted.status VALUES(@disclosureId,@assessmentId,@userId)");
            }
        }
        if (pbr.recordset[0].status === "CLOSED")
            throw new errors_1.HttpError(409, "Closed PBR assessments are immutable", "workflow_conflict");
        const result = await new pool_1.sql.Request(transaction).input("assessmentId", pool_1.sql.Int, assessmentId).input("pbrId", pool_1.sql.Int, pbr.recordset[0].id)
            .input("userId", pool_1.sql.Int, req.user.id).input("mask", pool_1.sql.TinyInt, selectionMask)
            .input("overview", pool_1.sql.NVarChar(4000), body.varietyOverview).input("novelty", pool_1.sql.NVarChar(3000), body.innovationNovelty)
            .input("commercial", pool_1.sql.NVarChar(3000), body.commercialPotential).input("alignment", pool_1.sql.NVarChar(3000), body.strategicAlignment)
            .input("ownership", pool_1.sql.NVarChar(1500), body.ownershipConfirmation).input("collaborators", pool_1.sql.NVarChar(1500), body.collaboratorRights)
            .input("funding", pool_1.sql.NVarChar(1500), body.fundingAgreements).input("conclusion", pool_1.sql.NVarChar(40), body.conclusion)
            .input("clarity", pool_1.sql.Bit, body.isClarity).input("uniformity", pool_1.sql.Bit, body.isUniformity)
            .input("stability", pool_1.sql.Bit, body.isStability).input("isNovelty", pool_1.sql.Bit, body.isNovelty).query(`MERGE dbo.pbr_assessments WITH (HOLDLOCK) AS target
     USING (SELECT @assessmentId AS assessmentId) AS source ON target.assessmentId=source.assessmentId
     WHEN MATCHED THEN UPDATE SET pbrId=@pbrId,assessorId=@userId,selectionMask=@mask,varietyOverview=@overview,
       innovationNovelty=@novelty,commercialPotential=@commercial,strategicAlignment=@alignment,
       ownershipConfirmation=@ownership,collaboratorRights=@collaborators,fundingAgreements=@funding,
       conclusion=@conclusion,isClarity=@clarity,isUniformity=@uniformity,isStability=@stability,isNovelty=@isNovelty
     WHEN NOT MATCHED THEN INSERT(pbrId,assessmentId,assessorId,selectionMask,varietyOverview,innovationNovelty,commercialPotential,strategicAlignment,ownershipConfirmation,collaboratorRights,fundingAgreements,conclusion,isClarity,isUniformity,isStability,isNovelty)
       VALUES(@pbrId,@assessmentId,@userId,@mask,@overview,@novelty,@commercial,@alignment,@ownership,@collaborators,@funding,@conclusion,@clarity,@uniformity,@stability,@isNovelty)
     OUTPUT inserted.*;`);
        saved = result.recordset[0];
        await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, pbr.recordset[0].id)
            .query("UPDATE dbo.pbrs SET status='ASSESSED',updatedAt=SYSUTCDATETIME() WHERE id=@id AND status<>'CLOSED'");
        await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, req.user.id).input("id", pool_1.sql.Int, assessmentId)
            .input("details", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify({ conclusion: body.conclusion }))
            .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,'pbr.assessment.save','pbr_assessment',@id,@details)");
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    res.json({ assessment: saved });
}));
assessmentRouter.post("/:id/pbr/strategy", (0, middleware_1.requireRoles)(...editRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const strategyJson = (0, validation_1.parseBody)(zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()), req.body ?? {});
    const pbr = await (0, query_1.query)(`SELECT p.id,p.status,a.status AS assessmentStatus,a.decision,a.seniorSignedAt
      FROM dbo.pbrs p JOIN dbo.assessments a ON a.id=p.assessmentId WHERE a.id=@assessmentId`,
      (request) => request.input("assessmentId", pool_1.sql.Int, assessmentId));
    if (!pbr.recordset[0])
        throw new errors_1.HttpError(409, "Save the PBR assessment before creating a strategy", "workflow_conflict");
    if (pbr.recordset[0].assessmentStatus !== "SIGNED_OFF" || pbr.recordset[0].decision !== "Suitable" || !pbr.recordset[0].seniorSignedAt)
        throw new errors_1.HttpError(409, "PBR strategy creation requires a suitable senior-manager sign-off", "workflow_conflict");
    if (pbr.recordset[0].status === "CLOSED")
        throw new errors_1.HttpError(409, "Closed PBR strategies are immutable", "workflow_conflict");
    const result = await (0, query_1.query)("INSERT dbo.pbr_strategies(pbrId,strategy,strategyJson,createdBy) OUTPUT inserted.* VALUES(@pbrId,'PBR',@strategy,@userId)", (request) => request.input("pbrId", pool_1.sql.Int, pbr.recordset[0].id).input("strategy", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify(strategyJson))
        .input("userId", pool_1.sql.Int, req.user.id));
    const strategy = result.recordset[0];
    await (0, audit_1.auditMutation)(req.user, "pbr.strategy.create", "pbr_strategy", strategy.id, { pbrId: pbr.recordset[0].id });
    res.status(201).json({ strategy });
}));
router.get("/strategy/:strategyId/countries", (0, middleware_1.requireRoles)(...recordReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const strategyId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.strategyId);
    const result = await (0, query_1.query)(`SELECT c.id,c.code,c.name FROM dbo.pbr_strategies s
     JOIN dbo.pbr_country_selections selection ON selection.pbrId=s.pbrId
     JOIN dbo.countries c ON c.id=selection.countryId WHERE s.id=@id ORDER BY c.name`, (request) => request.input("id", pool_1.sql.Int, strategyId));
    res.json(result.recordset);
}));
router.put("/strategy/:strategyId/countries", (0, middleware_1.requireRoles)(...editRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const strategyId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.strategyId);
    const { countryIds } = (0, validation_1.parseBody)(zod_1.z.object({ countryIds: zod_1.z.array(validation_1.idSchema).min(1).max(300) })
        .refine((value) => new Set(value.countryIds).size === value.countryIds.length, "Country IDs must be unique"), req.body);
    const strategy = await (0, query_1.query)(`SELECT s.pbrId,p.status,a.status AS assessmentStatus,a.decision,a.seniorSignedAt
      FROM dbo.pbr_strategies s JOIN dbo.pbrs p ON p.id=s.pbrId
      JOIN dbo.assessments a ON a.id=p.assessmentId WHERE s.id=@id`,
      (request) => request.input("id", pool_1.sql.Int, strategyId));
    if (!strategy.recordset[0])
        throw new errors_1.HttpError(404, "PBR strategy not found", "not_found");
    if (strategy.recordset[0].status === "CLOSED")
        throw new errors_1.HttpError(409, "Closed PBR strategies are immutable", "workflow_conflict");
    if (strategy.recordset[0].assessmentStatus !== "SIGNED_OFF" || strategy.recordset[0].decision !== "Suitable" || !strategy.recordset[0].seniorSignedAt)
        throw new errors_1.HttpError(409, "PBR country selection requires a suitable senior-manager sign-off", "workflow_conflict");
    const found = await (0, query_1.query)(`SELECT id FROM dbo.countries WHERE id IN (${countryIds.map((_item, index) => `@c${index}`).join(",")}) AND isActive=1`, (request) => countryIds.reduce((bound, countryId, index) => bound.input(`c${index}`, pool_1.sql.Int, countryId), request));
    if (found.recordset.length !== countryIds.length)
        throw new errors_1.HttpError(400, "One or more countries are invalid", "validation_error");
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, strategy.recordset[0].pbrId)
            .query("DELETE dbo.pbr_country_selections WHERE pbrId=@id");
        for (const countryId of countryIds)
            await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, strategy.recordset[0].pbrId)
                .input("countryId", pool_1.sql.Int, countryId).query("INSERT dbo.pbr_country_selections(pbrId,countryId) VALUES(@id,@countryId)");
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "pbr.countries.update", "pbr", strategy.recordset[0].pbrId, { countryIds });
    res.json({ countryIds });
}));
router.get("/strategy/:strategyId/close", (0, middleware_1.requireRoles)(...recordReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const strategyId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.strategyId);
    const result = await (0, query_1.query)(`SELECT p.*,a.id AS applicationId,a.status AS applicationStatus FROM dbo.pbr_strategies s
     JOIN dbo.pbrs p ON p.id=s.pbrId LEFT JOIN dbo.pbr_applications a ON a.pbrId=p.id WHERE s.id=@id`, (request) => request.input("id", pool_1.sql.Int, strategyId));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "PBR strategy not found", "not_found");
    res.json({ pbr: result.recordset[0] });
}));
router.post("/strategy/:strategyId/close", (0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const strategyId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.strategyId);
    const strategy = await (0, query_1.query)(`SELECT s.pbrId,p.disclosureId,a.status AS assessmentStatus,
      a.decision,a.seniorSignedAt FROM dbo.pbr_strategies s JOIN dbo.pbrs p ON p.id=s.pbrId
      JOIN dbo.assessments a ON a.id=p.assessmentId WHERE s.id=@id`,
      (request) => request.input("id", pool_1.sql.Int, strategyId));
    if (!strategy.recordset[0])
        throw new errors_1.HttpError(404, "PBR strategy not found", "not_found");
    if (strategy.recordset[0].assessmentStatus !== "SIGNED_OFF" || strategy.recordset[0].decision !== "Suitable" || !strategy.recordset[0].seniorSignedAt)
        throw new errors_1.HttpError(409, "PBR closure requires a suitable senior-manager sign-off", "workflow_conflict");
    const pbrId = strategy.recordset[0].pbrId;
    const assessed = await (0, query_1.query)("SELECT TOP 1 selectionMask FROM dbo.pbr_assessments WHERE pbrId=@id ORDER BY createdAt DESC", (request) => request.input("id", pool_1.sql.Int, pbrId));
    const countries = await (0, query_1.query)("SELECT countryId FROM dbo.pbr_country_selections WHERE pbrId=@id", (request) => request.input("id", pool_1.sql.Int, pbrId));
    if (!assessed.recordset[0] || assessed.recordset[0].selectionMask < 1 || !countries.recordset.length) {
        throw new errors_1.HttpError(409, "Complete the PBR assessment and country selection before closing", "workflow_conflict");
    }
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    let closedPbr;
    let app;
    try {
        const current = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, pbrId)
            .query("SELECT status FROM dbo.pbrs WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
        if (!current.recordset[0] || current.recordset[0].status === "CLOSED") {
            throw new errors_1.HttpError(409, "PBR is already closed or unavailable", "workflow_conflict");
        }
        const existingApplication = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, pbrId)
            .query("SELECT id FROM dbo.pbr_applications WITH (UPDLOCK,HOLDLOCK) WHERE pbrId=@id");
        if (existingApplication.recordset[0])
            throw new errors_1.HttpError(409, "A PBR application already exists", "workflow_conflict");
        const updated = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, pbrId).input("userId", pool_1.sql.Int, req.user.id)
            .query("UPDATE dbo.pbrs SET status='CLOSED',closedBy=@userId,closedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id");
        const application = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, pbrId)
            .query("INSERT dbo.pbr_applications(pbrId,status) OUTPUT inserted.* VALUES(@id,'REQUESTED')");
        closedPbr = updated.recordset[0];
        app = application.recordset[0];
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "pbr.close", "pbr", pbrId, { applicationId: app.id });
    const disclosureOwner = await (0, query_1.query)("SELECT createdBy FROM dbo.disclosures WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, strategy.recordset[0].disclosureId));
    await (0, notifications_1.notifyRoles)(["SENIOR_MANAGER"], "PBR report closed", `PBR strategy ${strategyId} has been closed.`, "pbr", pbrId);
    res.json({ pbr: closedPbr, application: app });
}));
router.get("/", (0, middleware_1.requireRoles)(...recordReaders), (0, asyncHandler_1.asyncHandler)(async (_req, res) => {
    const result = await (0, query_1.query)("SELECT p.*,d.title AS disclosureTitle FROM dbo.pbrs p JOIN dbo.disclosures d ON d.id=p.disclosureId ORDER BY p.createdAt DESC");
    res.json({ pbrs: result.recordset });
}));
router.post("/", (0, middleware_1.requireRoles)(...editRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const { disclosureId } = (0, validation_1.parseBody)(zod_1.z.object({ disclosureId: validation_1.idSchema }), req.body);
    const result = await (0, query_1.query)("INSERT dbo.pbrs(disclosureId,createdBy) OUTPUT inserted.* VALUES(@disclosureId,@userId)", (request) => request.input("disclosureId", pool_1.sql.Int, disclosureId).input("userId", pool_1.sql.Int, req.user.id));
    const pbr = result.recordset[0];
    await (0, audit_1.auditMutation)(req.user, "pbr.create", "pbr", pbr.id);
    res.status(201).json({ pbr });
}));
router.put("/:id/assessment", (0, middleware_1.requireRoles)(...editRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        selectionMask: zod_1.z.number().int().min(1).max(15),
        comments: validation_1.nonEmptyString.nullable().optional()
    }), req.body);
    (0, stateMachine_1.assertPbrReady)(body.selectionMask, ["selected"]);
    const existing = await (0, query_1.query)("SELECT id FROM dbo.pbrs WHERE id=@id AND status='DRAFT'", (request) => request.input("id", pool_1.sql.Int, id));
    if (!existing.recordset[0])
        throw new errors_1.HttpError(404, "Open PBR not found", "not_found");
    const result = await (0, query_1.query)("INSERT dbo.pbr_assessments(pbrId,assessorId,selectionMask,comments) OUTPUT inserted.* VALUES(@id,@userId,@mask,@comments)", (request) => request.input("id", pool_1.sql.Int, id).input("userId", pool_1.sql.Int, req.user.id)
        .input("mask", pool_1.sql.TinyInt, body.selectionMask).input("comments", pool_1.sql.NVarChar(pool_1.sql.MAX), body.comments ?? null));
    await (0, query_1.query)("UPDATE dbo.pbrs SET status='ASSESSED',updatedAt=SYSUTCDATETIME() WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    await (0, audit_1.auditMutation)(req.user, "pbr.assessment.save", "pbr", id, { selectionMask: body.selectionMask });
    res.json({ assessment: result.recordset[0] });
}));
router.put("/:id/strategy", (0, middleware_1.requireRoles)(...editRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        strategies: zod_1.z.array(zod_1.z.object({ strategy: zod_1.z.string().trim().min(1).max(40), selected: zod_1.z.boolean(), rationale: zod_1.z.string().max(4000).optional() })).min(1).max(30)
    }).refine((value) => new Set(value.strategies.map((item) => item.strategy)).size === value.strategies.length, "Strategies must be unique"), req.body);
    const existing = await (0, query_1.query)("SELECT id FROM dbo.pbrs WHERE id=@id AND status<>'CLOSED'", (request) => request.input("id", pool_1.sql.Int, id));
    if (!existing.recordset[0])
        throw new errors_1.HttpError(404, "Open PBR not found", "not_found");
    await requireSuitablePbrAssessment(id);
    await (0, query_1.query)("DELETE dbo.pbr_strategies WHERE pbrId=@id", (request) => request.input("id", pool_1.sql.Int, id));
    for (const item of body.strategies) {
        await (0, query_1.query)("INSERT dbo.pbr_strategies(pbrId,strategy,selected,rationale) VALUES(@id,@strategy,@selected,@rationale)", (request) => request.input("id", pool_1.sql.Int, id).input("strategy", pool_1.sql.NVarChar(40), item.strategy)
            .input("selected", pool_1.sql.Bit, item.selected).input("rationale", pool_1.sql.NVarChar(pool_1.sql.MAX), item.rationale ?? null));
    }
    await (0, audit_1.auditMutation)(req.user, "pbr.strategy.update", "pbr", id, { count: body.strategies.length });
    res.json({ updated: true });
}));
router.put("/:id/countries", (0, middleware_1.requireRoles)(...editRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const { countryIds } = (0, validation_1.parseBody)(zod_1.z.object({ countryIds: zod_1.z.array(validation_1.idSchema).min(1).max(300) })
        .refine((value) => new Set(value.countryIds).size === value.countryIds.length, "Country IDs must be unique"), req.body);
    const pbr = await (0, query_1.query)("SELECT id FROM dbo.pbrs WHERE id=@id AND status<>'CLOSED'", (request) => request.input("id", pool_1.sql.Int, id));
    if (!pbr.recordset[0])
        throw new errors_1.HttpError(404, "Open PBR not found", "not_found");
    await requireSuitablePbrAssessment(id);
    const found = await (0, query_1.query)(`SELECT id FROM dbo.countries WHERE id IN (${countryIds.map((_item, index) => `@c${index}`).join(",")}) AND isActive=1`, (request) => countryIds.reduce((bound, countryId, index) => bound.input(`c${index}`, pool_1.sql.Int, countryId), request));
    if (found.recordset.length !== countryIds.length)
        throw new errors_1.HttpError(400, "One or more countries are invalid", "validation_error");
    await (0, query_1.query)("DELETE dbo.pbr_country_selections WHERE pbrId=@id", (request) => request.input("id", pool_1.sql.Int, id));
    for (const countryId of countryIds)
        await (0, query_1.query)("INSERT dbo.pbr_country_selections(pbrId,countryId) VALUES(@id,@countryId)", (request) => request.input("id", pool_1.sql.Int, id).input("countryId", pool_1.sql.Int, countryId));
    await (0, audit_1.auditMutation)(req.user, "pbr.countries.update", "pbr", id, { countryIds });
    res.json({ countryIds });
}));
router.post("/:id/close", (0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const pbr = await (0, query_1.query)("SELECT status FROM dbo.pbrs WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!pbr.recordset[0])
        throw new errors_1.HttpError(404, "PBR not found", "not_found");
    if (pbr.recordset[0].status === "CLOSED")
        throw new errors_1.HttpError(409, "PBR is already closed", "workflow_conflict");
    await requireSuitablePbrAssessment(id);
    const result = await (0, query_1.query)("UPDATE dbo.pbrs SET status='CLOSED',closedBy=@userId,closedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id).input("userId", pool_1.sql.Int, req.user.id));
    await (0, audit_1.auditMutation)(req.user, "pbr.close", "pbr", id);
    const disclosure = await (0, query_1.query)("SELECT d.createdBy FROM dbo.pbrs p JOIN dbo.disclosures d ON d.id=p.disclosureId WHERE p.id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    await (0, notifications_1.notifyRoles)(["SENIOR_MANAGER"], "PBR report closed", `PBR report ${id} has been closed.`, "pbr", id);
    res.json({ pbr: result.recordset[0] });
}));
router.post("/:id/application", (0, middleware_1.requireRoles)("PATENT_ATTORNEY", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const { applicationNumber, filedAt } = (0, validation_1.parseBody)(zod_1.z.object({
        applicationNumber: zod_1.z.string().trim().max(100).optional(),
        filedAt: zod_1.z.coerce.date().optional()
    }), req.body);
    const parent = await (0, query_1.query)("SELECT p.status,p.disclosureId,d.title AS disclosureTitle FROM dbo.pbrs p JOIN dbo.disclosures d ON d.id=p.disclosureId WHERE p.id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!parent.recordset[0])
        throw new errors_1.HttpError(404, "PBR not found", "not_found");
    if (parent.recordset[0].status === "CLOSED")
        throw new errors_1.HttpError(409, "Cannot create an application for a closed PBR", "workflow_conflict");
    await requireSuitablePbrAssessment(id);
    const countries = await (0, query_1.query)("SELECT countryId FROM dbo.pbr_country_selections WHERE pbrId=@id", (request) => request.input("id", pool_1.sql.Int, id));
    const assessment = await (0, query_1.query)("SELECT TOP 1 selectionMask FROM dbo.pbr_assessments WHERE pbrId=@id ORDER BY createdAt DESC", (request) => request.input("id", pool_1.sql.Int, id));
    if (!assessment.recordset[0])
        throw new errors_1.HttpError(409, "Complete a PBR assessment before application", "workflow_conflict");
    (0, stateMachine_1.assertPbrReady)(assessment.recordset[0].selectionMask, countries.recordset.map((row) => String(row.countryId)));
    const result = await (0, query_1.query)("INSERT dbo.pbr_applications(pbrId,applicationNumber,filedAt,status) OUTPUT inserted.* VALUES(@id,@number,@filedAt,@status)", (request) => request.input("id", pool_1.sql.Int, id).input("number", pool_1.sql.NVarChar(100), applicationNumber ?? null)
        .input("filedAt", pool_1.sql.DateTime2, filedAt ?? null).input("status", pool_1.sql.NVarChar(30), filedAt ? "FILED" : "DRAFT"));
    await (0, query_1.query)("UPDATE dbo.pbrs SET status='APPLICATION_CREATED',updatedAt=SYSUTCDATETIME() WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    const application = result.recordset[0];
    if (filedAt) {
        await (0, query_1.query)(`MERGE dbo.asset_register WITH (HOLDLOCK) AS target
       USING (SELECT @applicationId AS pbrApplicationId) AS source ON target.pbrApplicationId=source.pbrApplicationId
       WHEN NOT MATCHED THEN INSERT(disclosureId,pbrApplicationId,protectionMechanismId,assetType,assetName,assetNumber,status,filedAt)
         VALUES(@disclosureId,@applicationId,(SELECT id FROM dbo.ProtectionMechanisms WHERE code='PBR'),
           'PBR',@assetName,@assetNumber,'ACTIVE',@filedAt);`, (request) => request.input("applicationId", pool_1.sql.Int, application.id)
            .input("disclosureId", pool_1.sql.Int, parent.recordset[0].disclosureId)
            .input("assetName", pool_1.sql.NVarChar(250), parent.recordset[0].disclosureTitle)
            .input("assetNumber", pool_1.sql.NVarChar(100), applicationNumber ?? null)
            .input("filedAt", pool_1.sql.DateTime2, filedAt));
    }
    await (0, audit_1.auditMutation)(req.user, "pbr.application.create", "pbr_application", application.id, { pbrId: id });
    res.status(201).json({ application });
}));
exports.default = router;
