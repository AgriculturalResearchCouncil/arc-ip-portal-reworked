"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const audit_1 = require("../audit");
const asyncHandler_1 = require("../asyncHandler");
const middleware_1 = require("../auth/middleware");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const errors_1 = require("../errors");
const validation_1 = require("../validation");
const notifications_1 = require("../notifications");
const createAssessment_1 = require("../workflow/createAssessment");
const recordAccess_1 = require("../recordAccess");
const router = (0, express_1.Router)();
const managerRoles = ["MANAGER_IP", "SENIOR_MANAGER", "ADMIN"];
const assessmentReaderRoles = [...recordAccess_1.recordReaderRoles];
const commentWindows = {
    assessment: ["ASSESSMENT_SUMMARY", "PROTECTION_MECHANISM"],
    pbr: ["PBR_PRIOR_VARIETY", "PBR_OVERVIEW", "PBR_INNOVATION", "PBR_COMMERCIAL", "PBR_ALIGNMENT", "PBR_OWNERSHIP", "PBR_COLLABORATORS", "PBR_AGREEMENTS"],
    patent: ["PATENT_PRIORART_SUMMARY", "PATENT_FILING_RECOMMENDATION"]
};
async function lockAssessment(transaction, id) {
    const result = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
        .query(`SELECT a.status,a.disclosureId,a.seniorSignedAt,m.code AS mechanismCode
       FROM dbo.assessments a WITH (UPDLOCK,HOLDLOCK)
       LEFT JOIN dbo.ProtectionMechanisms m ON m.id=a.protectionMechanismId WHERE a.id=@id`);
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Assessment not found", "not_found");
    return result.recordset[0];
}
async function requirePriorReview(transaction, id, mechanismCode) {
    if (!mechanismCode) {
        throw new errors_1.HttpError(409, "This assessment has no protection mechanism; create a new assessment for the appropriate type", "workflow_conflict");
    }
    {
        const result = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).query(`SELECT j.value AS review FROM dbo.patent_assessments p
       CROSS APPLY OPENJSON(CASE WHEN ISJSON(p.priorArtJson)=1 THEN p.priorArtJson ELSE '{}' END) j
       WHERE p.assessmentId=@id AND j.[key]='writtenPriorArtReview' AND j.type=1`);
        if (!result.recordset[0]?.review?.trim()) {
            throw new errors_1.HttpError(409, "Save a written prior-art review before submitting or signing off", "workflow_conflict");
        }
        const phaseOne = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).query(`SELECT
          CASE WHEN EXISTS(SELECT 1 FROM dbo.patent_assessments WHERE assessmentId=@id
            AND LEN(LTRIM(RTRIM(COALESCE(freedomToOperateAssessment,''))))>0) THEN 1 ELSE 0 END AS hasFto,
          CASE WHEN EXISTS(SELECT 1 FROM dbo.patent_assessments WHERE assessmentId=@id
            AND searchReportDocumentId IS NOT NULL) THEN 1 ELSE 0 END AS hasSearchReport,
          CASE WHEN EXISTS(SELECT 1 FROM dbo.patent_assessment_recommendations WHERE assessmentId=@id)
            THEN 1 ELSE 0 END AS hasRecommendation`);
        if (!phaseOne.recordset[0].hasFto)
            throw new errors_1.HttpError(409, "Save the Freedom to Operate assessment before submitting or signing off", "workflow_conflict");
        if (!phaseOne.recordset[0].hasSearchReport)
            throw new errors_1.HttpError(409, "Upload a search report before submitting or signing off", "workflow_conflict");
        if (!phaseOne.recordset[0].hasRecommendation)
            throw new errors_1.HttpError(409, "Record an assessment recommendation before submitting or signing off", "workflow_conflict");
    }
    if (mechanismCode === "PBR") {
        const result = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).query(`SELECT CASE WHEN EXISTS(SELECT 1 FROM dbo.pbr_assessments WHERE assessmentId=@id
         AND conclusion IN ('Suitable','AdditionalData','NotRecommended')
         AND isClarity IS NOT NULL AND isUniformity IS NOT NULL AND isStability IS NOT NULL AND isNovelty IS NOT NULL
         AND (conclusion<>'Suitable' OR (isClarity=1 AND isUniformity=1 AND isStability=1 AND isNovelty=1)))
         THEN 1 ELSE 0 END AS hasAssessment,
       CASE WHEN EXISTS(SELECT 1 FROM dbo.assessment_comments WHERE assessmentId=@id AND windowKey='PBR_PRIOR_VARIETY'
         AND LEN(LTRIM(RTRIM(comment)))>0) THEN 1 ELSE 0 END AS hasReview`);
        if (!result.recordset[0].hasAssessment)
            throw new errors_1.HttpError(409, "Save the PBR assessment with a conclusion and all four protectability answers before submitting or signing off", "workflow_conflict");
        if (!result.recordset[0].hasReview)
            throw new errors_1.HttpError(409, "Record a written prior-variety review before submitting or signing off", "workflow_conflict");
    }
}
async function saveComment(id, windowKey, comment, userId) {
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin();
    try {
        const assessment = await lockAssessment(transaction, id);
        if (assessment.status !== "IN_PROGRESS" || assessment.seniorSignedAt) {
            throw new errors_1.HttpError(409, "Assessment comments can only be changed while it is in progress or after a senior-manager return", "workflow_conflict");
        }
        const result = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).input("windowKey", pool_1.sql.NVarChar(80), windowKey)
            .input("comment", pool_1.sql.NVarChar(pool_1.sql.MAX), comment).input("userId", pool_1.sql.Int, userId)
            .query("INSERT dbo.assessment_comments(assessmentId,windowKey,comment,commentedBy) OUTPUT inserted.* VALUES(@id,@windowKey,@comment,@userId)");
        await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, userId).input("id", pool_1.sql.Int, id)
            .input("details", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify({ windowKey }))
            .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,'assessment.comment.create','assessment',@id,@details)");
        await transaction.commit();
        return result.recordset[0];
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
}
async function submitAssessment(id, userId, action) {
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin();
    try {
        const assessment = await lockAssessment(transaction, id);
        if (assessment.status !== "IN_PROGRESS" || assessment.seniorSignedAt) {
            throw new errors_1.HttpError(409, "Assessment cannot be submitted", "workflow_conflict");
        }
        await requirePriorReview(transaction, id, assessment.mechanismCode);
        const result = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("UPDATE dbo.assessments SET status='SUBMITTED',submittedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id");
        await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, userId).input("id", pool_1.sql.Int, id)
            .input("action", pool_1.sql.NVarChar(100), action)
            .input("details", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify(action === "assessment.update" ? { status: "SUBMITTED" } : {}))
            .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,@action,'assessment',@id,@details)");
        await transaction.commit();
        return result.recordset[0];
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
}
router.get("/", (0, middleware_1.requireRoles)(...assessmentReaderRoles), (0, asyncHandler_1.asyncHandler)(async (_req, res) => {
    const assessments = await (0, query_1.query)(`SELECT a.*,assessor.displayName AS assessorName,
    discloser.displayName AS discloserName,d.title AS disclosureTitle,
    requestedMechanism.name AS requestedProtectionMechanismName,
    mechanism.code AS mechanismCode,mechanism.name AS mechanismName
    FROM dbo.assessments a
    JOIN dbo.disclosures d ON d.id=a.disclosureId
    JOIN dbo.users assessor ON assessor.id=a.assessorId
    JOIN dbo.users discloser ON discloser.id=d.createdBy
    LEFT JOIN dbo.ProtectionMechanisms requestedMechanism ON requestedMechanism.id=d.requestedProtectionMechanismId
    LEFT JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
    ORDER BY a.createdAt DESC`);
    res.json(assessments.recordset);
}));
router.get("/eligible-disclosures", (0, middleware_1.requireRoles)(...assessmentReaderRoles), (0, asyncHandler_1.asyncHandler)(async (_req, res) => {
    const disclosures = await (0, query_1.query)(`SELECT d.id,d.title,d.status,d.requestedProtectionMechanismId,
    discloser.displayName AS discloserName,requestedMechanism.name AS requestedProtectionMechanismName,
    screening.selectedProtectionMechanismId AS screeningProtectionMechanismId,
    screeningMechanism.name AS screeningProtectionMechanismName,
    screening.protectionMechanismChangeReason,
    COALESCE((SELECT STRING_AGG(CONVERT(VARCHAR(10),existing.protectionMechanismId),',')
      FROM dbo.assessments existing WHERE existing.disclosureId=d.id),'') AS existingAssessmentMechanismIds
    FROM dbo.disclosures d
    JOIN dbo.users discloser ON discloser.id=d.createdBy
    JOIN dbo.disclosure_screenings screening ON screening.disclosureId=d.id AND screening.status='COMPLETE'
    LEFT JOIN dbo.ProtectionMechanisms requestedMechanism ON requestedMechanism.id=d.requestedProtectionMechanismId
    LEFT JOIN dbo.ProtectionMechanisms screeningMechanism ON screeningMechanism.id=screening.selectedProtectionMechanismId
    WHERE d.status IN ('SUBMITTED','UNDER_REVIEW')
    ORDER BY d.submittedAt DESC,d.id DESC`);
    res.json(disclosures.recordset);
}));
router.get("/:id", (0, middleware_1.requireRoles)(...assessmentReaderRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT a.*,d.title AS disclosureTitle,
    mechanism.code AS mechanismCode,mechanism.name AS mechanismName
    FROM dbo.assessments a JOIN dbo.disclosures d ON d.id=a.disclosureId
    LEFT JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId WHERE a.id=@id`, (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Assessment not found", "not_found");
    res.json(result.recordset[0]);
}));
router.post("/", (0, middleware_1.requireRoles)(...managerRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        disclosureId: validation_1.idSchema,
        protectionMechanismId: validation_1.idSchema.optional(),
        protectionMechanismIds: zod_1.z.array(validation_1.idSchema).min(1).max(20)
            .refine((ids) => new Set(ids).size === ids.length, "Protection mechanisms must be unique").optional(),
        reason: zod_1.z.string().trim().max(2000).optional()
    }).refine((value) => Boolean(value.protectionMechanismId) !== Boolean(value.protectionMechanismIds),
        "Provide either a protectionMechanismId or protectionMechanismIds"), req.body);
    const protectionMechanismIds = body.protectionMechanismIds ?? [body.protectionMechanismId];
    const assessments = await (0, createAssessment_1.createAssessments)(
        body.disclosureId, protectionMechanismIds, req.user.id, body.reason);
    res.status(201).json({
        assessments,
        ...(assessments.length === 1 ? { assessment: assessments[0] } : {})
    });
}));
router.get("/:id/comments", (0, middleware_1.requireRoles)(...assessmentReaderRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const windowKey = typeof req.query.windowKey === "string" ? req.query.windowKey.slice(0, 80) : null;
    const result = await (0, query_1.query)(`SELECT c.id,c.assessmentId,c.windowKey,c.comment,u.displayName AS commentedBy,c.createdAt
     FROM dbo.assessment_comments c JOIN dbo.users u ON u.id=c.commentedBy
     WHERE c.assessmentId=@id AND (@windowKey IS NULL OR c.windowKey=@windowKey) ORDER BY c.createdAt`, (request) => request.input("id", pool_1.sql.Int, id).input("windowKey", pool_1.sql.NVarChar(80), windowKey));
    res.json(result.recordset);
}));
router.get("/:id/decisions", (0, middleware_1.requireRoles)(...assessmentReaderRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const assessment = await (0, query_1.query)("SELECT id FROM dbo.assessments WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!assessment.recordset[0])
        throw new errors_1.HttpError(404, "Assessment not found", "not_found");
    const result = await (0, query_1.query)(`SELECT e.id,e.createdAt,u.displayName AS decidedBy,
       JSON_VALUE(e.detailsJson,'$.decision') AS decision,JSON_VALUE(e.detailsJson,'$.comments') AS comments
     FROM dbo.audit_events e JOIN dbo.users u ON u.id=e.userId
     WHERE e.resourceType='assessment' AND e.resourceId=@id
       AND e.action IN ('assessment.senior.signoff','assessment.senior.return')
     ORDER BY e.createdAt DESC,e.id DESC`, (request) => request.input("id", pool_1.sql.Int, id));
    res.json(result.recordset);
}));
router.post("/:id/comments", (0, middleware_1.requireRoles)(...managerRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({ windowKey: zod_1.z.string().trim().min(1).max(80), comment: validation_1.nonEmptyString.max(4000) }), req.body);
    const comment = await saveComment(id, body.windowKey, body.comment, req.user.id);
    res.status(201).json({ comment });
}));
router.put("/:id/comments/:window", (0, middleware_1.requireRoles)(...managerRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const windowKey = (0, validation_1.parseBody)(zod_1.z.string().trim().min(1).max(80), req.params.window);
    const { comments } = (0, validation_1.parseBody)(zod_1.z.object({ comments: validation_1.nonEmptyString.max(4000) }), req.body);
    const comment = await saveComment(id, windowKey, comments, req.user.id);
    res.status(201).json({ comment });
}));
router.put("/:id", (0, middleware_1.requireRoles)(...managerRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const { status } = (0, validation_1.parseBody)(zod_1.z.object({ status: zod_1.z.enum(["IN_PROGRESS", "SUBMITTED"]) }).partial()
        .refine((value) => Object.keys(value).length > 0), req.body);
    if (status === "SUBMITTED") {
        const assessment = await submitAssessment(id, req.user.id, "assessment.update");
        await (0, notifications_1.notifyRoles)(["SENIOR_MANAGER"], "Assessment submitted", `Assessment ${id} is ready for senior-manager sign-off.`, "assessment", id);
        res.json({ assessment });
        return;
    }
    const result = await (0, query_1.query)("SELECT id,status,seniorSignedAt FROM dbo.assessments WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Assessment not found", "not_found");
    if (result.recordset[0].status !== "IN_PROGRESS" || result.recordset[0].seniorSignedAt)
        throw new errors_1.HttpError(409, "Only a senior-manager return can move an assessment back to in progress", "workflow_conflict");
    res.json({ assessment: result.recordset[0] });
}));
router.post("/:id/submit", (0, middleware_1.requireRoles)(...managerRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const assessment = await submitAssessment(id, req.user.id, "assessment.submit");
    await (0, notifications_1.notifyRoles)(["SENIOR_MANAGER"], "Assessment submitted", `Assessment ${id} is ready for senior-manager sign-off.`, "assessment", id);
    res.json({ assessment });
}));
router.get("/:id/submit", (0, middleware_1.requireRoles)(...assessmentReaderRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("SELECT * FROM dbo.assessments WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Assessment not found", "not_found");
    res.json({ assessment: result.recordset[0] });
}));
router.post("/:id/senior-signoff", (0, middleware_1.requireRoles)("SENIOR_MANAGER", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        decision: zod_1.z.enum(["Suitable", "AdditionalInfoRequired", "NotRecommended"]),
        comments: validation_1.nonEmptyString.max(4000)
    }), req.body);
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin();
    let disclosureId;
    let modes;
    let signedAssessment;
    let signedMechanismCode;
    try {
        const assessment = await lockAssessment(transaction, id);
        if (assessment.status !== "SUBMITTED" || assessment.seniorSignedAt) {
            throw new errors_1.HttpError(409, "Submit the assessment before senior sign-off", "workflow_conflict");
        }
        signedMechanismCode = assessment.mechanismCode;
        const modeResult = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("SELECT CASE WHEN EXISTS(SELECT 1 FROM dbo.pbr_assessments WHERE assessmentId=@id) THEN 1 ELSE 0 END AS hasPbr,CASE WHEN EXISTS(SELECT 1 FROM dbo.patent_assessments WHERE assessmentId=@id) THEN 1 ELSE 0 END AS hasPatent");
        modes = modeResult.recordset[0];
        if (body.decision !== "AdditionalInfoRequired") {
            await requirePriorReview(transaction, id, assessment.mechanismCode);
            const required = [...commentWindows.assessment,
                ...(modes.hasPbr ? commentWindows.pbr : []),
                ...(modes.hasPatent ? commentWindows.patent : [])];
            const comments = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
                .query("SELECT DISTINCT windowKey FROM dbo.assessment_comments WHERE assessmentId=@id");
            const existing = new Set(comments.recordset.map((item) => item.windowKey));
            const missing = required.filter((window) => !existing.has(window));
            if (missing.length)
                throw new errors_1.HttpError(409, `Required comments are missing for: ${missing.join(", ")}`, "workflow_conflict");
        }
        const result = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).input("decision", pool_1.sql.NVarChar(40), body.decision)
            .input("comments", pool_1.sql.NVarChar(pool_1.sql.MAX), body.comments).input("userId", pool_1.sql.Int, req.user.id)
            .query(`UPDATE dbo.assessments SET decision=@decision,decisionComments=@comments,
        seniorSignedBy=CASE WHEN @decision='AdditionalInfoRequired' THEN NULL ELSE @userId END,
        seniorSignedAt=CASE WHEN @decision='AdditionalInfoRequired' THEN NULL ELSE SYSUTCDATETIME() END,
        status=CASE WHEN @decision='AdditionalInfoRequired' THEN 'IN_PROGRESS' ELSE 'SIGNED_OFF' END,
        updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id`);
        await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, req.user.id).input("id", pool_1.sql.Int, id)
            .input("action", pool_1.sql.NVarChar(100), body.decision === "AdditionalInfoRequired" ? "assessment.senior.return" : "assessment.senior.signoff")
            .input("details", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify({ decision: body.decision, comments: body.comments }))
            .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,@action,'assessment',@id,@details)");
        disclosureId = assessment.disclosureId;
        signedAssessment = result.recordset[0];
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    const disclosure = await (0, query_1.query)("SELECT createdBy FROM dbo.disclosures WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, disclosureId));
    if (body.decision === "AdditionalInfoRequired") {
        await (0, notifications_1.notifyRoles)(["MANAGER_IP"], "Assessment returned for revision", `Assessment ${id} requires additional information. Review the senior manager's comments.`, "assessment", id);
        res.json({ assessment: signedAssessment });
        return;
    }
    const decisionMessage = `Assessment ${id} was signed off with decision: ${body.decision}.`;
    await (0, notifications_1.notifyRoles)(["MANAGER_IP"], "Assessment signed off", decisionMessage, "assessment", id);
    await (0, notifications_1.notifyUsers)(disclosure.recordset.map((row) => row.createdBy), "Assessment decision recorded", decisionMessage, "assessment", id);
    if (modes.hasPbr) {
        await (0, notifications_1.notifyRoles)(["MANAGER_IP"], "PBR assessment decision", `${decisionMessage} Review the PBR recommendation and next steps.`, "assessment", id);
        await (0, notifications_1.notifyUsers)(disclosure.recordset.map((row) => row.createdBy), "PBR decision recorded", `${decisionMessage} Follow the PBR application prompt if one is available.`, "assessment", id);
    }
     // Default chosen: notify the disclosure creator only when the senior manager
    // signs off a PBR decision, matching Dr Modisakeng's transcript. The existing
    // close routes no longer notify the creator.
    if (modes.hasPbr && body.decision !== "AdditionalInfoRequired") {
        await (0, notifications_1.notifyUsers)(
            disclosure.recordset.map((row) => row.createdBy),
            "PBR application ready",
            `The PBR assessment for disclosure ${disclosureId} has been signed off. Complete the PBR application form for the approved protection strategy.`,
            "pbr",
            disclosureId
        );
    }
    if (signedMechanismCode === "PATENT") {
        await (0, notifications_1.notifyRoles)(["MANAGER_IP"], "Patent assessment decision", `${decisionMessage} Review patent strategy and filing next steps.`, "assessment", id);
        await (0, notifications_1.notifyUsers)(disclosure.recordset.map((row) => row.createdBy), "Patent decision recorded", decisionMessage, "assessment", id);
    }
    res.json({ assessment: signedAssessment });
}));
exports.default = router;
