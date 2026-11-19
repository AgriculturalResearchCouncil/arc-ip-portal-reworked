import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { auditMutation } from "../audit";
import { asyncHandler } from "../asyncHandler";
import { requireRoles } from "../auth/middleware";
import { query } from "../db/query";
import { sql } from "../db/pool";
import { HttpError } from "../errors";
import { parseDocumentDescription, readDocument, removeDocumentFile, storeDocument, type DocumentParent } from "../documents/storage";
import { upload } from "../middleware/upload";
import { parseBody, idSchema } from "../validation";
import type { AuthenticatedUser } from "../types";
import type { Request as SqlRequest } from "mssql";

const router = Router();
const uploaderRoles = ["USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"];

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
const documentAccessPredicate = `(d.uploadedBy=@userId OR @privileged=1 OR ${documentOwnRecordPredicate})`;

function bindDocumentAccess(request: SqlRequest, user: AuthenticatedUser) {
  const privileged = user.roles.some((role) => ["ADMIN", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY"].includes(role));
  return request.input("userId", sql.Int, user.id).input("privileged", sql.Bit, privileged);
}

interface DocumentParentOption {
  kind: "disclosure" | "assessment" | "patentCase";
  id: number;
  label: string;
}

async function availableParents(user: AuthenticatedUser, parent?: DocumentParent): Promise<DocumentParentOption[]> {
  const canAssess = user.roles.some((role) => ["ADMIN", "MANAGER_IP", "SENIOR_MANAGER"].includes(role));
  const canPatent = user.roles.some((role) => ["ADMIN", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY"].includes(role));
  const kind = parent?.disclosureId !== undefined ? "disclosure"
    : parent?.assessmentId !== undefined ? "assessment"
      : parent?.patentCaseId !== undefined ? "patentCase" : null;
  const id = parent?.disclosureId ?? parent?.assessmentId ?? parent?.patentCaseId ?? null;
  const result = await query<DocumentParentOption>(
    `SELECT kind,id,label FROM (
       SELECT 'disclosure' AS kind,d.id,d.title AS label
       FROM dbo.disclosures d
       WHERE (@canPatent=1 OR d.createdBy=@userId OR EXISTS(
         SELECT 1 FROM dbo.disclosure_inventors i WHERE i.disclosureId=d.id AND i.userId=@userId
       ))
       UNION ALL
       SELECT 'assessment',a.id,d.title
       FROM dbo.assessments a JOIN dbo.disclosures d ON d.id=a.disclosureId WHERE @canAssess=1
       UNION ALL
       SELECT 'patentCase',c.id,c.title FROM dbo.patent_cases c WHERE @canPatent=1
     ) parents
     WHERE (@kind IS NULL OR (kind=@kind AND id=@id))
     ORDER BY kind,label,id`,
    (request) => request.input("userId", sql.Int, user.id)
      .input("canAssess", sql.Bit, canAssess).input("canPatent", sql.Bit, canPatent)
      .input("kind", sql.VarChar(20), kind).input("id", sql.Int, id));
  return result.recordset;
}

router.get("/parents", requireRoles(...uploaderRoles), asyncHandler(async (req, res) => {
  res.json(await availableParents(req.user!));
}));

router.get("/", asyncHandler(async (req, res) => {
  const { scope } = parseBody(z.object({ scope: z.enum(["mine"]).optional() }), req.query);
  const result = await query(`SELECT d.id,d.disclosureId,d.assessmentId,d.patentCaseId,d.uploadedBy,u.displayName AS uploadedByName,d.fileName,d.description,d.mimeType,d.fileSize,d.createdAt
    FROM dbo.documents d JOIN dbo.users u ON u.id=d.uploadedBy WHERE ${documentAccessPredicate}
    AND (@mine=0 OR ${documentOwnRecordPredicate}) ORDER BY d.createdAt DESC`,
  (request) => bindDocumentAccess(request, req.user!).input("mine", sql.Bit, scope === "mine"));
  res.json(result.recordset);
}));

router.get("/:id", asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query(
    `SELECT d.id,d.disclosureId,d.assessmentId,d.patentCaseId,d.uploadedBy,u.displayName AS uploadedByName,d.fileName,d.description,d.mimeType,d.fileSize,d.createdAt,
      CASE WHEN ${documentAccessPredicate} THEN 1 ELSE 0 END AS canRead
     FROM dbo.documents d JOIN dbo.users u ON u.id=d.uploadedBy WHERE d.id=@id`,
    (request) => bindDocumentAccess(request.input("id", sql.Int, id), req.user!));
  if (!result.recordset[0]) throw new HttpError(404, "Document not found", "not_found");
  if (!(result.recordset[0] as { canRead: boolean }).canRead) throw new HttpError(403, "You do not have access to this document", "forbidden");
  res.json(result.recordset[0]);
}));

router.post("/", requireRoles(...uploaderRoles), upload.single("file"), asyncHandler(async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, "A document file is required", "validation_error");
  const fields = parseBody(z.object({
    disclosureId: idSchema.optional(),
    disclosureFormId: idSchema.optional(),
    assessmentId: idSchema.optional(),
    assessmentReportId: idSchema.optional(),
    patentCaseId: idSchema.optional()
  }).refine((value) => [value.disclosureId, value.disclosureFormId, value.assessmentId, value.assessmentReportId, value.patentCaseId]
    .filter((item) => item !== undefined).length === 1, "Specify exactly one document parent"), req.body);
  const parent = {
    disclosureId: fields.disclosureId ?? fields.disclosureFormId,
    assessmentId: fields.assessmentId ?? fields.assessmentReportId,
    patentCaseId: fields.patentCaseId
  };
  if (!(await availableParents(req.user!, parent)).length) {
    throw new HttpError(404, "The selected record was not found or you do not have access to it", "not_found");
  }
  const description = parseDocumentDescription(req.body);
  const document = await storeDocument(file, req.user!.id, parent, description);
  await auditMutation(req.user!, "document.upload", "document", document.id, { fileName: document.fileName, mimeType: document.mimeType, fileSize: document.fileSize });
  res.status(201).json({ document });
}));

async function download(req: Request, res: Response): Promise<void> {
  const id = parseBody(idSchema, req.params.id);
  const result = await query<{ fileName: string; mimeType: string; fileData: Buffer | null; storagePath: string | null; canRead: boolean }>(
    `SELECT d.fileName,d.mimeType,d.fileData,d.storagePath,CASE WHEN ${documentAccessPredicate} THEN 1 ELSE 0 END AS canRead
     FROM dbo.documents d WHERE d.id=@id`,
    (request) => bindDocumentAccess(request.input("id", sql.Int, id), req.user!));
  const document = result.recordset[0];
  if (!document) throw new HttpError(404, "Document not found", "not_found");
  if (!document.canRead) throw new HttpError(403, "You do not have access to this document", "forbidden");
  const data = await readDocument(document.fileData, document.storagePath);
  res.type(document.mimeType).attachment(document.fileName).send(data);
}

router.get("/:id/download", asyncHandler(download));
router.get("/:id/view", asyncHandler(download));

router.delete("/:id", requireRoles("PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const old = await query<{ storagePath: string | null }>("SELECT storagePath FROM dbo.documents WHERE id=@id",
    (request) => request.input("id", sql.Int, id));
  if (!old.recordset[0]) throw new HttpError(404, "Document not found", "not_found");
  await removeDocumentFile(old.recordset[0].storagePath);
  await query("DELETE dbo.documents WHERE id=@id", (request) => request.input("id", sql.Int, id));
  await auditMutation(req.user!, "document.delete", "document", id);
  res.status(204).end();
}));

export default router;
