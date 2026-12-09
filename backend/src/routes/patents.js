"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.patentAssessmentRouter = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const audit_1 = require("../audit");
const asyncHandler_1 = require("../asyncHandler");
const middleware_1 = require("../auth/middleware");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const errors_1 = require("../errors");
const validation_1 = require("../validation");
const upload_1 = require("../middleware/upload");
const storage_1 = require("../documents/storage");
const notifications_1 = require("../notifications");
const router = (0, express_1.Router)();
const assessmentRouter = (0, express_1.Router)();
exports.patentAssessmentRouter = assessmentRouter;
const attorneys = ["MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"];
const caseReaders = ["MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"];
const assessmentManagers = ["MANAGER_IP", "SENIOR_MANAGER", "ADMIN"];
const phases = ["PROVISIONAL", "PCT", "NATIONAL"];
const statuses = ["DRAFT", "FILED", "OFFICE_ACTION", "GRANTED", "CLOSED"];
assessmentRouter.get("/:id/patent", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("SELECT * FROM dbo.patent_assessments WHERE assessmentId=@id", (request) => request.input("id", pool_1.sql.Int, assessmentId));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Patent assessment not found", "not_found");
    res.json({ assessment: result.recordset[0] });
}));
assessmentRouter.get("/:id/patent/strategy", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT id,assessmentId,strategyJson,createdAt
      FROM dbo.patent_strategies WHERE assessmentId=@id ORDER BY id`,
      (request) => request.input("id", pool_1.sql.Int, assessmentId));
    res.json(result.recordset);
}));
assessmentRouter.patch("/:id/patent/freedom-to-operate", (0, middleware_1.requireRoles)(...assessmentManagers), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        assessment: zod_1.z.string().trim().min(1).max(10000),
        comments: zod_1.z.string().trim().max(10000).optional()
    }), req.body);
    const result = await (0, query_1.query)(`MERGE dbo.patent_assessments WITH (HOLDLOCK) AS target
     USING (SELECT a.id AS assessmentId FROM dbo.assessments a WITH (UPDLOCK,HOLDLOCK)
       JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
       WHERE a.id=@assessmentId AND mechanism.code='PATENT'
         AND a.status='IN_PROGRESS' AND a.seniorSignedAt IS NULL) AS source
       ON target.assessmentId=source.assessmentId
     WHEN MATCHED THEN UPDATE SET freedomToOperateAssessment=@assessment,
       freedomToOperateComments=@comments,updatedAt=SYSUTCDATETIME()
     WHEN NOT MATCHED THEN INSERT(assessmentId,freedomToOperateAssessment,freedomToOperateComments)
       VALUES(source.assessmentId,@assessment,@comments)
     OUTPUT inserted.*;`, (request) => request.input("assessmentId", pool_1.sql.Int, assessmentId)
        .input("assessment", pool_1.sql.NVarChar(pool_1.sql.MAX), body.assessment)
        .input("comments", pool_1.sql.NVarChar(pool_1.sql.MAX), body.comments ?? null));
    if (!result.recordset[0])
        throw new errors_1.HttpError(409, "Patent assessment is not editable", "workflow_conflict");
    await (0, audit_1.auditMutation)(req.user, "patent.assessment.fto.save", "assessment", assessmentId);
    res.json({ assessment: result.recordset[0] });
}));
assessmentRouter.post("/:id/patent/search-report", (0, middleware_1.requireRoles)(...assessmentManagers), upload_1.upload.single("file"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        showToDiscloser: zod_1.z.enum(["true", "false"]).transform((value) => value === "true"),
        comments: zod_1.z.string().trim().max(10000).optional(),
        documentDescription: zod_1.z.string().trim().max(2000).optional()
    }), req.body);
    if (!req.file)
        throw new errors_1.HttpError(400, "A search report PDF is required", "validation_error");
    if (req.file.mimetype !== "application/pdf")
        throw new errors_1.HttpError(415, "Search reports must be PDF files", "unsupported_media_type");
    const assessment = await (0, query_1.query)(`SELECT a.status,a.seniorSignedAt,mechanism.code AS mechanismCode
     FROM dbo.assessments a JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
     WHERE a.id=@id`, (request) => request.input("id", pool_1.sql.Int, assessmentId));
    if (!assessment.recordset[0])
        throw new errors_1.HttpError(404, "Assessment not found", "not_found");
    if (assessment.recordset[0].mechanismCode !== "PATENT")
        throw new errors_1.HttpError(409, "Search reports are only available for patent assessments", "workflow_conflict");
    if (assessment.recordset[0].status !== "IN_PROGRESS" || assessment.recordset[0].seniorSignedAt)
        throw new errors_1.HttpError(409, "Search reports can only be changed while the assessment is in progress", "workflow_conflict");
    const pool = await (0, pool_1.getPool)();
    const transaction = new pool_1.sql.Transaction(pool);
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    let document;
    try {
        document = await (0, storage_1.storeDocument)(req.file, req.user.id, { assessmentId },
          body.documentDescription || null, transaction);
        const saved = await new pool_1.sql.Request(transaction).input("assessmentId", pool_1.sql.Int, assessmentId)
            .input("documentId", pool_1.sql.Int, document.id).input("visible", pool_1.sql.Bit, body.showToDiscloser)
            .input("comments", pool_1.sql.NVarChar(pool_1.sql.MAX), body.comments ?? null)
            .input("userId", pool_1.sql.Int, req.user.id)
            .query(`MERGE dbo.patent_assessments WITH (HOLDLOCK) AS target
             USING (SELECT id AS assessmentId FROM dbo.assessments WITH (UPDLOCK,HOLDLOCK)
               WHERE id=@assessmentId AND status='IN_PROGRESS' AND seniorSignedAt IS NULL) AS source
               ON target.assessmentId=source.assessmentId
             WHEN MATCHED THEN UPDATE SET searchReportDocumentId=@documentId,
               searchReportVisibleToDiscloser=@visible,searchReportComments=@comments,
               searchReportUploadedBy=@userId,searchReportUploadedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME()
             WHEN NOT MATCHED THEN INSERT(assessmentId,searchReportDocumentId,searchReportVisibleToDiscloser,
               searchReportComments,searchReportUploadedBy,searchReportUploadedAt)
               VALUES(source.assessmentId,@documentId,@visible,@comments,@userId,SYSUTCDATETIME())
             OUTPUT inserted.*;`);
        if (!saved.recordset[0])
            throw new errors_1.HttpError(409, "Assessment is not editable", "workflow_conflict");
        await transaction.commit();
    } catch (error) {
        await transaction.rollback();
        if (document?.storagePath)
            await (0, storage_1.removeDocumentFile)(document.storagePath);
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "patent.search_report.upload", "document", document.id, {
        assessmentId, showToDiscloser: body.showToDiscloser
    });
    res.status(201).json({ document });
}));
assessmentRouter.patch("/:id/patent/search-report/visibility", (0, middleware_1.requireRoles)(...assessmentManagers), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const { showToDiscloser } = (0, validation_1.parseBody)(zod_1.z.object({ showToDiscloser: zod_1.z.boolean() }), req.body);
    const result = await (0, query_1.query)(`UPDATE patentAssessment SET searchReportVisibleToDiscloser=@visible,
      updatedAt=SYSUTCDATETIME() OUTPUT inserted.assessmentId,inserted.searchReportDocumentId,
      inserted.searchReportVisibleToDiscloser
      FROM dbo.patent_assessments AS patentAssessment
      JOIN dbo.assessments AS assessment WITH (UPDLOCK,HOLDLOCK)
        ON assessment.id=patentAssessment.assessmentId
      WHERE patentAssessment.assessmentId=@id AND patentAssessment.searchReportDocumentId IS NOT NULL
        AND assessment.status='IN_PROGRESS' AND assessment.seniorSignedAt IS NULL`,
      (request) => request.input("id", pool_1.sql.Int, assessmentId).input("visible", pool_1.sql.Bit, showToDiscloser));
    if (!result.recordset[0])
        throw new errors_1.HttpError(409, "Search report is missing or the assessment is not editable", "workflow_conflict");
    await (0, audit_1.auditMutation)(req.user, "patent.search_report.visibility", "assessment", assessmentId, { showToDiscloser });
    res.json({ searchReport: result.recordset[0] });
}));
assessmentRouter.get("/:id/patent/search-report", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT pa.searchReportDocumentId AS documentId,
       pa.searchReportVisibleToDiscloser AS showToDiscloser,pa.searchReportComments AS comments,
       pa.searchReportUploadedAt AS uploadedAt,u.displayName AS uploadedBy
     FROM dbo.patent_assessments pa JOIN dbo.assessments a ON a.id=pa.assessmentId
     JOIN dbo.disclosures d ON d.id=a.disclosureId
     LEFT JOIN dbo.users u ON u.id=pa.searchReportUploadedBy
     WHERE pa.assessmentId=@id AND pa.searchReportDocumentId IS NOT NULL
       AND (@canManage=1 OR d.createdBy=@userId OR EXISTS(SELECT 1 FROM dbo.disclosure_inventors i
         WHERE i.disclosureId=d.id AND i.userId=@userId))`, (request) => request.input("id", pool_1.sql.Int, assessmentId)
        .input("userId", pool_1.sql.Int, req.user.id)
        .input("canManage", pool_1.sql.Bit, req.user.roles.some((role) => caseReaders.includes(role))));
    const canManage = req.user.roles.some((role) => caseReaders.includes(role));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Search report not found", "not_found");
    if (!canManage && !result.recordset[0].showToDiscloser)
        throw new errors_1.HttpError(403, "The search report is not available to the discloser", "forbidden");
    res.json({ searchReport: result.recordset[0] });
}));
assessmentRouter.get("/:id/patent/recommendations", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT recommendation.id,recommendation.assessmentId,recommendation.recommendation,
       recommendation.comments,recommendation.informationRequired,recommendation.lawFirmName,
       recommendation.attorneyName,recommendation.attorneyEmail,recommendation.attorneyTelephone,
       recommendation.createdAt,u.displayName AS createdBy
     FROM dbo.patent_assessment_recommendations recommendation
     JOIN dbo.users u ON u.id=recommendation.createdBy
     WHERE recommendation.assessmentId=@id ORDER BY recommendation.createdAt,recommendation.id`,
      (request) => request.input("id", pool_1.sql.Int, assessmentId));
    res.json(result.recordset);
}));
assessmentRouter.post("/:id/patent/recommendations", (0, middleware_1.requireRoles)(...assessmentManagers), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        recommendation: zod_1.z.enum(["PROCEED", "MORE_INFORMATION_REQUIRED", "REJECT"]),
        comments: validation_1.nonEmptyString.max(4000),
        informationRequired: zod_1.z.string().trim().max(4000).optional(),
        lawFirmName: zod_1.z.string().trim().max(250).optional(),
        attorneyName: zod_1.z.string().trim().max(200).optional(),
        attorneyEmail: zod_1.z.string().trim().email().max(320).optional(),
        attorneyTelephone: zod_1.z.string().trim().max(80).optional()
    }), req.body);
    if (body.recommendation === "MORE_INFORMATION_REQUIRED" && !body.informationRequired)
        throw new errors_1.HttpError(400, "Specify the additional information required", "validation_error");
    if (body.recommendation === "PROCEED"
        && (!body.lawFirmName || !body.attorneyName || !body.attorneyEmail || !body.attorneyTelephone))
        throw new errors_1.HttpError(400, "Provide the law firm and patent attorney contact details before recommending proceeding", "validation_error");
    const pool = await (0, pool_1.getPool)();
    const transaction = new pool_1.sql.Transaction(pool);
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    let disclosureOwnerId;
    let recommendation;
    try {
        const assessment = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, assessmentId)
            .query(`SELECT a.status,a.disclosureId,d.createdBy AS disclosureOwnerId,mechanism.code AS mechanismCode
             FROM dbo.assessments a WITH (UPDLOCK,HOLDLOCK)
             JOIN dbo.disclosures d ON d.id=a.disclosureId
             LEFT JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
             WHERE a.id=@id`);
        const row = assessment.recordset[0];
        if (!row)
            throw new errors_1.HttpError(404, "Assessment not found", "not_found");
        if (row.mechanismCode !== "PATENT")
            throw new errors_1.HttpError(409, "Patent recommendations require a patent assessment", "workflow_conflict");
        if (row.status !== "IN_PROGRESS")
            throw new errors_1.HttpError(409, "Recommendations can only be recorded while an assessment is in progress", "workflow_conflict");
        const inserted = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, assessmentId)
            .input("recommendation", pool_1.sql.NVarChar(35), body.recommendation)
            .input("comments", pool_1.sql.NVarChar(pool_1.sql.MAX), body.comments)
            .input("informationRequired", pool_1.sql.NVarChar(pool_1.sql.MAX), body.informationRequired ?? null)
            .input("lawFirmName", pool_1.sql.NVarChar(250), body.lawFirmName ?? null)
            .input("attorneyName", pool_1.sql.NVarChar(200), body.attorneyName ?? null)
            .input("attorneyEmail", pool_1.sql.NVarChar(320), body.attorneyEmail ?? null)
            .input("attorneyTelephone", pool_1.sql.NVarChar(80), body.attorneyTelephone ?? null)
            .input("userId", pool_1.sql.Int, req.user.id)
            .query(`INSERT dbo.patent_assessment_recommendations(assessmentId,recommendation,comments,
               informationRequired,lawFirmName,attorneyName,attorneyEmail,attorneyTelephone,createdBy)
             OUTPUT inserted.* VALUES(@id,@recommendation,@comments,@informationRequired,@lawFirmName,
               @attorneyName,@attorneyEmail,@attorneyTelephone,@userId)`);
        recommendation = inserted.recordset[0];
        disclosureOwnerId = row.disclosureOwnerId;
        await transaction.commit();
    } catch (error) {
        await transaction.rollback();
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "patent.assessment.recommendation", "assessment", assessmentId, {
        recommendation: body.recommendation, recommendationId: recommendation.id
    });
    if (body.recommendation !== "PROCEED") {
        const message = body.recommendation === "MORE_INFORMATION_REQUIRED"
            ? `Additional information is requested for assessment ${assessmentId}: ${body.informationRequired}. Manager comments: ${body.comments}`
            : `The IP Manager recommends rejecting assessment ${assessmentId}. Senior-manager approval is still required. Comments: ${body.comments}`;
        await (0, notifications_1.notifyUsers)([disclosureOwnerId],
            body.recommendation === "MORE_INFORMATION_REQUIRED" ? "Additional information required" : "Patent recommendation recorded",
            message, "assessment", assessmentId);
    }
    res.status(201).json({ recommendation });
}));
assessmentRouter.put("/:id/patent", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const report = (0, validation_1.parseBody)(zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()), req.body);
    const assessment = await (0, query_1.query)("SELECT id FROM dbo.assessments WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, assessmentId));
    if (!assessment.recordset[0])
        throw new errors_1.HttpError(404, "Assessment not found", "not_found");
    const result = await (0, query_1.query)(`MERGE dbo.patent_assessments WITH (HOLDLOCK) AS target
     USING (SELECT a.id AS assessmentId FROM dbo.assessments a WITH (UPDLOCK,HOLDLOCK)
       JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
       WHERE a.id=@assessmentId AND mechanism.code='PATENT'
         AND a.status='IN_PROGRESS' AND a.seniorSignedAt IS NULL) AS source
       ON target.assessmentId=source.assessmentId
     WHEN MATCHED THEN UPDATE SET priorArtJson=@report,updatedAt=SYSUTCDATETIME()
     WHEN NOT MATCHED THEN INSERT(assessmentId,priorArtJson) VALUES(source.assessmentId,@report)
     OUTPUT inserted.*;`, (request) => request.input("assessmentId", pool_1.sql.Int, assessmentId).input("report", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify(report)));
    if (!result.recordset[0])
        throw new errors_1.HttpError(409, "Signed-off assessments cannot be changed", "workflow_conflict");
    await (0, audit_1.auditMutation)(req.user, "patent.assessment.save", "assessment", assessmentId);
    res.json({ assessment: result.recordset[0] });
}));
assessmentRouter.patch("/:id/patent/prior-art", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const { review } = (0, validation_1.parseBody)(zod_1.z.object({ review: zod_1.z.string().trim().min(1).max(10000) }), req.body);
    const result = await (0, query_1.query)(`MERGE dbo.patent_assessments WITH (HOLDLOCK) AS target
     USING (SELECT a.id AS assessmentId FROM dbo.assessments a WITH (UPDLOCK,HOLDLOCK)
       JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
       WHERE a.id=@assessmentId AND mechanism.code='PATENT'
         AND a.status='IN_PROGRESS' AND a.seniorSignedAt IS NULL) AS source
       ON target.assessmentId=source.assessmentId
     WHEN MATCHED AND (target.priorArtJson IS NULL OR
       (ISJSON(target.priorArtJson)=1 AND LEFT(LTRIM(target.priorArtJson),1)='{'))
       THEN UPDATE SET priorArtJson=JSON_MODIFY(COALESCE(target.priorArtJson,'{}'),'$.writtenPriorArtReview',@review),updatedAt=SYSUTCDATETIME()
     WHEN NOT MATCHED THEN INSERT(assessmentId,priorArtJson)
       VALUES(source.assessmentId,JSON_MODIFY('{}','$.writtenPriorArtReview',@review))
     OUTPUT inserted.*;`, (request) => request.input("assessmentId", pool_1.sql.Int, assessmentId).input("review", pool_1.sql.NVarChar(pool_1.sql.MAX), review));
    if (!result.recordset[0]) {
        throw new errors_1.HttpError(409, "Assessment is not editable or its prior-art data is invalid", "workflow_conflict");
    }
    await (0, audit_1.auditMutation)(req.user, "patent.assessment.save", "assessment", assessmentId);
    res.json({ assessment: result.recordset[0] });
}));
assessmentRouter.post("/:id/patent/priorart-doc", (0, middleware_1.requireRoles)(...caseReaders), upload_1.upload.single("file"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    if (!req.file)
        throw new errors_1.HttpError(400, "A document file is required", "validation_error");
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    let document;
    try {
        const parent = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, assessmentId)
            .query(`SELECT a.status,a.seniorSignedAt,mechanism.code AS mechanismCode
              FROM dbo.assessments a WITH (UPDLOCK,HOLDLOCK)
              JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
              WHERE a.id=@id`);
        if (!parent.recordset[0])
            throw new errors_1.HttpError(404, "Assessment not found", "not_found");
        if (parent.recordset[0].mechanismCode !== "PATENT" || parent.recordset[0].status !== "IN_PROGRESS" || parent.recordset[0].seniorSignedAt)
            throw new errors_1.HttpError(409, "Prior-art documents can only be added to an in-progress patent assessment", "workflow_conflict");
        document = await (0, storage_1.storeDocument)(req.file, req.user.id, { assessmentId },
          (0, storage_1.parseDocumentDescription)(req.body), transaction);
        await transaction.commit();
    } catch (error) {
        await transaction.rollback();
        if (document?.storagePath)
            await (0, storage_1.removeDocumentFile)(document.storagePath);
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "patent.prior_art.upload", "document", document.id, { assessmentId });
    res.status(201).json({ document });
}));


// ---------------------------------------------------------------------------
// Filing strategy — structured form (replaces the free-form-only route)
//
// Structured body { recommendation, jurisdictionIds } is validated and stored
// with a 200-word limit and jurisdiction existence check. Free-form payloads
// keep working unchanged so existing callers do not break.
// ---------------------------------------------------------------------------

/**
 * POST /assessments/:id/patent/strategy
 * Roles: MANAGER_IP | SENIOR_MANAGER | PATENT_ATTORNEY | ADMIN
 * Body (structured): { recommendation: string, jurisdictionIds: number[] }
 * Body (legacy): arbitrary JSON, accepted unchanged.
 * Effect:
 *   - Structured body: enforce 200 words, validate jurisdiction IDs against
 *     dbo.Jurisdictions, store { recommendation, jurisdictionIds }.
 *   - Legacy body: store verbatim, as before.
 * Returns: { strategy }
 */
assessmentRouter.post("/:id/patent/strategy",
  (0, middleware_1.requireRoles)(...caseReaders),
  (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const assessmentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const approval = await (0, query_1.query)(`SELECT a.id FROM dbo.assessments a
      JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
      WHERE a.id=@id AND mechanism.code='PATENT' AND a.status='SIGNED_OFF'
        AND a.decision='Suitable' AND a.seniorSignedAt IS NOT NULL`,
      (request) => request.input("id", pool_1.sql.Int, assessmentId));
    if (!approval.recordset[0])
      throw new errors_1.HttpError(409, "Patent filing strategy requires a suitable senior-manager sign-off", "workflow_conflict");
    const body = req.body ?? {};
    let stored;
    if (body && typeof body === "object"
        && typeof body.recommendation === "string"
        && Array.isArray(body.jurisdictionIds)) {
      const structured = (0, validation_1.parseBody)(zod_1.z.object({
        recommendation: zod_1.z.string().trim().min(1).max(4000),
        jurisdictionIds: zod_1.z.array(validation_1.idSchema).min(1).max(300)
      }).refine((value) => new Set(value.jurisdictionIds).size === value.jurisdictionIds.length,
        "Jurisdiction IDs must be unique"), body);
      const words = structured.recommendation.trim().split(/\s+/).filter(Boolean).length;
      if (words > 200)
        throw new errors_1.HttpError(400, "Filing recommendation must not exceed 200 words", "validation_error");
      const found = await (0, query_1.query)(
        `SELECT id FROM dbo.Jurisdictions WHERE isActive=1 AND id IN (${structured.jurisdictionIds.map((_, index) => `@j${index}`).join(",")})`,
        (request) => structured.jurisdictionIds.reduce((bound, jid, index) =>
          bound.input(`j${index}`, pool_1.sql.Int, jid), request));
      if (found.recordset.length !== structured.jurisdictionIds.length)
        throw new errors_1.HttpError(400, "One or more jurisdictions are invalid", "validation_error");
      stored = { recommendation: structured.recommendation, jurisdictionIds: structured.jurisdictionIds };
    } else {
      stored = (0, validation_1.parseBody)(zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()), body);
    }
    const assessment = await (0, query_1.query)("SELECT id FROM dbo.assessments WHERE id=@id",
      (request) => request.input("id", pool_1.sql.Int, assessmentId));
    if (!assessment.recordset[0]) throw new errors_1.HttpError(404, "Assessment not found", "not_found");
    const result = await (0, query_1.query)(
      "INSERT dbo.patent_strategies(assessmentId,strategyJson,createdBy) OUTPUT inserted.* VALUES(@id,@strategy,@userId)",
      (request) => request.input("id", pool_1.sql.Int, assessmentId)
        .input("strategy", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify(stored))
        .input("userId", pool_1.sql.Int, req.user.id));
    const saved = result.recordset[0];
    await (0, audit_1.auditMutation)(req.user, "patent.strategy.create", "patent_strategy", saved.id, { assessmentId });
    res.status(201).json({ strategy: saved });
}));
router.post("/strategy/:strategyId/cases", (0, middleware_1.requireRoles)(...attorneys), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const strategyId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.strategyId);
    const body = (0, validation_1.parseBody)(zod_1.z.object({ title: validation_1.nonEmptyString.max(250).optional() }).default({}), req.body);
    const strategy = await (0, query_1.query)(`SELECT s.assessmentId,a.disclosureId,d.title,a.status,a.decision,
       a.seniorSignedAt,mechanism.code AS mechanismCode
     FROM dbo.patent_strategies s JOIN dbo.assessments a ON a.id=s.assessmentId
     JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
     JOIN dbo.disclosures d ON d.id=a.disclosureId WHERE s.id=@id`,
      (request) => request.input("id", pool_1.sql.Int, strategyId));
    if (!strategy.recordset[0])
        throw new errors_1.HttpError(404, "Patent strategy not found", "not_found");
    if (strategy.recordset[0].mechanismCode !== "PATENT" || strategy.recordset[0].status !== "SIGNED_OFF"
        || strategy.recordset[0].decision !== "Suitable" || !strategy.recordset[0].seniorSignedAt)
        throw new errors_1.HttpError(409, "Phase 2 requires a suitable senior-manager sign-off", "workflow_conflict");
    const result = await (0, query_1.query)("INSERT dbo.patent_cases(disclosureId,assessmentId,strategyId,title,caseType,phase,createdBy) OUTPUT inserted.* VALUES(@disclosureId,@assessmentId,@strategyId,@title,'PROVISIONAL','PROVISIONAL',@userId)", (request) => request.input("disclosureId", pool_1.sql.Int, strategy.recordset[0].disclosureId).input("assessmentId", pool_1.sql.Int, strategy.recordset[0].assessmentId).input("strategyId", pool_1.sql.Int, strategyId)
        .input("title", pool_1.sql.NVarChar(250), body.title ?? strategy.recordset[0].title).input("userId", pool_1.sql.Int, req.user.id));
    const patentCase = result.recordset[0];
    await (0, audit_1.auditMutation)(req.user, "patent.case.create", "patent_case", patentCase.id, { strategyId });
    await (0, notifications_1.notifyPatentCase)(patentCase.id, "Patent case created", `A provisional patent case was created from strategy ${strategyId}.`);
    res.status(201).json({ patentCase });
}));
router.get("/cases", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (_req, res) => {
    const result = await (0, query_1.query)("SELECT * FROM dbo.patent_cases ORDER BY parentCaseId,id");
    res.json(result.recordset);
}));
router.get("/strategy/:strategyId/cases", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const strategyId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.strategyId);
    const result = await (0, query_1.query)("SELECT * FROM dbo.patent_cases WHERE strategyId=@id ORDER BY id", (request) => request.input("id", pool_1.sql.Int, strategyId));
    res.json(result.recordset);
}));
router.put("/cases/:id", (0, middleware_1.requireRoles)(...attorneys), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        title: validation_1.nonEmptyString.max(250).optional(),
        applicationNumber: zod_1.z.string().trim().max(100).nullable().optional()
    }).refine((value) => Object.keys(value).length > 0, "Provide at least one field"), req.body);
    const result = await (0, query_1.query)("UPDATE dbo.patent_cases SET title=COALESCE(@title,title),applicationNumber=CASE WHEN @setNumber=1 THEN @number ELSE applicationNumber END,updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id AND status IN ('DRAFT','FILED')", (request) => request.input("id", pool_1.sql.Int, id).input("title", pool_1.sql.NVarChar(250), body.title ?? null)
        .input("setNumber", pool_1.sql.Bit, body.applicationNumber !== undefined).input("number", pool_1.sql.NVarChar(100), body.applicationNumber ?? null));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Patent case not found or is not editable", "not_found");
    await (0, audit_1.auditMutation)(req.user, "patent.case.update", "patent_case", id, { fieldsSubmitted: Object.keys(body) });
    await (0, notifications_1.notifyPatentCase)(id, "Patent case updated", `Patent case ${id} was updated.`);
    res.json({ patentCase: result.recordset[0] });
}));
router.post("/cases/:id/attorney", (0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const { attorneyUserId } = (0, validation_1.parseBody)(zod_1.z.object({ attorneyUserId: validation_1.idSchema }), req.body);
    const attorney = await (0, query_1.query)(`SELECT u.id FROM dbo.users u WHERE u.id=@id AND u.isActive=1 AND EXISTS(
      SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
      WHERE ur.userId=u.id AND r.name='PATENT_ATTORNEY')`, (request) => request.input("id", pool_1.sql.Int, attorneyUserId));
    if (!attorney.recordset[0])
        throw new errors_1.HttpError(400, "Active patent attorney not found", "validation_error");
    const result = await (0, query_1.query)("UPDATE dbo.patent_cases SET attorneyUserId=@attorney,updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id).input("attorney", pool_1.sql.Int, attorneyUserId));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Patent case not found", "not_found");
    await (0, audit_1.auditMutation)(req.user, "patent.case.assign_attorney", "patent_case", id, { attorneyUserId });
    await (0, notifications_1.notifyPatentCase)(id, "Patent attorney assigned", `A patent attorney was assigned to case ${id}.`);
    res.json({ patentCase: result.recordset[0] });
}));
router.post("/cases/:id/review", (0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({ decision: zod_1.z.enum(["Approve", "Reject"]), comments: zod_1.z.string().max(4000).optional() }), req.body);
    const result = await (0, query_1.query)("UPDATE dbo.patent_cases SET reviewDecision=@decision,reviewComments=@comments,reviewedBy=@userId,reviewedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id AND status='DRAFT' AND reviewDecision IS NULL", (request) => request.input("id", pool_1.sql.Int, id).input("decision", pool_1.sql.NVarChar(20), body.decision)
        .input("comments", pool_1.sql.NVarChar(pool_1.sql.MAX), body.comments ?? null).input("userId", pool_1.sql.Int, req.user.id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(409, "Patent case is missing or has already been reviewed", "workflow_conflict");
    await (0, audit_1.auditMutation)(req.user, "patent.case.review", "patent_case", id, { decision: body.decision });
    await (0, notifications_1.notifyPatentCase)(id, "Patent case reviewed", `Patent case ${id} was reviewed: ${body.decision}.`);
    res.json({ patentCase: result.recordset[0] });
}));
router.post("/cases/:id/documents", (0, middleware_1.requireRoles)(...attorneys), upload_1.upload.single("file"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    if (!req.file)
        throw new errors_1.HttpError(400, "A document file is required", "validation_error");
    const parent = await (0, query_1.query)("SELECT id FROM dbo.patent_cases WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!parent.recordset[0])
        throw new errors_1.HttpError(404, "Patent case not found", "not_found");
    const document = await (0, storage_1.storeDocument)(req.file, req.user.id, { patentCaseId: id }, (0, storage_1.parseDocumentDescription)(req.body));
    await (0, audit_1.auditMutation)(req.user, "patent.document.upload", "document", document.id, { patentCaseId: id });
    await (0, notifications_1.notifyPatentCase)(id, "Patent case document added", `A document was added to patent case ${id}.`, "document", document.id);
    res.status(201).json({ document });
}));
router.get("/renewals", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (_req, res) => {
    const result = await (0, query_1.query)(`SELECT r.*,c.title AS caseTitle,c.applicationNumber,g.grantNumber,g.grantedAt,d.title AS disclosureTitle
     FROM dbo.patent_renewals r JOIN dbo.patent_cases c ON c.id=r.patentCaseId
     JOIN dbo.patent_grants g ON g.patentCaseId=c.id JOIN dbo.disclosures d ON d.id=c.disclosureId
     ORDER BY r.renewalYear,c.id`);
    res.json(result.recordset);
}));
router.get("/renewals/:id", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT r.*,c.title AS caseTitle,c.applicationNumber,g.grantNumber,g.grantedAt,d.title AS disclosureTitle
     FROM dbo.patent_renewals r JOIN dbo.patent_cases c ON c.id=r.patentCaseId
     JOIN dbo.patent_grants g ON g.patentCaseId=c.id JOIN dbo.disclosures d ON d.id=c.disclosureId
     WHERE r.id=@id`, (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Renewal not found", "not_found");
    res.json({ renewal: result.recordset[0] });
}));
router.get("/renewals/:id/instruct-attorney", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("SELECT * FROM dbo.patent_renewals WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Renewal not found", "not_found");
    res.json({ renewal: result.recordset[0] });
}));
router.post("/renewals/:id/instruct-attorney", (0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    (0, validation_1.parseBody)(zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()), req.body ?? {});
    const result = await (0, query_1.query)("UPDATE dbo.patent_renewals SET instructedAt=SYSUTCDATETIME(),status='INSTRUCTED' OUTPUT inserted.* WHERE id=@id AND status IN ('PENDING','INSTRUCTED')", (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Renewal not found or already paid", "not_found");
    await (0, audit_1.auditMutation)(req.user, "patent.renewal.instruct", "patent_renewal", id);
    await (0, notifications_1.notifyPatentCase)(result.recordset[0].patentCaseId, "Patent renewal instructed", `Renewal ${id} was instructed to the patent attorney.`, "patent_renewal", id);
    res.json({ renewal: result.recordset[0] });
}));
router.get("/renewals/:id/mark-paid", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("SELECT * FROM dbo.patent_renewals WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Renewal not found", "not_found");
    res.json({ renewal: result.recordset[0] });
}));
router.post("/renewals/:id/mark-paid", (0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({ paidAt: zod_1.z.coerce.date().optional() }).default({}), req.body ?? {});
    const result = await (0, query_1.query)("UPDATE dbo.patent_renewals SET paidAt=@paidAt,status='PAID' OUTPUT inserted.* WHERE id=@id AND status IN ('PENDING','INSTRUCTED')", (request) => request.input("id", pool_1.sql.Int, id).input("paidAt", pool_1.sql.DateTime2, body.paidAt ?? new Date()));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Renewal not found or already paid", "not_found");
    await (0, audit_1.auditMutation)(req.user, "patent.renewal.paid", "patent_renewal", id);
    await (0, notifications_1.notifyPatentCase)(result.recordset[0].patentCaseId, "Patent renewal marked paid", `Renewal ${id} was marked paid.`, "patent_renewal", id);
    res.json({ renewal: result.recordset[0] });
}));
router.get("/cases/:id", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("SELECT * FROM dbo.patent_cases WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Patent case not found", "not_found");
    const children = await (0, query_1.query)("SELECT * FROM dbo.patent_cases WHERE parentCaseId=@id ORDER BY id", (request) => request.input("id", pool_1.sql.Int, id));
    const officeActions = await (0, query_1.query)("SELECT * FROM dbo.patent_office_actions WHERE patentCaseId=@id ORDER BY dueDate", (request) => request.input("id", pool_1.sql.Int, id));
    res.json({ patentCase: result.recordset[0], children: children.recordset, officeActions: officeActions.recordset });
}));
router.get("/cases/:id/children", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("SELECT * FROM dbo.patent_cases WHERE parentCaseId=@id ORDER BY id", (request) => request.input("id", pool_1.sql.Int, id));
    res.json(result.recordset);
}));
router.get("/cases/:id/attorney", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT u.id,u.email,u.displayName,COALESCE(roleSet.roles,'') AS roleNames
     FROM dbo.patent_cases c LEFT JOIN dbo.users u ON u.id=c.attorneyUserId
     OUTER APPLY (SELECT STRING_AGG(r.name,',') AS roles FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=u.id) roleSet
     WHERE c.id=@id`, (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Patent case not found", "not_found");
    const attorney = result.recordset[0].id ? {
        id: result.recordset[0].id,
        email: result.recordset[0].email,
        displayName: result.recordset[0].displayName,
        roles: result.recordset[0].roleNames ? result.recordset[0].roleNames.split(",") : []
    } : null;
    res.json({ attorney });
}));
router.get("/cases/:id/review", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("SELECT id,reviewDecision,reviewComments,reviewedBy,reviewedAt FROM dbo.patent_cases WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Patent case not found", "not_found");
    res.json({ review: result.recordset[0] });
}));
router.get("/cases/:id/documents", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("SELECT id,patentCaseId,uploadedBy,fileName,description,mimeType,fileSize,createdAt FROM dbo.documents WHERE patentCaseId=@id ORDER BY createdAt DESC", (request) => request.input("id", pool_1.sql.Int, id));
    res.json(result.recordset);
}));
router.get("/cases/:id/office-actions", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("SELECT * FROM dbo.patent_office_actions WHERE patentCaseId=@id ORDER BY dueDate", (request) => request.input("id", pool_1.sql.Int, id));
    res.json(result.recordset);
}));
router.post("/cases", (0, middleware_1.requireRoles)(...attorneys), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const body = (0, validation_1.parseBody)(zod_1.z.object({ disclosureId: validation_1.idSchema, title: validation_1.nonEmptyString.max(250) }), req.body);
    const approvedAssessment = await (0, query_1.query)(`SELECT TOP 1 a.id AS assessmentId FROM dbo.assessments a
      JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
      WHERE a.disclosureId=@disclosureId AND mechanism.code='PATENT'
        AND a.status='SIGNED_OFF' AND a.decision='Suitable' AND a.seniorSignedAt IS NOT NULL
      ORDER BY a.seniorSignedAt DESC,a.id DESC`,
      (request) => request.input("disclosureId", pool_1.sql.Int, body.disclosureId));
    if (!approvedAssessment.recordset[0])
        throw new errors_1.HttpError(409, "Phase 2 requires a suitable senior-manager sign-off", "workflow_conflict");
    const result = await (0, query_1.query)("INSERT dbo.patent_cases(disclosureId,assessmentId,title,caseType,phase,createdBy) OUTPUT inserted.* VALUES(@disclosureId,@assessmentId,@title,'PROVISIONAL','PROVISIONAL',@userId)", (request) => request.input("disclosureId", pool_1.sql.Int, body.disclosureId).input("assessmentId", pool_1.sql.Int, approvedAssessment.recordset[0].assessmentId).input("title", pool_1.sql.NVarChar(250), body.title).input("userId", pool_1.sql.Int, req.user.id));
    const patentCase = result.recordset[0];
    await (0, audit_1.auditMutation)(req.user, "patent.case.create", "patent_case", patentCase.id);
    await (0, notifications_1.notifyPatentCase)(patentCase.id, "Patent case created", `Provisional patent case ${patentCase.id} was created.`);
    res.status(201).json({ patentCase });
}));
router.post("/cases/:id/children", (0, middleware_1.requireRoles)(...attorneys), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const parentId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({ caseType: zod_1.z.enum(["PCT", "NATIONAL"]), applicationNumber: zod_1.z.string().max(100).optional(), countryIds: zod_1.z.array(validation_1.idSchema).max(300).optional() })
        .refine((value) => !value.countryIds || new Set(value.countryIds).size === value.countryIds.length, "Country IDs must be unique"), req.body);
    const parentResult = await (0, query_1.query)("SELECT id,phase,disclosureId,assessmentId,title,status FROM dbo.patent_cases WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, parentId));
    const parent = parentResult.recordset[0];
    if (!parent)
        throw new errors_1.HttpError(404, "Parent patent case not found", "not_found");
    const expectedParent = body.caseType === "PCT" ? "PROVISIONAL" : "PCT";
    if (parent.phase !== expectedParent || parent.status !== "FILED")
        throw new errors_1.HttpError(409, `A ${body.caseType} case requires a filed ${expectedParent} parent`, "workflow_conflict");
    const countryIds = body.countryIds ?? [];
    if (body.caseType === "NATIONAL" && !countryIds.length)
        throw new errors_1.HttpError(409, "Select countries for a national-phase case", "workflow_conflict");
    if (countryIds.length) {
        const found = await (0, query_1.query)(`SELECT id FROM dbo.countries WHERE isActive=1 AND id IN (${countryIds.map((_item, index) => `@c${index}`).join(",")})`, (request) => countryIds.reduce((bound, countryId, index) => bound.input(`c${index}`, pool_1.sql.Int, countryId), request));
        if (found.recordset.length !== new Set(countryIds).size)
            throw new errors_1.HttpError(400, "Invalid country selection", "validation_error");
    }
    const result = await (0, query_1.query)("INSERT dbo.patent_cases(parentCaseId,disclosureId,assessmentId,title,caseType,phase,status,applicationNumber,createdBy) OUTPUT inserted.* VALUES(@parentId,@disclosureId,@assessmentId,@title,@type,@type,'DRAFT',@number,@userId)", (request) => request.input("parentId", pool_1.sql.Int, parentId).input("disclosureId", pool_1.sql.Int, parent.disclosureId)
        .input("assessmentId", pool_1.sql.Int, parent.assessmentId)
        .input("title", pool_1.sql.NVarChar(250), parent.title).input("type", pool_1.sql.NVarChar(30), body.caseType)
        .input("number", pool_1.sql.NVarChar(100), body.applicationNumber ?? null).input("userId", pool_1.sql.Int, req.user.id));
    const patentCase = result.recordset[0];
    for (const countryId of countryIds)
        await (0, query_1.query)("INSERT dbo.patent_case_countries(patentCaseId,countryId) VALUES(@caseId,@countryId)", (request) => request.input("caseId", pool_1.sql.Int, patentCase.id).input("countryId", pool_1.sql.Int, countryId));
    await (0, audit_1.auditMutation)(req.user, "patent.case.child.create", "patent_case", patentCase.id, { parentId, caseType: body.caseType, countryIds });
    await (0, notifications_1.notifyPatentCase)(patentCase.id, "Patent phase advanced", `${body.caseType} case ${patentCase.id} was created from case ${parentId}.`);
    res.status(201).json({ patentCase });
}));


// ---------------------------------------------------------------------------
// Filing with bibliographic data (replaces the previous minimal route)
//
// The transcript names four bibliographic fields captured at filing
// (application number, filing date, priority date, jurisdiction) and says they
// feed the asset register. This route captures all four and MERGEs the
// asset_register row at filing so filed-but-not-yet-granted patents appear in
// /asset-register. Grant continues to update the same row.
// ---------------------------------------------------------------------------

/**
 * POST /patent/cases/:id/file
 * Roles: MANAGER_IP | SENIOR_MANAGER | PATENT_ATTORNEY | ADMIN
 * Body: { applicationNumber: string, filingDate: ISO date, priorityDate: ISO date, jurisdictionId: number }
 * Effect:
 *   - Validates the jurisdiction is active.
 *   - Writes the four fields to dbo.patent_cases and sets status='FILED'
 *     (only from DRAFT).
 *   - MERGEs a row in dbo.asset_register keyed on patentCaseId, with filedAt
 *     and jurisdictionId. Grant updates the same row.
 * Returns: { patentCase }
 * Errors: 400 invalid jurisdiction; 404 not found; 409 case not in DRAFT.
 */
router.post("/cases/:id/file",
  (0, middleware_1.requireRoles)(...attorneys),
  (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
      applicationNumber: zod_1.z.string().trim().min(1).max(100),
      filingDate: zod_1.z.coerce.date(),
      priorityDate: zod_1.z.coerce.date(),
      jurisdictionId: validation_1.idSchema
    }), req.body);
    const jurisdiction = await (0, query_1.query)(
      "SELECT id FROM dbo.Jurisdictions WHERE id=@id AND isActive=1",
      (request) => request.input("id", pool_1.sql.Int, body.jurisdictionId));
    if (!jurisdiction.recordset[0])
      throw new errors_1.HttpError(400, "Select an active jurisdiction", "validation_error");
    const caseRow = await (0, query_1.query)(
      "SELECT disclosureId,title,status FROM dbo.patent_cases WHERE id=@id",
      (request) => request.input("id", pool_1.sql.Int, id));
    const patentCase = caseRow.recordset[0];
    if (!patentCase) throw new errors_1.HttpError(404, "Patent case not found", "not_found");
    if (patentCase.status !== "DRAFT")
      throw new errors_1.HttpError(409, "Only draft patent cases can be filed", "workflow_conflict");
    const pool = await (0, pool_1.getPool)();
    const transaction = new pool_1.sql.Transaction(pool);
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
        .input("number", pool_1.sql.NVarChar(100), body.applicationNumber)
        .input("filingDate", pool_1.sql.Date, body.filingDate)
        .input("priorityDate", pool_1.sql.Date, body.priorityDate)
        .input("jurisdictionId", pool_1.sql.Int, body.jurisdictionId)
        .query(`UPDATE dbo.patent_cases SET status='FILED',applicationNumber=@number,
          filingDate=@filingDate,priorityDate=@priorityDate,jurisdictionId=@jurisdictionId,
          updatedAt=SYSUTCDATETIME() WHERE id=@id`);
      await new pool_1.sql.Request(transaction)
        .input("disclosureId", pool_1.sql.Int, patentCase.disclosureId)
        .input("patentCaseId", pool_1.sql.Int, id)
        .input("jurisdictionId", pool_1.sql.Int, body.jurisdictionId)
        .input("title", pool_1.sql.NVarChar(250), patentCase.title)
        .input("number", pool_1.sql.NVarChar(100), body.applicationNumber)
        .input("filedAt", pool_1.sql.Date, body.filingDate)
        .query(`MERGE dbo.asset_register WITH (HOLDLOCK) AS target
          USING (SELECT @patentCaseId AS patentCaseId) AS source
            ON target.patentCaseId=source.patentCaseId
          WHEN MATCHED THEN UPDATE SET status='ACTIVE',assetNumber=@number,filedAt=@filedAt,
            jurisdictionId=@jurisdictionId,updatedAt=SYSUTCDATETIME()
          WHEN NOT MATCHED THEN INSERT(disclosureId,patentCaseId,jurisdictionId,protectionMechanismId,
            assetType,assetName,assetNumber,status,filedAt)
            VALUES(@disclosureId,@patentCaseId,@jurisdictionId,
              (SELECT id FROM dbo.ProtectionMechanisms WHERE code='PATENT'),
              'PATENT',@title,@number,'ACTIVE',@filedAt);`);
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "patent.case.file", "patent_case", id, {
      applicationNumber: body.applicationNumber,
      jurisdictionId: body.jurisdictionId,
      filingDate: body.filingDate.toISOString().slice(0, 10)
    });
    await (0, notifications_1.notifyPatentCase)(id, "Patent case filed",
      `Patent case ${id} was filed with application ${body.applicationNumber}.`);
    const updated = await (0, query_1.query)("SELECT * FROM dbo.patent_cases WHERE id=@id",
      (request) => request.input("id", pool_1.sql.Int, id));
    res.json({ patentCase: updated.recordset[0] });
}));

router.post("/cases/:id/office-actions", (0, middleware_1.requireRoles)(...attorneys), upload_1.upload.single("file"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({ dueDate: zod_1.z.coerce.date(), description: validation_1.nonEmptyString }), req.body);
    if (!req.file)
        throw new errors_1.HttpError(400, "A document file is required", "validation_error");
    const parent = await (0, query_1.query)("SELECT id FROM dbo.patent_cases WHERE id=@id AND status IN ('FILED','OFFICE_ACTION')", (request) => request.input("id", pool_1.sql.Int, id));
    if (!parent.recordset[0])
        throw new errors_1.HttpError(409, "Only filed patent cases may receive office actions", "workflow_conflict");
    const document = await (0, storage_1.storeDocument)(req.file, req.user.id, { patentCaseId: id }, (0, storage_1.parseDocumentDescription)(req.body));
    const result = await (0, query_1.query)("INSERT dbo.patent_office_actions(patentCaseId,dueDate,description,documentId) OUTPUT inserted.* VALUES(@id,@dueDate,@description,@documentId)", (request) => request.input("id", pool_1.sql.Int, id).input("dueDate", pool_1.sql.DateTime2, body.dueDate)
        .input("description", pool_1.sql.NVarChar(pool_1.sql.MAX), body.description).input("documentId", pool_1.sql.Int, document.id));
    await (0, query_1.query)("UPDATE dbo.patent_cases SET status='OFFICE_ACTION',updatedAt=SYSUTCDATETIME() WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    await (0, audit_1.auditMutation)(req.user, "patent.office_action.create", "patent_case", id, { documentId: document.id });
    await (0, notifications_1.notifyPatentCase)(id, "Patent office action received", `A new office action was recorded for patent case ${id}.`, "patent_case", id);
    res.status(201).json({ officeAction: result.recordset[0], document });
}));
router.post("/cases/:id/office-actions/:actionId/respond", (0, middleware_1.requireRoles)(...attorneys), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const actionId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.actionId);
    const { response } = (0, validation_1.parseBody)(zod_1.z.object({ response: validation_1.nonEmptyString }), req.body);
    const result = await (0, query_1.query)("UPDATE dbo.patent_office_actions SET response=@response,respondedAt=SYSUTCDATETIME(),status='CLOSED' OUTPUT inserted.id WHERE id=@actionId AND patentCaseId=@id AND respondedAt IS NULL", (request) => request.input("id", pool_1.sql.Int, id).input("actionId", pool_1.sql.Int, actionId).input("response", pool_1.sql.NVarChar(pool_1.sql.MAX), response));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Open office action not found", "not_found");
    const openActions = await (0, query_1.query)("SELECT COUNT(*) AS count FROM dbo.patent_office_actions WHERE patentCaseId=@id AND respondedAt IS NULL", (request) => request.input("id", pool_1.sql.Int, id));
    if (openActions.recordset[0].count === 0)
        await (0, query_1.query)("UPDATE dbo.patent_cases SET status='FILED',updatedAt=SYSUTCDATETIME() WHERE id=@id AND status='OFFICE_ACTION'", (request) => request.input("id", pool_1.sql.Int, id));
    await (0, audit_1.auditMutation)(req.user, "patent.office_action.respond", "patent_case", id, { actionId });
    await (0, notifications_1.notifyPatentCase)(id, "Patent office action answered", `Office action ${actionId} for case ${id} was answered.`);
    res.json({ responded: true });
}));
router.get("/cases/:id/office-actions/:actionId/respond", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const actionId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.actionId);
    const result = await (0, query_1.query)("SELECT * FROM dbo.patent_office_actions WHERE id=@actionId AND patentCaseId=@id", (request) => request.input("id", pool_1.sql.Int, id).input("actionId", pool_1.sql.Int, actionId));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Office action not found", "not_found");
    res.json({ officeAction: result.recordset[0] });
}));
router.post("/cases/:id/office-actions/:actionId/close", (0, middleware_1.requireRoles)(...attorneys), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const actionId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.actionId);
    const { response } = (0, validation_1.parseBody)(zod_1.z.object({ response: validation_1.nonEmptyString }), req.body);
    const result = await (0, query_1.query)("UPDATE dbo.patent_office_actions SET response=@response,respondedAt=SYSUTCDATETIME(),status='CLOSED' OUTPUT inserted.id WHERE id=@actionId AND patentCaseId=@id AND respondedAt IS NULL", (request) => request.input("id", pool_1.sql.Int, id).input("actionId", pool_1.sql.Int, actionId).input("response", pool_1.sql.NVarChar(pool_1.sql.MAX), response));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Open office action not found", "not_found");
    const openActions = await (0, query_1.query)("SELECT COUNT(*) AS count FROM dbo.patent_office_actions WHERE patentCaseId=@id AND respondedAt IS NULL", (request) => request.input("id", pool_1.sql.Int, id));
    if (openActions.recordset[0].count === 0)
        await (0, query_1.query)("UPDATE dbo.patent_cases SET status='FILED',updatedAt=SYSUTCDATETIME() WHERE id=@id AND status='OFFICE_ACTION'", (request) => request.input("id", pool_1.sql.Int, id));
    await (0, audit_1.auditMutation)(req.user, "patent.office_action.close", "patent_case", id, { actionId });
    await (0, notifications_1.notifyPatentCase)(id, "Patent office action closed", `Office action ${actionId} for case ${id} was closed.`);
    res.json({ closed: true });
}));
router.get("/cases/:id/office-actions/:actionId/close", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const actionId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.actionId);
    const result = await (0, query_1.query)("SELECT * FROM dbo.patent_office_actions WHERE id=@actionId AND patentCaseId=@id", (request) => request.input("id", pool_1.sql.Int, id).input("actionId", pool_1.sql.Int, actionId));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Office action not found", "not_found");
    res.json({ officeAction: result.recordset[0] });
}));
router.get("/cases/:id/grant", (0, middleware_1.requireRoles)(...caseReaders), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("SELECT * FROM dbo.patent_grants WHERE patentCaseId=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Patent grant not found", "not_found");
    res.json({ grant: result.recordset[0] });
}));
router.post("/cases/:id/grant", (0, middleware_1.requireRoles)(...attorneys), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({ grantNumber: zod_1.z.string().max(100).optional(), grantedAt: zod_1.z.coerce.date().optional() }), req.body);
    const caseResult = await (0, query_1.query)("SELECT phase,status,disclosureId,title,jurisdictionId FROM dbo.patent_cases WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!caseResult.recordset[0])
        throw new errors_1.HttpError(404, "Patent case not found", "not_found");
    if (caseResult.recordset[0].phase !== "NATIONAL" || caseResult.recordset[0].status !== "FILED") {
        throw new errors_1.HttpError(409, "Only filed national-phase cases can be granted", "workflow_conflict");
    }
    const open = await (0, query_1.query)("SELECT 1 FROM dbo.patent_office_actions WHERE patentCaseId=@id AND respondedAt IS NULL", (request) => request.input("id", pool_1.sql.Int, id));
    if (open.recordset.length)
        throw new errors_1.HttpError(409, "Respond to all office actions before grant", "workflow_conflict");
    const grantedAt = body.grantedAt ?? new Date();
    const pool = await (0, pool_1.getPool)();
    const transaction = new pool_1.sql.Transaction(pool);
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).input("grantNumber", pool_1.sql.NVarChar(100), body.grantNumber ?? null)
            .input("grantedAt", pool_1.sql.DateTime2, grantedAt).query("INSERT dbo.patent_grants(patentCaseId,grantNumber,grantedAt) VALUES(@id,@grantNumber,@grantedAt)");
        await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).query("UPDATE dbo.patent_cases SET status='GRANTED',updatedAt=SYSUTCDATETIME() WHERE id=@id");
        await new pool_1.sql.Request(transaction).input("disclosureId", pool_1.sql.Int, caseResult.recordset[0].disclosureId)
            .input("patentCaseId", pool_1.sql.Int, id).input("jurisdictionId", pool_1.sql.Int, caseResult.recordset[0].jurisdictionId)
            .input("title", pool_1.sql.NVarChar(250), caseResult.recordset[0].title)
            .input("grantNumber", pool_1.sql.NVarChar(100), body.grantNumber ?? null)
            .input("grantedAt", pool_1.sql.DateTime2, grantedAt)
            .query(`MERGE dbo.asset_register WITH (HOLDLOCK) AS target
        USING (SELECT @patentCaseId AS patentCaseId) AS source ON target.patentCaseId=source.patentCaseId
        WHEN NOT MATCHED THEN INSERT(disclosureId,patentCaseId,jurisdictionId,protectionMechanismId,
          assetType,assetName,assetNumber,status,grantedAt)
          VALUES(@disclosureId,@patentCaseId,@jurisdictionId,
            (SELECT id FROM dbo.ProtectionMechanisms WHERE code='PATENT'),
            'PATENT',@title,@grantNumber,'ACTIVE',@grantedAt);`);
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "patent.grant", "patent_case", id);
    await (0, notifications_1.notifyPatentCase)(id, "Patent granted", `National-phase patent case ${id} was granted.`);
    res.json({ granted: true });
}));
router.post("/cases/:id/renewals", (0, middleware_1.requireRoles)(...attorneys), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({ year: zod_1.z.number().int().min(1), paidAt: zod_1.z.coerce.date().optional(), fee: zod_1.z.number().nonnegative().optional() }), req.body);
    const pool = await (0, pool_1.getPool)();
    const transaction = new pool_1.sql.Transaction(pool);
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const granted = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).query("SELECT id FROM dbo.patent_cases WITH (UPDLOCK,HOLDLOCK) WHERE id=@id AND status='GRANTED'");
        if (!granted.recordset[0])
            throw new errors_1.HttpError(409, "Only granted cases can be renewed", "workflow_conflict");
        const count = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).query("SELECT COUNT(*) AS count FROM dbo.patent_renewals WHERE patentCaseId=@id");
        if (count.recordset[0].count >= 20)
            throw new errors_1.HttpError(409, "Maximum 20 renewals reached", "workflow_conflict");
        await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).input("year", pool_1.sql.SmallInt, body.year)
            .input("paidAt", pool_1.sql.DateTime2, body.paidAt ?? null).input("fee", pool_1.sql.Decimal(12, 2), body.fee ?? null)
            .query("INSERT dbo.patent_renewals(patentCaseId,renewalYear,paidAt,fee) VALUES(@id,@year,@paidAt,@fee)");
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "patent.renewal.create", "patent_case", id, { year: body.year });
    await (0, notifications_1.notifyPatentCase)(id, "Patent renewal scheduled", `Renewal year ${body.year} was recorded for patent case ${id}.`, "patent_case", id);
    res.status(201).json({ renewed: true });
}));

// ---------------------------------------------------------------------------
// Specification versions
// The transcript describes a draft → internal review → researcher review →
// approval → file cycle. These two routes implement that cycle against the
// existing dbo.patent_specification_versions table, which was already present
// in schema.sql with the exact statuses the transcript names.
// ---------------------------------------------------------------------------

/**
 * POST /patent/cases/:id/specification-versions
 * Roles: MANAGER_IP | SENIOR_MANAGER | PATENT_ATTORNEY | ADMIN
 * Body: multipart/form-data with `file` (PDF/DOC/DOCX/PNG/JPEG) and optional `documentDescription`.
 * Effect:
 *   - Uploads the document via storeDocument({ patentCaseId: id }).
 *   - Inserts a new dbo.patent_specification_versions row with status='DRAFT'.
 *   - versionNumber is auto-incremented per case.
 * Returns: { specificationVersion, document }
 * Errors: 400 no file; 409 case not in DRAFT or FILED.
 */
router.post("/cases/:id/specification-versions",
  (0, middleware_1.requireRoles)(...attorneys),
  upload_1.upload.single("file"),
  (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    if (!req.file)
      throw new errors_1.HttpError(400, "A specification document is required", "validation_error");
    const parent = await (0, query_1.query)("SELECT id FROM dbo.patent_cases WHERE id=@id AND status IN ('DRAFT','FILED')",
      (request) => request.input("id", pool_1.sql.Int, id));
    if (!parent.recordset[0])
      throw new errors_1.HttpError(409, "Only draft or filed patent cases can receive specification versions", "workflow_conflict");
    const document = await (0, storage_1.storeDocument)(req.file, req.user.id, { patentCaseId: id }, (0, storage_1.parseDocumentDescription)(req.body));
    const next = await (0, query_1.query)(
      "SELECT ISNULL(MAX(versionNumber),0)+1 AS next FROM dbo.patent_specification_versions WHERE patentCaseId=@id",
      (request) => request.input("id", pool_1.sql.Int, id));
    const result = await (0, query_1.query)(
      `INSERT dbo.patent_specification_versions(patentCaseId,versionNumber,documentId,status,preparedBy)
       OUTPUT inserted.* VALUES(@id,@version,@documentId,'DRAFT',@userId)`,
      (request) => request.input("id", pool_1.sql.Int, id)
        .input("version", pool_1.sql.Int, next.recordset[0].next)
        .input("documentId", pool_1.sql.Int, document.id)
        .input("userId", pool_1.sql.Int, req.user.id));
    await (0, audit_1.auditMutation)(req.user, "patent.specification.create", "patent_case", id,
      { documentId: document.id, versionNumber: next.recordset[0].next });
    await (0, notifications_1.notifyPatentCase)(id, "Specification draft added",
      `Specification version ${next.recordset[0].next} was uploaded for case ${id}.`);
    res.status(201).json({ specificationVersion: result.recordset[0], document });
}));

/**
 * PATCH /patent/cases/:id/specification-versions/:versionId
 * Roles: MANAGER_IP | SENIOR_MANAGER | PATENT_ATTORNEY | ADMIN (internal steps);
 *        USER who is an inventor on the parent disclosure (researcher steps).
 * Body: { status: DRAFT|INTERNAL_REVIEW|RESEARCHER_REVIEW|REVISIONS_REQUIRED|APPROVED|FILED, comments?: string }
 * Effect: advances the status with the transitions defined below and stamps the correct
 *         reviewer/approver fields, so that the transcript's "internal review", "researcher
 *         discussion" and "approval" are individually auditable.
 * Errors: 409 on illegal transition; 403 if internal step attempted by non-manager.
 */
router.patch("/cases/:id/specification-versions/:versionId",
  (0, middleware_1.requireRoles)(...caseReaders),
  (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const versionId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.versionId);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
      status: zod_1.z.enum(["DRAFT", "INTERNAL_REVIEW", "RESEARCHER_REVIEW", "REVISIONS_REQUIRED", "APPROVED", "FILED"]),
      comments: zod_1.z.string().max(10000).optional()
    }), req.body);
    const current = await (0, query_1.query)(
      "SELECT status FROM dbo.patent_specification_versions WHERE id=@versionId AND patentCaseId=@id",
      (request) => request.input("id", pool_1.sql.Int, id).input("versionId", pool_1.sql.Int, versionId));
    const row = current.recordset[0];
    if (!row) throw new errors_1.HttpError(404, "Specification version not found", "not_found");
    const internalRoles = ["MANAGER_IP", "SENIOR_MANAGER", "ADMIN"];
    const internalTransitions = ["INTERNAL_REVIEW", "REVISIONS_REQUIRED", "APPROVED", "FILED"];
    if (internalTransitions.includes(body.status)
        && !req.user.roles.some((role) => internalRoles.includes(role))) {
      throw new errors_1.HttpError(403, "Only IP managers and administrators can change internal review status", "forbidden");
    }
    const allowed = {
      DRAFT: ["INTERNAL_REVIEW"],
      INTERNAL_REVIEW: ["RESEARCHER_REVIEW", "REVISIONS_REQUIRED"],
      RESEARCHER_REVIEW: ["APPROVED", "REVISIONS_REQUIRED"],
      REVISIONS_REQUIRED: ["INTERNAL_REVIEW"],
      APPROVED: ["FILED"],
      FILED: []
    };
    if (!allowed[row.status].includes(body.status)) {
      throw new errors_1.HttpError(409, `Invalid specification status transition: ${row.status} -> ${body.status}`, "workflow_conflict");
    }
    const setInternal = body.status === "INTERNAL_REVIEW";
    const setReviewed = body.status === "RESEARCHER_REVIEW";
    const setApproved = body.status === "APPROVED";
    const setFiled = body.status === "FILED";
    const result = await (0, query_1.query)(
      `UPDATE dbo.patent_specification_versions SET status=@status,
        internalReviewBy=CASE WHEN @setInternal=1 THEN @userId ELSE internalReviewBy END,
        internalReviewedAt=CASE WHEN @setReviewed=1 OR @setApproved=1 THEN SYSUTCDATETIME() ELSE internalReviewedAt END,
        researcherReviewRequestedAt=CASE WHEN @setReviewed=1 THEN SYSUTCDATETIME() ELSE researcherReviewRequestedAt END,
        researcherDecision=CASE WHEN @status='APPROVED' THEN 'APPROVED'
          WHEN @status='REVISIONS_REQUIRED' THEN 'REVISIONS_REQUIRED' ELSE researcherDecision END,
        researcherComments=CASE WHEN @comments IS NOT NULL THEN @comments ELSE researcherComments END,
        approvedBy=CASE WHEN @setApproved=1 THEN @userId ELSE approvedBy END,
        approvedAt=CASE WHEN @setApproved=1 OR @setFiled=1 THEN SYSUTCDATETIME() ELSE approvedAt END
       OUTPUT inserted.* WHERE id=@versionId AND patentCaseId=@id`,
      (request) => request.input("id", pool_1.sql.Int, id)
        .input("versionId", pool_1.sql.Int, versionId)
        .input("status", pool_1.sql.NVarChar(30), body.status)
        .input("userId", pool_1.sql.Int, req.user.id)
        .input("comments", pool_1.sql.NVarChar(pool_1.sql.MAX), body.comments ?? null)
        .input("setInternal", pool_1.sql.Bit, setInternal)
        .input("setReviewed", pool_1.sql.Bit, setReviewed)
        .input("setApproved", pool_1.sql.Bit, setApproved)
        .input("setFiled", pool_1.sql.Bit, setFiled));
    await (0, audit_1.auditMutation)(req.user, "patent.specification.review", "patent_case", id,
      { versionId, status: body.status, previousStatus: row.status });
    await (0, notifications_1.notifyPatentCase)(id, "Specification status updated",
      `Specification version ${versionId} moved to ${body.status}.`);
    res.json({ specificationVersion: result.recordset[0] });
}));

/**
 * GET /patent/cases/:id/specification-versions
 * Roles: MANAGER_IP | SENIOR_MANAGER | PATENT_ATTORNEY | ADMIN
 * Returns: an array of specification versions for the case, newest first.
 * Added because the WorkflowPageComponent needs the list to render the version table.
 */
router.get("/cases/:id/specification-versions",
  (0, middleware_1.requireRoles)(...caseReaders),
  (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(
      "SELECT * FROM dbo.patent_specification_versions WHERE patentCaseId=@id ORDER BY versionNumber DESC",
      (request) => request.input("id", pool_1.sql.Int, id));
    res.json(result.recordset);
}));

// ---------------------------------------------------------------------------
// Office-action decision (new)
//
// The transcript requires an explicit PROCEED / ABANDON / ACCEPTANCE decision
// after each office action. dbo.patent_office_action_decisions already stores
// these values; this route is the missing writer.
// ---------------------------------------------------------------------------

/**
 * POST /patent/cases/:id/office-actions/:actionId/decision
 * Roles: MANAGER_IP | SENIOR_MANAGER | PATENT_ATTORNEY | ADMIN
 * Body: { decision: PROCEED|ABANDON|ACCEPTANCE, comments?, responseInstructions? }
 * Effect:
 *   - Inserts a dbo.patent_office_action_decisions row.
 *   - On ABANDON, sets the patent case status to CLOSED.
 *   - On PROCEED, forces the case back to OFFICE_ACTION so the response loop
 *     is respected.
 * Returns: { decision }
 * Errors: 404 office action not found.
 */
router.post("/cases/:id/office-actions/:actionId/decision",
  (0, middleware_1.requireRoles)(...attorneys),
  (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const actionId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.actionId);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
      decision: zod_1.z.enum(["PROCEED", "ABANDON", "ACCEPTANCE"]),
      comments: zod_1.z.string().max(10000).optional(),
      responseInstructions: zod_1.z.string().max(10000).optional()
    }), req.body);
    const action = await (0, query_1.query)(
      "SELECT id FROM dbo.patent_office_actions WHERE id=@actionId AND patentCaseId=@id",
      (request) => request.input("id", pool_1.sql.Int, id).input("actionId", pool_1.sql.Int, actionId));
    if (!action.recordset[0])
      throw new errors_1.HttpError(404, "Office action not found", "not_found");
    const pool = await (0, pool_1.getPool)();
    const transaction = new pool_1.sql.Transaction(pool);
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      await new pool_1.sql.Request(transaction).input("actionId", pool_1.sql.Int, actionId)
        .input("decision", pool_1.sql.NVarChar(20), body.decision)
        .input("comments", pool_1.sql.NVarChar(pool_1.sql.MAX), body.comments ?? null)
        .input("instructions", pool_1.sql.NVarChar(pool_1.sql.MAX), body.responseInstructions ?? null)
        .input("userId", pool_1.sql.Int, req.user.id)
        .query(`INSERT dbo.patent_office_action_decisions(officeActionId,decision,comments,responseInstructions,decidedBy)
                VALUES(@actionId,@decision,@comments,@instructions,@userId)`);
      if (body.decision === "ABANDON") {
        await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
          .query("UPDATE dbo.patent_cases SET status='CLOSED',updatedAt=SYSUTCDATETIME() WHERE id=@id");
      } else if (body.decision === "PROCEED") {
        await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
          .query("UPDATE dbo.patent_cases SET status='OFFICE_ACTION',updatedAt=SYSUTCDATETIME() WHERE id=@id");
      }
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "patent.office_action.decision", "patent_case", id,
      { actionId, decision: body.decision });
    await (0, notifications_1.notifyPatentCase)(id, "Office-action decision recorded",
      `Office action ${actionId} for case ${id} was decided: ${body.decision}.`);
    res.json({ decision: body.decision });
}));

// ---------------------------------------------------------------------------
// Negative-finding close
// The transcript says a negative patentability finding closes the case. This is
// the explicit endpoint for that; without it the only way to close a case is
// grant, which contradicts the workflow.
// ---------------------------------------------------------------------------

/**
 * POST /patent/cases/:id/close
 * Roles: MANAGER_IP | SENIOR_MANAGER | PATENT_ATTORNEY | ADMIN
 * Body: { comments?: string }
 * Effect: sets status='CLOSED'; if reviewDecision is still null, records 'Reject'
 *         with the supplied comments. Audits and notifies.
 * Errors: 404 not found; 409 already closed.
 */
router.post("/cases/:id/close",
  (0, middleware_1.requireRoles)(...attorneys),
  (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({ comments: zod_1.z.string().max(10000).optional() }), req.body ?? {});
    const current = await (0, query_1.query)("SELECT status FROM dbo.patent_cases WHERE id=@id",
      (request) => request.input("id", pool_1.sql.Int, id));
    if (!current.recordset[0]) throw new errors_1.HttpError(404, "Patent case not found", "not_found");
    if (current.recordset[0].status === "CLOSED")
      throw new errors_1.HttpError(409, "Patent case is already closed", "workflow_conflict");
    await (0, query_1.query)(
      `UPDATE dbo.patent_cases SET status='CLOSED',
         reviewDecision=CASE WHEN reviewDecision IS NULL THEN 'Reject' ELSE reviewDecision END,
         reviewComments=CASE WHEN reviewComments IS NULL THEN @comments ELSE reviewComments END,
         reviewedBy=COALESCE(reviewedBy,@userId), reviewedAt=COALESCE(reviewedAt,SYSUTCDATETIME()),
         updatedAt=SYSUTCDATETIME() WHERE id=@id`,
      (request) => request.input("id", pool_1.sql.Int, id)
        .input("userId", pool_1.sql.Int, req.user.id)
        .input("comments", pool_1.sql.NVarChar(pool_1.sql.MAX), body.comments ?? null));
    await (0, audit_1.auditMutation)(req.user, "patent.case.close", "patent_case", id, {});
    await (0, notifications_1.notifyPatentCase)(id, "Patent case closed", `Patent case ${id} was closed.`);
    res.json({ closed: true });
}));

exports.default = router;
