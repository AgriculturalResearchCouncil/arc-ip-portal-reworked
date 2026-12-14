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
const stateMachine_1 = require("../workflow/stateMachine");
const validation_1 = require("../validation");
const storage_1 = require("../documents/storage");
const upload_1 = require("../middleware/upload");
const types_1 = require("../types");
const assignment_1 = require("../workflow/assignment");
const arcAuthClient_1 = require("../auth/arcAuthClient");
const createAssessment_1 = require("../workflow/createAssessment");
const recordAccess_1 = require("../recordAccess");
const router = (0, express_1.Router)();
const contributionSchema = zod_1.z.number().min(0).max(100)
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, "Use at most two decimal places");
async function addContributor(disclosureId, userId, isAdmin, contribution, insert) {
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const parent = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, disclosureId)
            .query("SELECT status,createdBy FROM dbo.disclosures WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
        if (!parent.recordset[0])
            throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
        if (parent.recordset[0].createdBy !== userId && !isAdmin)
            throw new errors_1.HttpError(403, "Only the creator or an administrator may add contributors", "forbidden");
        if (parent.recordset[0].status !== "DRAFT")
            throw new errors_1.HttpError(409, "Contributors may only be added to a draft", "workflow_conflict");
        const total = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, disclosureId)
            .query(`SELECT
        COALESCE((SELECT SUM(contribution) FROM dbo.disclosure_inventors WHERE disclosureId=@id),0) +
        COALESCE((SELECT SUM(contribution) FROM dbo.disclosure_external_parties WHERE disclosureId=@id),0) AS total`);
        if (Math.round(total.recordset[0].total * 100) + Math.round(contribution * 100) > 10000) {
            throw new errors_1.HttpError(409, "Inventor and external party contributions cannot exceed 100%", "workflow_conflict");
        }
        const result = await insert(transaction);
        await transaction.commit();
        return result;
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
}
const technicalDetailsSchema = zod_1.z.object({
    priorArtDescription: zod_1.z.string().max(10000).optional(),
    purposeOfInvention: zod_1.z.string().max(10000).optional(),
    inventionDescription: zod_1.z.string().max(20000).optional(),
    examples: zod_1.z.string().max(10000).optional(),
    drawingsDiagrams: zod_1.z.string().max(10000).optional(),
    marketSize: zod_1.z.string().max(4000).optional(),
    potentialUsers: zod_1.z.string().max(6000).optional(),
    furtherWork: zod_1.z.string().max(10000).optional(),
    priorDisclosure: zod_1.z.string().max(6000).optional(),
    plannedDisclosure: zod_1.z.string().max(6000).optional(),
    publicUseOrSale: zod_1.z.string().max(6000).optional(),
    relatedDevelopments: zod_1.z.string().max(6000).optional(),
    otherResearchSupport: zod_1.z.string().max(6000).optional(),
    relevantAgreements: zod_1.z.string().max(6000).optional()
});
router.get("/", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const canReadAll = (0, recordAccess_1.canReadAllRecords)(req.user) || (0, types_1.hasRole)(req.user, "PATENT_ATTORNEY");
    const result = await (0, query_1.query)(`SELECT d.*,u.displayName AS createdByName,pm.name AS requestedProtectionMechanismName,pm.code AS requestedProtectionMechanismCode
     FROM dbo.disclosures d JOIN dbo.users u ON u.id=d.createdBy
     LEFT JOIN dbo.ProtectionMechanisms pm ON pm.id=d.requestedProtectionMechanismId
     WHERE @canReadAll=1 OR d.createdBy=@userId OR EXISTS(
       SELECT 1 FROM dbo.disclosure_inventors i WHERE i.disclosureId=d.id AND i.userId=@userId
     ) OR EXISTS(
       SELECT 1 FROM dbo.disclosure_officer_assignments oa
       WHERE oa.disclosureId=d.id AND oa.officerId=@userId
         AND EXISTS(SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
           WHERE ur.userId=@userId AND r.name='IP_OFFICER')
     ) ORDER BY d.createdAt DESC`, (request) => request.input("canReadAll", pool_1.sql.Bit, canReadAll).input("userId", pool_1.sql.Int, req.user.id));
    res.json(result.recordset);
}));
router.post("/", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        title: validation_1.nonEmptyString.max(250).optional(),
        abstract: zod_1.z.string().max(4000).optional(),
        description: zod_1.z.string().max(4000).optional(),
        date: zod_1.z.preprocess((value) => value === "" ? undefined : value, zod_1.z.coerce.date().optional()),
        campusId: zod_1.z.preprocess((value) => value === "" ? undefined : value, zod_1.z.coerce.number().int().positive().optional()),
        seniorResearchManagerId: zod_1.z.preprocess((value) => value === "" ? undefined : value, zod_1.z.coerce.number().int().positive().optional()),
        campusName: zod_1.z.string().max(250).optional(),
        seniorResearchManagerName: zod_1.z.string().max(250).optional(),
        declarationDate: zod_1.z.preprocess((value) => value === "" ? undefined : value, zod_1.z.coerce.date().optional()),
        declarationPlace: zod_1.z.string().max(250).optional(),
        declarationConfirmed: zod_1.z.boolean().optional(),
        projectName: validation_1.nonEmptyString.max(250).optional(),
        projectCode: zod_1.z.string().max(100).optional(),
        broadDescription: zod_1.z.string().max(10000).optional(),
        summaryNewIP: zod_1.z.string().max(4000).optional(),
        requestedProtectionMechanismId: validation_1.idSchema.optional(),
        technicalDetails: technicalDetailsSchema.optional()
    }).refine((value) => Boolean(value.title || value.projectName), "Project name is required"), req.body);
    const title = body.title ?? body.projectName;
    const abstract = body.summaryNewIP ?? body.abstract ?? "";
    const description = body.broadDescription ?? body.description ?? null;
    if (body.requestedProtectionMechanismId !== undefined) {
        const mechanism = await (0, query_1.query)("SELECT id FROM dbo.ProtectionMechanisms WHERE id=@id AND isActive=1", (request) => request.input("id", pool_1.sql.Int, body.requestedProtectionMechanismId));
        if (!mechanism.recordset[0])
            throw new errors_1.HttpError(422, "Select an active protection type", "invalid_protection_mechanism");
    }
    const result = await (0, query_1.query)("INSERT dbo.disclosures(title,abstract,description,disclosureDate,campusId,seniorResearchManagerId,projectName,projectCode,broadDescription,summaryNewIP,campusName,seniorResearchManagerName,declarationDate,declarationPlace,declarationConfirmed,technicalDetailsJson,requestedProtectionMechanismId,createdBy,status) OUTPUT inserted.* VALUES(@title,@abstract,@description,@date,@campusId,@managerId,@projectName,@projectCode,@broadDescription,@summaryNewIP,@campusName,@managerName,@declarationDate,@declarationPlace,@declarationConfirmed,@technicalDetailsJson,@requestedProtectionMechanismId,@userId,'DRAFT')", (request) => request.input("title", pool_1.sql.NVarChar(250), title).input("abstract", pool_1.sql.NVarChar(pool_1.sql.MAX), abstract)
        .input("description", pool_1.sql.NVarChar(pool_1.sql.MAX), description).input("date", pool_1.sql.Date, body.date ?? null)
        .input("campusId", pool_1.sql.Int, body.campusId ?? null).input("managerId", pool_1.sql.Int, body.seniorResearchManagerId ?? null)
        .input("projectName", pool_1.sql.NVarChar(250), body.projectName ?? title).input("projectCode", pool_1.sql.NVarChar(100), body.projectCode ?? null)
        .input("broadDescription", pool_1.sql.NVarChar(pool_1.sql.MAX), body.broadDescription ?? description)
        .input("summaryNewIP", pool_1.sql.NVarChar(pool_1.sql.MAX), body.summaryNewIP ?? abstract)
        .input("campusName", pool_1.sql.NVarChar(250), body.campusName ?? null)
        .input("managerName", pool_1.sql.NVarChar(250), body.seniorResearchManagerName ?? null)
        .input("declarationDate", pool_1.sql.Date, body.declarationDate ?? null)
        .input("declarationPlace", pool_1.sql.NVarChar(250), body.declarationPlace ?? null)
        .input("declarationConfirmed", pool_1.sql.Bit, body.declarationConfirmed ?? false)
        .input("technicalDetailsJson", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify(body.technicalDetails ?? {}))
        .input("requestedProtectionMechanismId", pool_1.sql.Int, body.requestedProtectionMechanismId ?? null)
        .input("userId", pool_1.sql.Int, req.user.id));
    const disclosure = result.recordset[0];
    await (0, audit_1.auditMutation)(req.user, "disclosure.create", "disclosure", disclosure.id);
    res.status(201).json({ disclosure });
}));
router.get("/:id", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT d.*,pm.name AS requestedProtectionMechanismName,pm.code AS requestedProtectionMechanismCode
    FROM dbo.disclosures d LEFT JOIN dbo.ProtectionMechanisms pm ON pm.id=d.requestedProtectionMechanismId WHERE d.id=@id`, (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
    if ((0, types_1.hasRole)(req.user, "USER") && req.user.roles.length === 1 && result.recordset[0].createdBy !== req.user.id) {
        const inventor = await (0, query_1.query)("SELECT 1 FROM dbo.disclosure_inventors WHERE disclosureId=@id AND userId=@userId", (request) => request.input("id", pool_1.sql.Int, id).input("userId", pool_1.sql.Int, req.user.id));
        if (!inventor.recordset[0])
            throw new errors_1.HttpError(403, "You do not have access to this disclosure", "forbidden");
    }
    const canReadAll = (0, recordAccess_1.canReadAllRecords)(req.user) || (0, types_1.hasRole)(req.user, "PATENT_ATTORNEY");
    if (!canReadAll) {
        const access = await (0, query_1.query)(`SELECT 1 WHERE EXISTS(
      SELECT 1 FROM dbo.disclosures WHERE id=@id AND createdBy=@userId
    ) OR EXISTS(
      SELECT 1 FROM dbo.disclosure_inventors WHERE disclosureId=@id AND userId=@userId
    ) OR EXISTS(
      SELECT 1 FROM dbo.disclosure_officer_assignments oa
      WHERE oa.disclosureId=@id AND oa.officerId=@userId
        AND EXISTS(SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
          WHERE ur.userId=@userId AND r.name='IP_OFFICER')
    )`, (request) => request.input("id", pool_1.sql.Int, id).input("userId", pool_1.sql.Int, req.user.id));
        if (!access.recordset[0])
            throw new errors_1.HttpError(403, "You do not have access to this disclosure", "forbidden");
    }
    const inventors = await (0, query_1.query)("SELECT i.id,i.userId,i.arcUsername,i.fullName,i.campusCompany,i.idPassport,i.nationality,u.email,u.displayName,i.contribution,i.signatureDate,i.signaturePlace,i.signedAt FROM dbo.disclosure_inventors i JOIN dbo.users u ON u.id=i.userId WHERE i.disclosureId=@id ORDER BY i.createdAt", (request) => request.input("id", pool_1.sql.Int, id));
    const externalInventors = await (0, query_1.query)("SELECT id,userId,arcUsername,fullName,campusCompany,idPassport,nationality,contribution AS contributionPercent,signatureContentType,signatureDate,signaturePlace,signedAt FROM dbo.disclosure_inventors WHERE disclosureId=@id AND userId IS NULL ORDER BY createdAt", (request) => request.input("id", pool_1.sql.Int, id));
    const externalParties = await (0, query_1.query)("SELECT id,fullName,company,capacity,idPassport,nationality,contribution AS contributionPercent FROM dbo.disclosure_external_parties WHERE disclosureId=@id ORDER BY id", (request) => request.input("id", pool_1.sql.Int, id));
    res.json({ disclosure: result.recordset[0], inventors: [...inventors.recordset, ...externalInventors.recordset], externalParties: externalParties.recordset });
}));
router.get("/:id/inventors/:inventorId/signature", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const disclosureId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const inventorId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.inventorId);
    const privileged = (0, recordAccess_1.canReadAllRecords)(req.user);
    const result = await (0, query_1.query)(`SELECT i.signatureData,i.signatureContentType,i.signedAt,
       CASE WHEN @privileged=1 OR d.createdBy=@userId OR EXISTS(
         SELECT 1 FROM dbo.disclosure_inventors member WHERE member.disclosureId=d.id AND member.userId=@userId
       ) OR EXISTS(
         SELECT 1 FROM dbo.disclosure_officer_assignments oa
         WHERE oa.disclosureId=d.id AND oa.officerId=@userId
           AND EXISTS(SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
             WHERE ur.userId=@userId AND r.name='IP_OFFICER')
       ) THEN 1 ELSE 0 END AS canRead
     FROM dbo.disclosure_inventors i JOIN dbo.disclosures d ON d.id=i.disclosureId
     WHERE i.disclosureId=@disclosureId AND i.id=@inventorId`, (request) => request.input("disclosureId", pool_1.sql.Int, disclosureId).input("inventorId", pool_1.sql.Int, inventorId)
        .input("userId", pool_1.sql.Int, req.user.id).input("privileged", pool_1.sql.Bit, privileged));
    const signature = result.recordset[0];
    if (!signature)
        throw new errors_1.HttpError(404, "Inventor not found", "not_found");
    if (!signature.canRead)
        throw new errors_1.HttpError(403, "You do not have access to this signature", "forbidden");
    if (!signature.signedAt || !signature.signatureData || !signature.signatureContentType) {
        throw new errors_1.HttpError(404, "Signature image is not available", "not_found");
    }
    const isPng = signature.signatureContentType === "image/png"
        && signature.signatureData.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
    const isJpeg = signature.signatureContentType === "image/jpeg"
        && signature.signatureData.subarray(0, 3).toString("hex") === "ffd8ff";
    if (!isPng && !isJpeg)
        throw new errors_1.HttpError(415, "Signature image is invalid or unsupported", "unsupported_media_type");
    res.set("Cache-Control", "no-store").json({
        contentType: signature.signatureContentType,
        data: signature.signatureData.toString("base64")
    });
}));
router.get("/:id/screening", (0, middleware_1.requireRoles)(...recordAccess_1.recordReaderRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const disclosureId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT d.id AS disclosureId,d.title,d.status,
       d.requestedProtectionMechanismId,requested.name AS requestedProtectionMechanismName,
       screening.status AS screeningStatus,screening.selectedProtectionMechanismId,
       selected.name AS selectedProtectionMechanismName,screening.comments,
       screening.protectionMechanismChangeReason,screening.screenedAt,
       screener.displayName AS screenedBy
     FROM dbo.disclosures d
     LEFT JOIN dbo.ProtectionMechanisms requested ON requested.id=d.requestedProtectionMechanismId
     LEFT JOIN dbo.disclosure_screenings screening ON screening.disclosureId=d.id
     LEFT JOIN dbo.ProtectionMechanisms selected ON selected.id=screening.selectedProtectionMechanismId
     LEFT JOIN dbo.users screener ON screener.id=screening.screenedBy
     WHERE d.id=@id`, (request) => request.input("id", pool_1.sql.Int, disclosureId));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
    res.json({ screening: result.recordset[0] });
}));
router.put("/:id/screening", (0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const disclosureId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        selectedProtectionMechanismId: validation_1.idSchema,
        comments: validation_1.nonEmptyString.max(4000),
        protectionMechanismChangeReason: zod_1.z.string().trim().max(2000).optional()
    }), req.body);
    const pool = await (0, pool_1.getPool)();
    const transaction = new pool_1.sql.Transaction(pool);
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    let originalMechanismId;
    let previousMechanismId;
    let selectedMechanismName;
    try {
        const disclosure = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, disclosureId)
            .query(`SELECT d.status,d.requestedProtectionMechanismId,screening.selectedProtectionMechanismId AS previousMechanismId
              FROM dbo.disclosures d WITH (UPDLOCK,HOLDLOCK)
              LEFT JOIN dbo.disclosure_screenings screening ON screening.disclosureId=d.id
              WHERE d.id=@id`);
        const current = disclosure.recordset[0];
        if (!current)
            throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
        if (!["SUBMITTED", "UNDER_REVIEW"].includes(current.status))
            throw new errors_1.HttpError(409, "Screening is available only after disclosure submission", "workflow_conflict");
        originalMechanismId = current.requestedProtectionMechanismId;
        previousMechanismId = current.previousMechanismId;
        const mechanism = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, body.selectedProtectionMechanismId)
            .query("SELECT id,name FROM dbo.ProtectionMechanisms WHERE id=@id AND isActive=1");
        if (!mechanism.recordset[0])
            throw new errors_1.HttpError(422, "Select an active protection mechanism", "invalid_protection_mechanism");
        selectedMechanismName = mechanism.recordset[0].name;
        const changedFromRequest = originalMechanismId !== null
            && originalMechanismId !== body.selectedProtectionMechanismId;
        if (changedFromRequest && !body.protectionMechanismChangeReason?.trim())
            throw new errors_1.HttpError(422, "Provide a reason when changing the requested protection mechanism", "protection_change_reason_required");
        await new pool_1.sql.Request(transaction).input("disclosureId", pool_1.sql.Int, disclosureId)
            .input("status", pool_1.sql.NVarChar(20), "COMPLETE")
            .input("mechanismId", pool_1.sql.Int, body.selectedProtectionMechanismId)
            .input("comments", pool_1.sql.NVarChar(4000), body.comments)
            .input("reason", pool_1.sql.NVarChar(2000), body.protectionMechanismChangeReason?.trim() ?? null)
            .input("userId", pool_1.sql.Int, req.user.id)
            .query(`MERGE dbo.disclosure_screenings WITH (HOLDLOCK) AS target
             USING (SELECT @disclosureId AS disclosureId) AS source
             ON target.disclosureId=source.disclosureId
             WHEN MATCHED THEN UPDATE SET status=@status,selectedProtectionMechanismId=@mechanismId,
               comments=@comments,protectionMechanismChangeReason=@reason,screenedBy=@userId,
               screenedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME()
             WHEN NOT MATCHED THEN INSERT(disclosureId,status,selectedProtectionMechanismId,comments,
               protectionMechanismChangeReason,screenedBy,screenedAt)
               VALUES(@disclosureId,@status,@mechanismId,@comments,@reason,@userId,SYSUTCDATETIME());`);
        await transaction.commit();
    } catch (error) {
        await transaction.rollback();
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "disclosure.screening.complete", "disclosure", disclosureId, {
        requestedProtectionMechanismId: originalMechanismId,
        previousScreeningMechanismId: previousMechanismId,
        selectedProtectionMechanismId: body.selectedProtectionMechanismId,
        selectedProtectionMechanismName: selectedMechanismName,
        protectionMechanismChangeReason: body.protectionMechanismChangeReason?.trim() ?? null,
        comments: body.comments
    });
    const result = await (0, query_1.query)(`SELECT d.id AS disclosureId,d.title,d.status,
       d.requestedProtectionMechanismId,requested.name AS requestedProtectionMechanismName,
       screening.status AS screeningStatus,screening.selectedProtectionMechanismId,
       selected.name AS selectedProtectionMechanismName,screening.comments,
       screening.protectionMechanismChangeReason,screening.screenedAt,
       screener.displayName AS screenedBy
     FROM dbo.disclosures d
     LEFT JOIN dbo.ProtectionMechanisms requested ON requested.id=d.requestedProtectionMechanismId
     JOIN dbo.disclosure_screenings screening ON screening.disclosureId=d.id
     LEFT JOIN dbo.ProtectionMechanisms selected ON selected.id=screening.selectedProtectionMechanismId
     LEFT JOIN dbo.users screener ON screener.id=screening.screenedBy
     WHERE d.id=@id`, (request) => request.input("id", pool_1.sql.Int, disclosureId));
    res.json({ screening: result.recordset[0] });
}));
router.get("/:id/assessments", (0, middleware_1.requireRoles)(...recordAccess_1.recordReaderRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const disclosureId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT assessment.*,mechanism.name AS mechanismName
    FROM dbo.assessments assessment
    LEFT JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=assessment.protectionMechanismId
    WHERE assessment.disclosureId=@id ORDER BY assessment.createdAt DESC,assessment.id DESC`, (request) => request.input("id", pool_1.sql.Int, disclosureId));
    res.json(result.recordset);
}));
router.post("/:id/assessments", (0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const disclosureId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        protectionMechanismId: validation_1.idSchema.optional(),
        protectionMechanismIds: zod_1.z.array(validation_1.idSchema).min(1).max(20)
            .refine((ids) => new Set(ids).size === ids.length, "Protection mechanisms must be unique").optional(),
        reason: zod_1.z.string().trim().max(2000).optional()
    }).refine((value) => Boolean(value.protectionMechanismId) !== Boolean(value.protectionMechanismIds),
        "Provide either a protectionMechanismId or protectionMechanismIds"), req.body ?? {});
    const protectionMechanismIds = body.protectionMechanismIds ?? [body.protectionMechanismId];
    const assessments = await (0, createAssessment_1.createAssessments)(
        disclosureId, protectionMechanismIds, req.user.id, body.reason);
    res.status(201).json({
        assessments,
        ...(assessments.length === 1 ? { assessment: assessments[0] } : {})
    });
}));
function signatureBytes(encoded) {
    const bytes = Buffer.from(encoded.replace(/\s+/g, ""), "base64");
    if (!bytes.length || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
        throw new errors_1.HttpError(415, "Signature must be a PNG image", "unsupported_media_type");
    return bytes;
}
router.post("/:id/inventors", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const disclosureId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        fullName: validation_1.nonEmptyString.max(200),
        campusCompany: zod_1.z.string().max(250).default(""),
        idPassport: zod_1.z.string().trim().max(100).optional(),
        nationality: zod_1.z.string().max(100).default(""),
        contributionPercent: contributionSchema,
        arcUsername: zod_1.z.string().trim().min(2).max(100).optional(),
        signatureBase64: zod_1.z.string().min(1).max(1024 * 1024).optional(),
        signatureContentType: zod_1.z.literal("image/png").optional(),
        signatureDate: zod_1.z.iso.date().optional(),
        signaturePlace: zod_1.z.string().trim().min(1).max(250).optional()
    }).refine((value) => value.arcUsername
        ? !value.signatureBase64 && !value.signatureContentType && !value.signatureDate && !value.signaturePlace
        : Boolean(value.signatureBase64 && value.signatureContentType), "ARC inventors must sign in themselves; other inventors need a signature"), req.body);
    const bytes = body.signatureBase64 ? signatureBytes(body.signatureBase64) : null;
    const parent = await (0, query_1.query)("SELECT status,createdBy FROM dbo.disclosures WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, disclosureId));
    if (!parent.recordset[0])
        throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
    if (parent.recordset[0].createdBy !== req.user.id && !(0, types_1.hasRole)(req.user, "ADMIN")) {
        throw new errors_1.HttpError(403, "Only the creator or an administrator may add inventors", "forbidden");
    }
    if (parent.recordset[0].status !== "DRAFT")
        throw new errors_1.HttpError(409, "Inventors may only be added to a draft", "workflow_conflict");
    let name = body.fullName;
    let arcUsername = body.arcUsername;
    if (arcUsername) {
        const requestedUsername = arcUsername;
        const authorization = req.header("authorization");
        if (!authorization)
            throw new errors_1.HttpError(401, "Bearer token required", "unauthorized");
        const directory = await arcAuthClient_1.arcAuthClient.searchUsers(requestedUsername, authorization);
        const match = directory.users.find((user) => user.username.toLowerCase() === requestedUsername.toLowerCase());
        if (!match)
            throw new errors_1.HttpError(422, "ARC inventor could not be verified in the directory", "invalid_inventor");
        name = match.name;
        arcUsername = match.username;
    }
    const inventor = await addContributor(disclosureId, req.user.id, (0, types_1.hasRole)(req.user, "ADMIN"), body.contributionPercent, async (transaction) => {
        const result = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, disclosureId).input("name", pool_1.sql.NVarChar(200), name)
            .input("arcUsername", pool_1.sql.NVarChar(255), arcUsername ?? null)
            .input("campus", pool_1.sql.NVarChar(250), body.campusCompany).input("idPassport", pool_1.sql.NVarChar(100), body.idPassport || null)
            .input("nationality", pool_1.sql.NVarChar(100), body.nationality)
            .input("contribution", pool_1.sql.Decimal(5, 2), body.contributionPercent).input("signature", pool_1.sql.VarBinary(pool_1.sql.MAX), bytes)
            .input("contentType", pool_1.sql.NVarChar(100), body.signatureContentType ?? null)
            .input("signatureDate", pool_1.sql.Date, body.signatureDate ? new Date(`${body.signatureDate}T00:00:00.000Z`) : null)
            .input("signaturePlace", pool_1.sql.NVarChar(250), body.signaturePlace ?? null)
            .query(`INSERT dbo.disclosure_inventors(disclosureId,userId,arcUsername,fullName,campusCompany,idPassport,nationality,contribution,signatureData,signatureContentType,signatureDate,signaturePlace,signedAt)
        OUTPUT inserted.id,inserted.disclosureId,inserted.fullName,inserted.campusCompany,inserted.idPassport,inserted.nationality,inserted.contribution AS contributionPercent,inserted.signatureDate,inserted.signaturePlace,inserted.signedAt
        VALUES(@id,(SELECT id FROM dbo.users WHERE arcSubject=@arcUsername AND isActive=1),@arcUsername,@name,@campus,@idPassport,@nationality,@contribution,@signature,@contentType,@signatureDate,@signaturePlace,CASE WHEN @signature IS NULL THEN NULL ELSE SYSUTCDATETIME() END)`);
        return result.recordset[0];
    });
    await (0, audit_1.auditMutation)(req.user, "disclosure.inventor.create", "disclosure", disclosureId, { inventorId: inventor.id });
    res.status(201).json({ inventor });
}));
router.delete("/:id/inventors/:inventorId", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const disclosureId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const inventorId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.inventorId);
    const parent = await (0, query_1.query)("SELECT createdBy,status FROM dbo.disclosures WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, disclosureId));
    if (!parent.recordset[0])
        throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
    if (parent.recordset[0].createdBy !== req.user.id && !(0, types_1.hasRole)(req.user, "ADMIN"))
        throw new errors_1.HttpError(403, "Only the creator or an administrator may edit inventors", "forbidden");
    if (parent.recordset[0].status !== "DRAFT")
        throw new errors_1.HttpError(409, "Inventors may only be changed on a draft", "workflow_conflict");
    const removed = await (0, query_1.query)("DELETE dbo.disclosure_inventors OUTPUT deleted.id WHERE id=@inventorId AND disclosureId=@disclosureId", (request) => request.input("inventorId", pool_1.sql.Int, inventorId).input("disclosureId", pool_1.sql.Int, disclosureId));
    if (!removed.recordset[0])
        throw new errors_1.HttpError(404, "Inventor not found", "not_found");
    await (0, audit_1.auditMutation)(req.user, "disclosure.inventor.delete", "disclosure", disclosureId, { inventorId });
    res.status(204).end();
}));
router.post("/:id/external-parties", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const disclosureId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        fullName: validation_1.nonEmptyString.max(200), company: zod_1.z.string().max(250).optional(), capacity: zod_1.z.string().max(150).optional(),
        idPassport: zod_1.z.string().trim().max(100).optional(), nationality: zod_1.z.string().max(100).optional(),
        contributionPercent: contributionSchema.default(0)
    }), req.body);
    const party = await addContributor(disclosureId, req.user.id, (0, types_1.hasRole)(req.user, "ADMIN"), body.contributionPercent, async (transaction) => {
        const result = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, disclosureId).input("name", pool_1.sql.NVarChar(200), body.fullName)
            .input("company", pool_1.sql.NVarChar(250), body.company ?? null).input("capacity", pool_1.sql.NVarChar(150), body.capacity ?? null)
            .input("idPassport", pool_1.sql.NVarChar(100), body.idPassport || null).input("nationality", pool_1.sql.NVarChar(100), body.nationality || null)
            .input("contribution", pool_1.sql.Decimal(5, 2), body.contributionPercent)
            .query("INSERT dbo.disclosure_external_parties(disclosureId,fullName,company,capacity,idPassport,nationality,contribution) OUTPUT inserted.* VALUES(@id,@name,@company,@capacity,@idPassport,@nationality,@contribution)");
        return result.recordset[0];
    });
    await (0, audit_1.auditMutation)(req.user, "disclosure.external_party.create", "disclosure", disclosureId, { partyId: party.id });
    res.status(201).json({ externalParty: party });
}));
router.delete("/:id/external-parties/:partyId", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const disclosureId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const partyId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.partyId);
    const parent = await (0, query_1.query)("SELECT createdBy,status FROM dbo.disclosures WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, disclosureId));
    if (!parent.recordset[0])
        throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
    if (parent.recordset[0].createdBy !== req.user.id && !(0, types_1.hasRole)(req.user, "ADMIN")) {
        throw new errors_1.HttpError(403, "Only the creator or an administrator may edit external parties", "forbidden");
    }
    if (parent.recordset[0].status !== "DRAFT")
        throw new errors_1.HttpError(409, "External parties may only be changed on a draft", "workflow_conflict");
    const result = await (0, query_1.query)("DELETE dbo.disclosure_external_parties OUTPUT deleted.id WHERE id=@partyId AND disclosureId=@disclosureId", (request) => request.input("partyId", pool_1.sql.Int, partyId).input("disclosureId", pool_1.sql.Int, disclosureId));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "External party not found", "not_found");
    await (0, audit_1.auditMutation)(req.user, "disclosure.external_party.delete", "disclosure", disclosureId, { partyId });
    res.status(204).end();
}));
router.post("/:id/attach-description", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), upload_1.upload.single("file"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const disclosureId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    if (!req.file)
        throw new errors_1.HttpError(400, "A description document is required", "validation_error");
    const parent = await (0, query_1.query)("SELECT createdBy,status FROM dbo.disclosures WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, disclosureId));
    if (!parent.recordset[0])
        throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
    if (parent.recordset[0].createdBy !== req.user.id && !(0, types_1.hasRole)(req.user, "ADMIN")) {
        throw new errors_1.HttpError(403, "Only the creator or an administrator may attach a disclosure document", "forbidden");
    }
    if (parent.recordset[0].status !== "DRAFT")
        throw new errors_1.HttpError(409, "Description documents may only be attached to a draft", "workflow_conflict");
    const document = await (0, storage_1.storeDocument)(req.file, req.user.id, { disclosureId }, (0, storage_1.parseDocumentDescription)(req.body));
    await (0, audit_1.auditMutation)(req.user, "disclosure.description.attach", "disclosure", disclosureId, { documentId: document.id });
    res.status(201).json({ document });
}));
router.put("/:id", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({ title: validation_1.nonEmptyString.max(250).optional(), abstract: validation_1.nonEmptyString.optional(), description: validation_1.nonEmptyString.nullable().optional() })
        .refine((value) => Object.keys(value).length > 0), req.body);
    const existing = await (0, query_1.query)("SELECT createdBy,status FROM dbo.disclosures WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    const disclosure = existing.recordset[0];
    if (!disclosure)
        throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
    if (disclosure.createdBy !== req.user.id && !(0, types_1.hasRole)(req.user, "ADMIN"))
        throw new errors_1.HttpError(403, "Only the creator or an administrator may edit this disclosure", "forbidden");
    if (disclosure.status !== "DRAFT")
        throw new errors_1.HttpError(409, "Only draft disclosures can be edited", "workflow_conflict");
    const result = await (0, query_1.query)("UPDATE dbo.disclosures SET title=COALESCE(@title,title),abstract=COALESCE(@abstract,abstract),description=CASE WHEN @descriptionSet=1 THEN @description ELSE description END,updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id).input("title", pool_1.sql.NVarChar(250), body.title ?? null)
        .input("abstract", pool_1.sql.NVarChar(pool_1.sql.MAX), body.abstract ?? null).input("descriptionSet", pool_1.sql.Bit, body.description !== undefined)
        .input("description", pool_1.sql.NVarChar(pool_1.sql.MAX), body.description ?? null));
    await (0, audit_1.auditMutation)(req.user, "disclosure.update", "disclosure", id, { fieldsSubmitted: Object.keys(body) });
    res.json({ disclosure: result.recordset[0] });
}));
router.put("/:id/inventors", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "PATENT_ATTORNEY", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const { inventors } = (0, validation_1.parseBody)(zod_1.z.object({
        inventors: zod_1.z.array(zod_1.z.object({
            userId: validation_1.idSchema,
            contribution: contributionSchema
        })).min(1).max(100).refine((items) => new Set(items.map((item) => item.userId)).size === items.length, "Inventors must be unique")
    }), req.body);
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const current = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("SELECT status,createdBy FROM dbo.disclosures WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
        if (!current.recordset[0])
            throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
        if (current.recordset[0].createdBy !== req.user.id && !(0, types_1.hasRole)(req.user, "ADMIN"))
            throw new errors_1.HttpError(403, "Only the creator or an administrator may edit inventors", "forbidden");
        if (current.recordset[0].status !== "DRAFT")
            throw new errors_1.HttpError(409, "Inventors may only be changed on a draft disclosure", "workflow_conflict");
        const external = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("SELECT COALESCE(SUM(contribution),0) AS total FROM dbo.disclosure_external_parties WHERE disclosureId=@id");
        if (inventors.reduce((sum, inventor) => sum + Math.round(inventor.contribution * 100), Math.round(external.recordset[0].total * 100)) !== 10000) {
            throw new errors_1.HttpError(400, "Inventor and external party contributions must total exactly 100%", "validation_error");
        }
        await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).query("DELETE dbo.disclosure_inventors WHERE disclosureId=@id");
        for (const inventor of inventors) {
            await new pool_1.sql.Request(transaction).input("disclosureId", pool_1.sql.Int, id).input("userId", pool_1.sql.Int, inventor.userId)
                .input("contribution", pool_1.sql.Decimal(5, 2), inventor.contribution)
                .query("INSERT dbo.disclosure_inventors(disclosureId,userId,contribution) VALUES(@disclosureId,@userId,@contribution)");
        }
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "disclosure.inventors.update", "disclosure", id, { inventorCount: inventors.length });
    res.json({ updated: true });
}));
router.post("/:id/inventors/:inventorId/sign", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const inventorId = (0, validation_1.parseBody)(validation_1.idSchema, req.params.inventorId);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        signatureBase64: zod_1.z.string().min(1).max(1024 * 1024),
        signatureContentType: zod_1.z.literal("image/png"),
        signatureDate: zod_1.z.iso.date().optional(),
        signaturePlace: zod_1.z.string().trim().min(1).max(250).optional()
    }), req.body);
    const bytes = signatureBytes(body.signatureBase64);
    const result = await (0, query_1.query)(`UPDATE i SET signatureData=@signature,signatureContentType='image/png',signatureDate=@signatureDate,signaturePlace=@signaturePlace,signedAt=SYSUTCDATETIME()
     OUTPUT inserted.id FROM dbo.disclosure_inventors i
     JOIN dbo.disclosures d ON d.id=i.disclosureId
     WHERE i.id=@inventorId AND i.disclosureId=@id AND i.userId=@userId
       AND i.arcUsername=@subject AND i.signedAt IS NULL AND d.status='DRAFT'`, (request) => request.input("id", pool_1.sql.Int, id).input("inventorId", pool_1.sql.Int, inventorId)
        .input("userId", pool_1.sql.Int, req.user.id).input("subject", pool_1.sql.NVarChar(255), req.user.subject)
        .input("signature", pool_1.sql.VarBinary(pool_1.sql.MAX), bytes)
        .input("signatureDate", pool_1.sql.Date, body.signatureDate ? new Date(`${body.signatureDate}T00:00:00.000Z`) : null)
        .input("signaturePlace", pool_1.sql.NVarChar(250), body.signaturePlace ?? null));
    if (!result.recordset.length)
        throw new errors_1.HttpError(403, "You cannot sign this inventor entry", "forbidden");
    await (0, audit_1.auditMutation)(req.user, "disclosure.sign", "disclosure", id, { inventorId });
    res.json({ signed: true });
}));
router.post("/:id/sign", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "PATENT_ATTORNEY", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("UPDATE dbo.disclosure_inventors SET signedAt=SYSUTCDATETIME() OUTPUT inserted.disclosureId WHERE disclosureId=@id AND userId=@userId AND arcUsername IS NULL", (request) => request.input("id", pool_1.sql.Int, id).input("userId", pool_1.sql.Int, req.user.id));
    if (!result.recordset.length)
        throw new errors_1.HttpError(404, "You are not an inventor on this disclosure", "not_found");
    await (0, audit_1.auditMutation)(req.user, "disclosure.sign", "disclosure", id);
    res.json({ signed: true });
}));
router.post("/:id/submit", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "PATENT_ATTORNEY", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    let disclosure;
    try {
        const current = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("SELECT status,createdBy FROM dbo.disclosures WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
        if (!current.recordset[0])
            throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
        if (current.recordset[0].createdBy !== req.user.id && !(0, types_1.hasRole)(req.user, "ADMIN")) {
            const membership = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).input("userId", pool_1.sql.Int, req.user.id)
                .query("SELECT 1 AS isInventor FROM dbo.disclosure_inventors WHERE disclosureId=@id AND userId=@userId");
            if (!membership.recordset[0])
                throw new errors_1.HttpError(403, "Only the creator or an inventor may submit it", "forbidden");
        }
        (0, stateMachine_1.assertDisclosureTransition)(current.recordset[0].status, "SUBMITTED");
        const inventors = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("SELECT contribution,signedAt FROM dbo.disclosure_inventors WHERE disclosureId=@id");
        const external = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("SELECT contribution FROM dbo.disclosure_external_parties WHERE disclosureId=@id");
        (0, stateMachine_1.assertDisclosureCanSubmit)(inventors.recordset, external.recordset);
        const updated = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("UPDATE dbo.disclosures SET status='SUBMITTED',submittedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id");
        disclosure = updated.recordset[0];
        const now = new Date();
        await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).input("now", pool_1.sql.DateTime2, now)
            .input("reminder", pool_1.sql.DateTime2, (0, assignment_1.addBusinessDays)(now, 2)).input("escalate", pool_1.sql.DateTime2, (0, assignment_1.addBusinessDays)(now, 5))
            .query(`UPDATE dbo.disclosure_assignments SET managerId=NULL,assignedBy=NULL,assignedAt=NULL,acceptedAt=NULL,
        cycleStartedAt=@now,nextReminderAt=@reminder,escalateAt=@escalate,escalatedAt=NULL WHERE disclosureId=@id;
        IF @@ROWCOUNT=0 INSERT dbo.disclosure_assignments(disclosureId,cycleStartedAt,nextReminderAt,escalateAt)
        VALUES(@id,@now,@reminder,@escalate)`);
        const managers = await (0, assignment_1.roleRecipients)(transaction, "MANAGER_IP");
        if (!managers.length)
            console.error("No active IP manager available for disclosure submission notification", { disclosureId: id });
        const submissionKey = `DISCLOSURE_SUBMITTED:${id}:${new Date(disclosure.submittedAt).toISOString()}`;
        await (0, assignment_1.assignmentNotification)(transaction, managers, "Disclosure submitted", `Disclosure ${id} is ready for IP management review and assignment.`, id, submissionKey);
        const participants = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("SELECT i.userId FROM dbo.disclosure_inventors i JOIN dbo.users u ON u.id=i.userId AND u.isActive=1 WHERE i.disclosureId=@id AND i.userId IS NOT NULL");
        const confirmationRecipients = [...new Set([disclosure.createdBy, ...participants.recordset.map((row) => row.userId)])]
            .filter((userId) => !managers.includes(userId));
        await (0, assignment_1.assignmentNotification)(transaction, confirmationRecipients, "Disclosure submission confirmation",
            `Disclosure ${id} was successfully submitted. Sign in to the ARC IP Portal to follow its progress.`, id,
            `DISCLOSURE_SUBMISSION_CONFIRMATION:${id}:${new Date(disclosure.submittedAt).toISOString()}`);
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "disclosure.submit", "disclosure", id);
    res.json({ disclosure });
}));
router.get("/:id/submit", (0, middleware_1.requireRoles)("USER", ...recordAccess_1.recordReaderRoles, "PATENT_ATTORNEY"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("SELECT id,status,createdBy FROM dbo.disclosures WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
    if ((0, types_1.hasRole)(req.user, "USER") && req.user.roles.length === 1 && result.recordset[0].createdBy !== req.user.id) {
        const membership = await (0, query_1.query)("SELECT 1 FROM dbo.disclosure_inventors WHERE disclosureId=@id AND userId=@userId", (request) => request.input("id", pool_1.sql.Int, id).input("userId", pool_1.sql.Int, req.user.id));
        if (!membership.recordset[0])
            throw new errors_1.HttpError(403, "You do not have access to this disclosure", "forbidden");
    }
    res.json({ id, status: result.recordset[0].status });
}));
router.post("/:id/status", (0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const { status } = (0, validation_1.parseBody)(zod_1.z.object({ status: zod_1.z.enum(["DRAFT", "UNDER_REVIEW", "APPROVED", "REJECTED", "CLOSED"]) }), req.body);
    const current = await (0, query_1.query)("SELECT status FROM dbo.disclosures WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!current.recordset[0])
        throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
    (0, stateMachine_1.assertDisclosureTransition)(current.recordset[0].status, status);
    const result = await (0, query_1.query)("UPDATE dbo.disclosures SET status=@status,updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id).input("status", pool_1.sql.NVarChar(30), status));
    await (0, audit_1.auditMutation)(req.user, "disclosure.status.update", "disclosure", id, { status });
    res.json({ disclosure: result.recordset[0] });
}));
exports.default = router;
