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
const storage_1 = require("../documents/storage");
const upload_1 = require("../middleware/upload");
const validation_1 = require("../validation");
const recordAccess_1 = require("../recordAccess");
const router = (0, express_1.Router)();
const uploaderRoles = ["USER", "MANAGER_IP", "IP_OFFICER", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"];
const documentOwnRecordPredicate = `EXISTS(
  SELECT 1 FROM dbo.disclosures disclosure
  WHERE disclosure.id=COALESCE(d.disclosureId,
    (SELECT assessment.disclosureId FROM dbo.assessments assessment WHERE assessment.id=d.assessmentId),
    (SELECT patentCase.disclosureId FROM dbo.patent_cases patentCase WHERE patentCase.id=d.patentCaseId))
    AND (disclosure.createdBy=@userId OR EXISTS(
      SELECT 1 FROM dbo.disclosure_inventors inventor
      WHERE inventor.disclosureId=disclosure.id AND inventor.userId=@userId
    ))
)`;
const documentAssignedRecordPredicate = `EXISTS(
  SELECT 1 FROM dbo.disclosures disclosure
  JOIN dbo.disclosure_officer_assignments officerAssignment ON officerAssignment.disclosureId=disclosure.id
  WHERE disclosure.id=COALESCE(d.disclosureId,
    (SELECT assessment.disclosureId FROM dbo.assessments assessment WHERE assessment.id=d.assessmentId),
    (SELECT patentCase.disclosureId FROM dbo.patent_cases patentCase WHERE patentCase.id=d.patentCaseId))
    AND officerAssignment.officerId=@userId
    AND EXISTS(SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
      WHERE ur.userId=@userId AND r.name='IP_OFFICER')
)`;
const documentAccessPredicate = `(d.uploadedBy=@userId OR @privileged=1 OR ((${documentOwnRecordPredicate} OR ${documentAssignedRecordPredicate})
  AND NOT EXISTS(SELECT 1 FROM dbo.patent_assessments restrictedReport
    WHERE restrictedReport.searchReportDocumentId=d.id AND restrictedReport.searchReportVisibleToDiscloser=0)))`;
function bindDocumentAccess(request, user) {
    const privileged = (0, recordAccess_1.canReadAllRecords)(user) || user.roles.includes("PATENT_ATTORNEY");
    return request.input("userId", pool_1.sql.Int, user.id).input("privileged", pool_1.sql.Bit, privileged);
}
async function availableParents(user, parent) {
    const canAssess = user.roles.some((role) => ["ADMIN", "MANAGER_IP", "SENIOR_MANAGER"].includes(role));
    const canPatent = user.roles.some((role) => ["ADMIN", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY"].includes(role));
    const kind = parent?.disclosureId !== undefined ? "disclosure"
        : parent?.assessmentId !== undefined ? "assessment"
            : parent?.patentCaseId !== undefined ? "patentCase" : null;
    const id = parent?.disclosureId ?? parent?.assessmentId ?? parent?.patentCaseId ?? null;
    const result = await (0, query_1.query)(`SELECT kind,id,label FROM (
       SELECT 'disclosure' AS kind,d.id,d.title AS label
       FROM dbo.disclosures d
       WHERE (@canPatent=1 OR d.createdBy=@userId OR EXISTS(
         SELECT 1 FROM dbo.disclosure_inventors i WHERE i.disclosureId=d.id AND i.userId=@userId
       ) OR EXISTS(
         SELECT 1 FROM dbo.disclosure_officer_assignments oa
         WHERE oa.disclosureId=d.id AND oa.officerId=@userId
           AND EXISTS(SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
             WHERE ur.userId=@userId AND r.name='IP_OFFICER')
       ))
       UNION ALL
       SELECT 'assessment',a.id,d.title
       FROM dbo.assessments a JOIN dbo.disclosures d ON d.id=a.disclosureId WHERE @canAssess=1
       UNION ALL
       SELECT 'patentCase',c.id,c.title FROM dbo.patent_cases c WHERE @canPatent=1
     ) parents
     WHERE (@kind IS NULL OR (kind=@kind AND id=@id))
     ORDER BY kind,label,id`, (request) => request.input("userId", pool_1.sql.Int, user.id)
        .input("canAssess", pool_1.sql.Bit, canAssess).input("canPatent", pool_1.sql.Bit, canPatent)
        .input("kind", pool_1.sql.VarChar(20), kind).input("id", pool_1.sql.Int, id));
    return result.recordset;
}
router.get("/parents", (0, middleware_1.requireRoles)(...uploaderRoles), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    res.json(await availableParents(req.user));
}));
router.get("/", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const { scope } = (0, validation_1.parseBody)(zod_1.z.object({ scope: zod_1.z.enum(["mine"]).optional() }), req.query);
    const result = await (0, query_1.query)(`SELECT d.id,d.disclosureId,d.assessmentId,d.patentCaseId,d.uploadedBy,u.displayName AS uploadedByName,d.fileName,d.description,d.mimeType,d.fileSize,d.createdAt
    FROM dbo.documents d JOIN dbo.users u ON u.id=d.uploadedBy WHERE ${documentAccessPredicate}
    AND (@mine=0 OR ${documentOwnRecordPredicate}) ORDER BY d.createdAt DESC`, (request) => bindDocumentAccess(request, req.user).input("mine", pool_1.sql.Bit, scope === "mine"));
    res.json(result.recordset);
}));
router.get("/:id", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT d.id,d.disclosureId,d.assessmentId,d.patentCaseId,d.uploadedBy,u.displayName AS uploadedByName,d.fileName,d.description,d.mimeType,d.fileSize,d.createdAt,
      CASE WHEN ${documentAccessPredicate} THEN 1 ELSE 0 END AS canRead
     FROM dbo.documents d JOIN dbo.users u ON u.id=d.uploadedBy WHERE d.id=@id`, (request) => bindDocumentAccess(request.input("id", pool_1.sql.Int, id), req.user));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Document not found", "not_found");
    if (!result.recordset[0].canRead)
        throw new errors_1.HttpError(403, "You do not have access to this document", "forbidden");
    res.json(result.recordset[0]);
}));
router.post("/", (0, middleware_1.requireRoles)(...uploaderRoles), upload_1.upload.single("file"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const file = req.file;
    if (!file)
        throw new errors_1.HttpError(400, "A document file is required", "validation_error");
    const fields = (0, validation_1.parseBody)(zod_1.z.object({
        disclosureId: validation_1.idSchema.optional(),
        disclosureFormId: validation_1.idSchema.optional(),
        assessmentId: validation_1.idSchema.optional(),
        assessmentReportId: validation_1.idSchema.optional(),
        patentCaseId: validation_1.idSchema.optional()
    }).refine((value) => [value.disclosureId, value.disclosureFormId, value.assessmentId, value.assessmentReportId, value.patentCaseId]
        .filter((item) => item !== undefined).length === 1, "Specify exactly one document parent"), req.body);
    const parent = {
        disclosureId: fields.disclosureId ?? fields.disclosureFormId,
        assessmentId: fields.assessmentId ?? fields.assessmentReportId,
        patentCaseId: fields.patentCaseId
    };
    if (!(await availableParents(req.user, parent)).length) {
        throw new errors_1.HttpError(404, "The selected record was not found or you do not have access to it", "not_found");
    }
    const description = (0, storage_1.parseDocumentDescription)(req.body);
    const document = await (0, storage_1.storeDocument)(file, req.user.id, parent, description);
    await (0, audit_1.auditMutation)(req.user, "document.upload", "document", document.id, { fileName: document.fileName, mimeType: document.mimeType, fileSize: document.fileSize });
    res.status(201).json({ document });
}));
async function download(req, res) {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT d.fileName,d.mimeType,d.fileData,d.storagePath,CASE WHEN ${documentAccessPredicate} THEN 1 ELSE 0 END AS canRead
     FROM dbo.documents d WHERE d.id=@id`, (request) => bindDocumentAccess(request.input("id", pool_1.sql.Int, id), req.user));
    const document = result.recordset[0];
    if (!document)
        throw new errors_1.HttpError(404, "Document not found", "not_found");
    if (!document.canRead)
        throw new errors_1.HttpError(403, "You do not have access to this document", "forbidden");
    const data = await (0, storage_1.readDocument)(document.fileData, document.storagePath);
    res.type(document.mimeType).attachment(document.fileName).send(data);
}
router.get("/:id/download", (0, asyncHandler_1.asyncHandler)(download));
router.get("/:id/view", (0, asyncHandler_1.asyncHandler)(download));
router.delete("/:id", (0, middleware_1.requireRoles)("PATENT_ATTORNEY", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const old = await (0, query_1.query)("SELECT storagePath FROM dbo.documents WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    if (!old.recordset[0])
        throw new errors_1.HttpError(404, "Document not found", "not_found");
    await (0, storage_1.removeDocumentFile)(old.recordset[0].storagePath);
    await (0, query_1.query)("DELETE dbo.documents WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    await (0, audit_1.auditMutation)(req.user, "document.delete", "document", id);
    res.status(204).end();
}));
exports.default = router;
