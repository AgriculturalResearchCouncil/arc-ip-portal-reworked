"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const asyncHandler_1 = require("../asyncHandler");
const middleware_1 = require("../auth/middleware");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const errors_1 = require("../errors");
const validation_1 = require("../validation");
const recordAccess_1 = require("../recordAccess");
const router = (0, express_1.Router)();
router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});
router.use((0, middleware_1.requireRoles)(...recordAccess_1.recordReaderRoles));
router.get("/", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const { page, pageSize, search, source, recordType, status } = (0, validation_1.parseBody)(zod_1.z.object({
        page: zod_1.z.coerce.number().int().min(1).max(21474836).default(1),
        pageSize: zod_1.z.coerce.number().int().min(1).max(100).default(50),
        search: zod_1.z.string().trim().max(100).default(""),
        source: zod_1.z.enum(["ALL", "LEGACY", "NATIVE"]).default("ALL"),
        recordType: zod_1.z.string().trim().max(30).default(""),
        status: zod_1.z.string().trim().max(30).default("")
    }), req.query);
    const pattern = search ? `%${search.replace(/[\\%_\[]/g, "\\$&")}%` : null;
    const typeFilter = recordType || null;
    const statusFilter = status || null;
    const result = await (0, query_1.query)(`;WITH unified AS (
       SELECT
         'legacy:' + LOWER(CONVERT(VARCHAR(36), ip_record_id)) AS recordId,
         'LEGACY' AS source,
         LOWER(CONVERT(VARCHAR(36), ip_record_id)) AS sourceRecordId,
         record_type AS recordType,
         title,
         description,
         status,
         LOWER(CONVERT(VARCHAR(36), institute_id)) AS instituteId,
         LOWER(CONVERT(VARCHAR(36), owner_id)) AS ownerId,
         e.assetNumber,
         e.filedAt,
         e.grantedAt,
         e.expiryDate,
         e.instituteName,
         e.disclosureTitle,
         e.protectionMechanismName,
         e.jurisdictionName,
         e.confidentialityLevel,
         e.migrationSource,
         e.assessmentStatus,
         e.assignmentStatus,
         created_at AS createdAt,
         updated_at AS updatedAt
       FROM dbo.legacy_ip_assets
       LEFT JOIN dbo.legacy_asset_enrichment e ON e.ipRecordId=ip_record_id
       WHERE @source IN ('ALL','LEGACY')
       UNION ALL
       SELECT
         'native:' + CONVERT(VARCHAR(20), ar.id) AS recordId,
         'NATIVE' AS source,
         CONVERT(VARCHAR(20), ar.id) AS sourceRecordId,
         ar.assetType AS recordType,
         ar.assetName AS title,
         d.description AS description,
         ar.status AS status,
         CASE WHEN d.campusId IS NULL THEN NULL ELSE d.campusName END AS instituteId,
         CAST(d.createdBy AS VARCHAR(36)) AS ownerId,
         ar.assetNumber,
         ar.filedAt,
         ar.grantedAt,
         ar.expiryDate,
         d.campusName AS instituteName,
         d.title AS disclosureTitle,
         pm.name AS protectionMechanismName,
         j.name AS jurisdictionName,
         NULL AS confidentialityLevel,
         'Portal workflow' AS migrationSource,
         COALESCE(a.status,'NOT_RECORDED') AS assessmentStatus,
         NULL AS assignmentStatus,
         ar.createdAt,
         ar.updatedAt
       FROM dbo.asset_register ar
       JOIN dbo.disclosures d ON d.id=ar.disclosureId
       LEFT JOIN dbo.ProtectionMechanisms pm ON pm.id=ar.protectionMechanismId
       LEFT JOIN dbo.Jurisdictions j ON j.id=ar.jurisdictionId
       OUTER APPLY (SELECT TOP 1 status FROM dbo.assessments WHERE disclosureId=d.id ORDER BY createdAt DESC) a
       WHERE @source IN ('ALL','NATIVE')
     )
     SELECT CAST(COUNT_BIG(*) AS INT) AS total
     FROM unified
     WHERE (@pattern IS NULL OR 
            title LIKE @pattern ESCAPE '\\' OR 
            description LIKE @pattern ESCAPE '\\' OR 
            recordType LIKE @pattern ESCAPE '\\' OR 
            status LIKE @pattern ESCAPE '\\' OR 
            COALESCE(assetNumber,'') LIKE @pattern ESCAPE '\\' OR
            COALESCE(instituteName,'') LIKE @pattern ESCAPE '\\' OR
            COALESCE(disclosureTitle,'') LIKE @pattern ESCAPE '\\' OR
            COALESCE(protectionMechanismName,'') LIKE @pattern ESCAPE '\\' OR
            COALESCE(jurisdictionName,'') LIKE @pattern ESCAPE '\\')
       AND (@typeFilter IS NULL OR recordType=@typeFilter)
       AND (@statusFilter IS NULL OR status=@statusFilter);
     ;WITH unified AS (
       SELECT
         'legacy:' + LOWER(CONVERT(VARCHAR(36), ip_record_id)) AS recordId,
         'LEGACY' AS source,
         LOWER(CONVERT(VARCHAR(36), ip_record_id)) AS sourceRecordId,
         record_type AS recordType,title,description,status,
         LOWER(CONVERT(VARCHAR(36), institute_id)) AS instituteId,
         LOWER(CONVERT(VARCHAR(36), owner_id)) AS ownerId,
           e.assetNumber,e.filedAt,e.grantedAt,e.expiryDate,
           e.instituteName,e.disclosureTitle,e.protectionMechanismName,e.jurisdictionName,
           e.confidentialityLevel,e.migrationSource,e.assessmentStatus,e.assignmentStatus,
         created_at AS createdAt,updated_at AS updatedAt
       FROM dbo.legacy_ip_assets
         LEFT JOIN dbo.legacy_asset_enrichment e ON e.ipRecordId=ip_record_id
       WHERE @source IN ('ALL','LEGACY')
       UNION ALL
       SELECT
         'native:' + CONVERT(VARCHAR(20), ar.id) AS recordId,
         'NATIVE' AS source,
         CONVERT(VARCHAR(20), ar.id) AS sourceRecordId,
         ar.assetType AS recordType,ar.assetName AS title,d.description AS description,ar.status AS status,
         CASE WHEN d.campusId IS NULL THEN NULL ELSE d.campusName END AS instituteId,
         CAST(d.createdBy AS VARCHAR(36)) AS ownerId,
         ar.assetNumber,ar.filedAt,ar.grantedAt,ar.expiryDate,
         d.campusName AS instituteName,d.title AS disclosureTitle,
         pm.name AS protectionMechanismName,j.name AS jurisdictionName,
         NULL AS confidentialityLevel,'Portal workflow' AS migrationSource,
         COALESCE(a.status,'NOT_RECORDED') AS assessmentStatus,NULL AS assignmentStatus,
         ar.createdAt,ar.updatedAt
       FROM dbo.asset_register ar
       JOIN dbo.disclosures d ON d.id=ar.disclosureId
       LEFT JOIN dbo.ProtectionMechanisms pm ON pm.id=ar.protectionMechanismId
       LEFT JOIN dbo.Jurisdictions j ON j.id=ar.jurisdictionId
       OUTER APPLY (SELECT TOP 1 status FROM dbo.assessments WHERE disclosureId=d.id ORDER BY createdAt DESC) a
       WHERE @source IN ('ALL','NATIVE')
     )
     SELECT recordId,source,sourceRecordId,recordType,title,status,assetNumber,filedAt,grantedAt,expiryDate,
       instituteId,ownerId,createdAt,updatedAt
     FROM unified
     WHERE (@pattern IS NULL OR 
            title LIKE @pattern ESCAPE '\\' OR 
            description LIKE @pattern ESCAPE '\\' OR 
            recordType LIKE @pattern ESCAPE '\\' OR 
            status LIKE @pattern ESCAPE '\\' OR 
            COALESCE(assetNumber,'') LIKE @pattern ESCAPE '\\' OR
            COALESCE(instituteName,'') LIKE @pattern ESCAPE '\\' OR
            COALESCE(disclosureTitle,'') LIKE @pattern ESCAPE '\\' OR
            COALESCE(protectionMechanismName,'') LIKE @pattern ESCAPE '\\' OR
            COALESCE(jurisdictionName,'') LIKE @pattern ESCAPE '\\')
       AND (@typeFilter IS NULL OR recordType=@typeFilter)
       AND (@statusFilter IS NULL OR status=@statusFilter)
     ORDER BY title,recordId OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY`, (request) => request.input("pattern", pool_1.sql.NVarChar(202), pattern)
        .input("source", pool_1.sql.NVarChar(10), source)
        .input("typeFilter", pool_1.sql.NVarChar(30), typeFilter)
        .input("statusFilter", pool_1.sql.NVarChar(30), statusFilter)
        .input("offset", pool_1.sql.Int, (page - 1) * pageSize).input("pageSize", pool_1.sql.Int, pageSize));
    const total = result.recordsets[0][0]?.total;
    if (typeof total !== "number")
        throw new Error("Legacy asset count was not returned");
    res.json({
        items: result.recordsets[1], page, pageSize, total, hasMore: page * pageSize < total
    });
}));
router.get("/:id", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(zod_1.z.string().trim().min(1).max(100), req.params.id);
    if (id.startsWith("native:")) {
        const nativeId = (0, validation_1.parseBody)(zod_1.z.coerce.number().int().positive(), id.slice("native:".length));
        const result = await (0, query_1.query)(`SELECT ar.id AS sourceRecordId,CONVERT(VARCHAR(20),ar.id) AS recordId,
      'NATIVE' AS source,ar.assetType AS recordType,ar.assetName AS title,
      d.description AS description,ar.status,ar.assetNumber,
      ar.filedAt,ar.grantedAt,ar.expiryDate,
      d.campusName AS instituteName,d.title AS disclosureTitle,
      pm.name AS protectionMechanismName,j.name AS jurisdictionName,
      NULL AS confidentialityLevel,'Portal workflow' AS migrationSource,
      COALESCE(a.status,'NOT_RECORDED') AS assessmentStatus,NULL AS assignmentStatus,
      ar.createdAt,ar.updatedAt
     FROM dbo.asset_register ar
     JOIN dbo.disclosures d ON d.id=ar.disclosureId
     LEFT JOIN dbo.ProtectionMechanisms pm ON pm.id=ar.protectionMechanismId
     LEFT JOIN dbo.Jurisdictions j ON j.id=ar.jurisdictionId
     OUTER APPLY (SELECT TOP 1 status FROM dbo.assessments WHERE disclosureId=d.id ORDER BY createdAt DESC) a
     WHERE ar.id=@id`, (request) => request.input("id", pool_1.sql.Int, nativeId));
        if (!result.recordset[0])
            throw new errors_1.HttpError(404, "IP asset not found", "not_found");
        res.json({ asset: { ...result.recordset[0], recordId: `native:${nativeId}` } });
        return;
    }
    if (!id.startsWith("legacy:"))
        throw new errors_1.HttpError(400, "Invalid unified asset record ID", "validation_error");
    const legacyId = (0, validation_1.parseBody)(zod_1.z.string().regex(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i), id.slice("legacy:".length));
    const result = await (0, query_1.query)(`SELECT r.ip_record_id AS sourceId,r.record_type AS recordType,r.title,r.description,
       r.status,e.assetNumber,e.filedAt,e.grantedAt,e.expiryDate,
       e.instituteName,e.disclosureTitle,e.protectionMechanismName,e.jurisdictionName,
       r.confidentiality_level AS confidentialityLevel,r.migration_source AS migrationSource,
       r.created_at AS createdAt,r.updated_at AS updatedAt,
       e.assessmentStatus,e.assignmentStatus,e.commercialisationStatus
     FROM dbo.legacy_ip_assets r
     LEFT JOIN dbo.legacy_asset_enrichment e ON e.ipRecordId=r.ip_record_id
     WHERE r.ip_record_id=@id`, (request) => request.input("id", pool_1.sql.UniqueIdentifier, legacyId));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "IP asset not found", "not_found");
    res.json({ asset: { ...result.recordset[0], recordId: id, source: "LEGACY" } });
}));
exports.default = router;
