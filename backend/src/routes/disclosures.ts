import { Router } from "express";
import { z } from "zod";
import { auditMutation } from "../audit";
import { asyncHandler } from "../asyncHandler";
import { requireRoles } from "../auth/middleware";
import { query } from "../db/query";
import { getPool, sql } from "../db/pool";
import { HttpError } from "../errors";
import { assertDisclosureCanSubmit, assertDisclosureTransition, type DisclosureStatus } from "../workflow/stateMachine";
import { parseBody, nonEmptyString, idSchema } from "../validation";
import { parseDocumentDescription, storeDocument } from "../documents/storage";
import { upload } from "../middleware/upload";
import { hasRole } from "../types";
import { addBusinessDays, assignmentNotification, roleRecipients } from "../workflow/assignment";
import { arcAuthClient } from "../auth/arcAuthClient";

const router = Router();

const contributionSchema = z.number().min(0).max(100)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, "Use at most two decimal places");

async function addContributor<T>(
  disclosureId: number, userId: number, isAdmin: boolean, contribution: number,
  insert: (transaction: sql.Transaction) => Promise<T>
): Promise<T> {
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const parent = await new sql.Request(transaction).input("id", sql.Int, disclosureId)
      .query<{ status: string; createdBy: number }>("SELECT status,createdBy FROM dbo.disclosures WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
    if (!parent.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
    if (parent.recordset[0].createdBy !== userId && !isAdmin) throw new HttpError(403, "Only the creator or an administrator may add contributors", "forbidden");
    if (parent.recordset[0].status !== "DRAFT") throw new HttpError(409, "Contributors may only be added to a draft", "workflow_conflict");
    const total = await new sql.Request(transaction).input("id", sql.Int, disclosureId)
      .query<{ total: number }>(`SELECT
        COALESCE((SELECT SUM(contribution) FROM dbo.disclosure_inventors WHERE disclosureId=@id),0) +
        COALESCE((SELECT SUM(contribution) FROM dbo.disclosure_external_parties WHERE disclosureId=@id),0) AS total`);
    if (Math.round(total.recordset[0].total * 100) + Math.round(contribution * 100) > 10000) {
      throw new HttpError(409, "Inventor and external party contributions cannot exceed 100%", "workflow_conflict");
    }
    const result = await insert(transaction);
    await transaction.commit();
    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

const technicalDetailsSchema = z.object({
  priorArtDescription: z.string().max(10000).optional(),
  purposeOfInvention: z.string().max(10000).optional(),
  inventionDescription: z.string().max(20000).optional(),
  examples: z.string().max(10000).optional(),
  drawingsDiagrams: z.string().max(10000).optional(),
  marketSize: z.string().max(4000).optional(),
  potentialUsers: z.string().max(6000).optional(),
  furtherWork: z.string().max(10000).optional(),
  priorDisclosure: z.string().max(6000).optional(),
  plannedDisclosure: z.string().max(6000).optional(),
  publicUseOrSale: z.string().max(6000).optional(),
  relatedDevelopments: z.string().max(6000).optional(),
  otherResearchSupport: z.string().max(6000).optional(),
  relevantAgreements: z.string().max(6000).optional()
});

router.get("/", asyncHandler(async (req, res) => {
  const canReadAll = !hasRole(req.user!, "USER") || req.user!.roles.length > 1;
  const result = await query(
    `SELECT d.*,u.displayName AS createdByName,pm.name AS requestedProtectionMechanismName,pm.code AS requestedProtectionMechanismCode
     FROM dbo.disclosures d JOIN dbo.users u ON u.id=d.createdBy
     LEFT JOIN dbo.ProtectionMechanisms pm ON pm.id=d.requestedProtectionMechanismId
     WHERE @canReadAll=1 OR d.createdBy=@userId OR EXISTS(
       SELECT 1 FROM dbo.disclosure_inventors i WHERE i.disclosureId=d.id AND i.userId=@userId
     ) ORDER BY d.createdAt DESC`,
    (request) => request.input("canReadAll", sql.Bit, canReadAll).input("userId", sql.Int, req.user!.id));
  res.json(result.recordset);
}));

router.post("/", requireRoles("USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const body = parseBody(z.object({
    title: nonEmptyString.max(250).optional(),
    abstract: z.string().max(4000).optional(),
    description: z.string().max(4000).optional(),
    date: z.preprocess((value) => value === "" ? undefined : value, z.coerce.date().optional()),
    campusId: z.preprocess((value) => value === "" ? undefined : value, z.coerce.number().int().positive().optional()),
    seniorResearchManagerId: z.preprocess((value) => value === "" ? undefined : value, z.coerce.number().int().positive().optional()),
    campusName: z.string().max(250).optional(),
    seniorResearchManagerName: z.string().max(250).optional(),
    declarationDate: z.preprocess((value) => value === "" ? undefined : value, z.coerce.date().optional()),
    declarationPlace: z.string().max(250).optional(),
    declarationConfirmed: z.boolean().optional(),
    projectName: nonEmptyString.max(250).optional(),
    projectCode: z.string().max(100).optional(),
    broadDescription: z.string().max(10000).optional(),
    summaryNewIP: z.string().max(4000).optional(),
    requestedProtectionMechanismId: idSchema.optional(),
    technicalDetails: technicalDetailsSchema.optional()
  }).refine((value) => Boolean(value.title || value.projectName), "Project name is required"), req.body);
  const title = body.title ?? body.projectName!;
  const abstract = body.summaryNewIP ?? body.abstract ?? "";
  const description = body.broadDescription ?? body.description ?? null;
  if (body.requestedProtectionMechanismId !== undefined) {
    const mechanism = await query("SELECT id FROM dbo.ProtectionMechanisms WHERE id=@id AND isActive=1",
      (request) => request.input("id", sql.Int, body.requestedProtectionMechanismId));
    if (!mechanism.recordset[0]) throw new HttpError(422, "Select an active protection type", "invalid_protection_mechanism");
  }
  const result = await query(
    "INSERT dbo.disclosures(title,abstract,description,disclosureDate,campusId,seniorResearchManagerId,projectName,projectCode,broadDescription,summaryNewIP,campusName,seniorResearchManagerName,declarationDate,declarationPlace,declarationConfirmed,technicalDetailsJson,requestedProtectionMechanismId,createdBy,status) OUTPUT inserted.* VALUES(@title,@abstract,@description,@date,@campusId,@managerId,@projectName,@projectCode,@broadDescription,@summaryNewIP,@campusName,@managerName,@declarationDate,@declarationPlace,@declarationConfirmed,@technicalDetailsJson,@requestedProtectionMechanismId,@userId,'DRAFT')",
    (request) => request.input("title", sql.NVarChar(250), title).input("abstract", sql.NVarChar(sql.MAX), abstract)
      .input("description", sql.NVarChar(sql.MAX), description).input("date", sql.Date, body.date ?? null)
      .input("campusId", sql.Int, body.campusId ?? null).input("managerId", sql.Int, body.seniorResearchManagerId ?? null)
      .input("projectName", sql.NVarChar(250), body.projectName ?? title).input("projectCode", sql.NVarChar(100), body.projectCode ?? null)
      .input("broadDescription", sql.NVarChar(sql.MAX), body.broadDescription ?? description)
      .input("summaryNewIP", sql.NVarChar(sql.MAX), body.summaryNewIP ?? abstract)
      .input("campusName", sql.NVarChar(250), body.campusName ?? null)
      .input("managerName", sql.NVarChar(250), body.seniorResearchManagerName ?? null)
      .input("declarationDate", sql.Date, body.declarationDate ?? null)
      .input("declarationPlace", sql.NVarChar(250), body.declarationPlace ?? null)
      .input("declarationConfirmed", sql.Bit, body.declarationConfirmed ?? false)
      .input("technicalDetailsJson", sql.NVarChar(sql.MAX), JSON.stringify(body.technicalDetails ?? {}))
      .input("requestedProtectionMechanismId", sql.Int, body.requestedProtectionMechanismId ?? null)
      .input("userId", sql.Int, req.user!.id)
  );
  const disclosure = result.recordset[0] as { id: number };
  await auditMutation(req.user!, "disclosure.create", "disclosure", disclosure.id);
  res.status(201).json({ disclosure });
}));

router.get("/:id", asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query<{ createdBy: number }>(`SELECT d.*,pm.name AS requestedProtectionMechanismName,pm.code AS requestedProtectionMechanismCode
    FROM dbo.disclosures d LEFT JOIN dbo.ProtectionMechanisms pm ON pm.id=d.requestedProtectionMechanismId WHERE d.id=@id`,
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
  if (hasRole(req.user!, "USER") && req.user!.roles.length === 1 && result.recordset[0].createdBy !== req.user!.id) {
    const inventor = await query("SELECT 1 FROM dbo.disclosure_inventors WHERE disclosureId=@id AND userId=@userId",
      (request) => request.input("id", sql.Int, id).input("userId", sql.Int, req.user!.id));
    if (!inventor.recordset[0]) throw new HttpError(403, "You do not have access to this disclosure", "forbidden");
  }
  const inventors = await query("SELECT i.id,i.userId,i.arcUsername,i.fullName,i.campusCompany,i.idPassport,i.nationality,u.email,u.displayName,i.contribution,i.signatureDate,i.signaturePlace,i.signedAt FROM dbo.disclosure_inventors i JOIN dbo.users u ON u.id=i.userId WHERE i.disclosureId=@id ORDER BY i.createdAt",
    (request) => request.input("id", sql.Int, id));
  const externalInventors = await query("SELECT id,userId,arcUsername,fullName,campusCompany,idPassport,nationality,contribution AS contributionPercent,signatureContentType,signatureDate,signaturePlace,signedAt FROM dbo.disclosure_inventors WHERE disclosureId=@id AND userId IS NULL ORDER BY createdAt",
    (request) => request.input("id", sql.Int, id));
  const externalParties = await query("SELECT id,fullName,company,capacity,idPassport,nationality,contribution AS contributionPercent FROM dbo.disclosure_external_parties WHERE disclosureId=@id ORDER BY id",
    (request) => request.input("id", sql.Int, id));
  res.json({ disclosure: result.recordset[0], inventors: [...inventors.recordset, ...externalInventors.recordset], externalParties: externalParties.recordset });
}));

router.get("/:id/inventors/:inventorId/signature", asyncHandler(async (req, res) => {
  const disclosureId = parseBody(idSchema, req.params.id);
  const inventorId = parseBody(idSchema, req.params.inventorId);
  const privileged = req.user!.roles.some((role) => ["MANAGER_IP", "SENIOR_MANAGER", "ADMIN"].includes(role));
  const result = await query<{ signatureData: Buffer | null; signatureContentType: string | null; signedAt: Date | null; canRead: boolean }>(
    `SELECT i.signatureData,i.signatureContentType,i.signedAt,
       CASE WHEN @privileged=1 OR d.createdBy=@userId OR EXISTS(
         SELECT 1 FROM dbo.disclosure_inventors member WHERE member.disclosureId=d.id AND member.userId=@userId
       ) THEN 1 ELSE 0 END AS canRead
     FROM dbo.disclosure_inventors i JOIN dbo.disclosures d ON d.id=i.disclosureId
     WHERE i.disclosureId=@disclosureId AND i.id=@inventorId`,
    (request) => request.input("disclosureId", sql.Int, disclosureId).input("inventorId", sql.Int, inventorId)
      .input("userId", sql.Int, req.user!.id).input("privileged", sql.Bit, privileged));
  const signature = result.recordset[0];
  if (!signature) throw new HttpError(404, "Inventor not found", "not_found");
  if (!signature.canRead) throw new HttpError(403, "You do not have access to this signature", "forbidden");
  if (!signature.signedAt || !signature.signatureData || !signature.signatureContentType) {
    throw new HttpError(404, "Signature image is not available", "not_found");
  }
  const isPng = signature.signatureContentType === "image/png"
    && signature.signatureData.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  const isJpeg = signature.signatureContentType === "image/jpeg"
    && signature.signatureData.subarray(0, 3).toString("hex") === "ffd8ff";
  if (!isPng && !isJpeg) throw new HttpError(415, "Signature image is invalid or unsupported", "unsupported_media_type");
  res.set("Cache-Control", "no-store").json({
    contentType: signature.signatureContentType,
    data: signature.signatureData.toString("base64")
  });
}));

router.get("/:id/assessments", requireRoles("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), asyncHandler(async (req, res) => {
  const disclosureId = parseBody(idSchema, req.params.id);
  const result = await query(`SELECT assessment.*,mechanism.name AS mechanismName
    FROM dbo.assessments assessment
    LEFT JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=assessment.protectionMechanismId
    WHERE assessment.disclosureId=@id ORDER BY assessment.createdAt DESC,assessment.id DESC`,
    (request) => request.input("id", sql.Int, disclosureId));
  res.json(result.recordset);
}));

router.post("/:id/assessments", requireRoles("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), asyncHandler(async (req, res) => {
  const disclosureId = parseBody(idSchema, req.params.id);
  const { protectionMechanismId } = parseBody(z.object({
    protectionMechanismId: idSchema
  }), req.body ?? {});
  const mechanism = await query("SELECT id FROM dbo.ProtectionMechanisms WHERE id=@id AND isActive=1",
    (request) => request.input("id", sql.Int, protectionMechanismId));
  if (!mechanism.recordset[0]) throw new HttpError(422, "Select an active protection mechanism", "invalid_protection_mechanism");
  const disclosure = await query<{ status: string }>("SELECT status FROM dbo.disclosures WHERE id=@id",
    (request) => request.input("id", sql.Int, disclosureId));
  if (!disclosure.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
  if (!["SUBMITTED", "UNDER_REVIEW"].includes(disclosure.recordset[0].status)) {
    throw new HttpError(409, "Submit the disclosure before creating an assessment", "workflow_conflict");
  }
  const result = await query("INSERT dbo.assessments(disclosureId,assessorId,protectionMechanismId) OUTPUT inserted.* VALUES(@disclosureId,@assessorId,@protectionMechanismId)",
    (request) => request.input("disclosureId", sql.Int, disclosureId).input("assessorId", sql.Int, req.user!.id)
      .input("protectionMechanismId", sql.Int, protectionMechanismId));
  const assessment = result.recordset[0] as { id: number };
  await auditMutation(req.user!, "assessment.create", "assessment", assessment.id, { disclosureId });
  res.status(201).json({ assessment });
}));

function signatureBytes(encoded: string): Buffer {
  const bytes = Buffer.from(encoded.replace(/\s+/g, ""), "base64");
  if (!bytes.length || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new HttpError(415, "Signature must be a PNG image", "unsupported_media_type");
  return bytes;
}

router.post("/:id/inventors", requireRoles("USER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), asyncHandler(async (req, res) => {
  const disclosureId = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({
    fullName: nonEmptyString.max(200),
    campusCompany: z.string().max(250).default(""),
    idPassport: z.string().trim().max(100).optional(),
    nationality: z.string().max(100).default(""),
    contributionPercent: contributionSchema,
    arcUsername: z.string().trim().min(2).max(100).optional(),
    signatureBase64: z.string().min(1).max(1024 * 1024).optional(),
    signatureContentType: z.literal("image/png").optional(),
    signatureDate: z.iso.date().optional(),
    signaturePlace: z.string().trim().min(1).max(250).optional()
  }).refine((value) => value.arcUsername
    ? !value.signatureBase64 && !value.signatureContentType && !value.signatureDate && !value.signaturePlace
    : Boolean(value.signatureBase64 && value.signatureContentType),
  "ARC inventors must sign in themselves; other inventors need a signature"), req.body);
  const bytes = body.signatureBase64 ? signatureBytes(body.signatureBase64) : null;
  const parent = await query<{ status: string; createdBy: number }>("SELECT status,createdBy FROM dbo.disclosures WHERE id=@id", (request) => request.input("id", sql.Int, disclosureId));
  if (!parent.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
  if (parent.recordset[0].createdBy !== req.user!.id && !hasRole(req.user!, "ADMIN")) {
    throw new HttpError(403, "Only the creator or an administrator may add inventors", "forbidden");
  }
  if (parent.recordset[0].status !== "DRAFT") throw new HttpError(409, "Inventors may only be added to a draft", "workflow_conflict");
  let name = body.fullName;
  let arcUsername = body.arcUsername;
  if (arcUsername) {
    const requestedUsername = arcUsername;
    const authorization = req.header("authorization");
    if (!authorization) throw new HttpError(401, "Bearer token required", "unauthorized");
    const directory = await arcAuthClient.searchUsers(requestedUsername, authorization);
    const match = directory.users.find((user) => user.username.toLowerCase() === requestedUsername.toLowerCase());
    if (!match) throw new HttpError(422, "ARC inventor could not be verified in the directory", "invalid_inventor");
    name = match.name;
    arcUsername = match.username;
  }
  const inventor = await addContributor(disclosureId, req.user!.id, hasRole(req.user!, "ADMIN"), body.contributionPercent,
    async (transaction) => {
    const result = await new sql.Request(transaction).input("id", sql.Int, disclosureId).input("name", sql.NVarChar(200), name)
      .input("arcUsername", sql.NVarChar(255), arcUsername ?? null)
      .input("campus", sql.NVarChar(250), body.campusCompany).input("idPassport", sql.NVarChar(100), body.idPassport || null)
      .input("nationality", sql.NVarChar(100), body.nationality)
      .input("contribution", sql.Decimal(5, 2), body.contributionPercent).input("signature", sql.VarBinary(sql.MAX), bytes)
      .input("contentType", sql.NVarChar(100), body.signatureContentType ?? null)
      .input("signatureDate", sql.Date, body.signatureDate ? new Date(`${body.signatureDate}T00:00:00.000Z`) : null)
      .input("signaturePlace", sql.NVarChar(250), body.signaturePlace ?? null)
      .query<{ id: number }>(`INSERT dbo.disclosure_inventors(disclosureId,userId,arcUsername,fullName,campusCompany,idPassport,nationality,contribution,signatureData,signatureContentType,signatureDate,signaturePlace,signedAt)
        OUTPUT inserted.id,inserted.disclosureId,inserted.fullName,inserted.campusCompany,inserted.idPassport,inserted.nationality,inserted.contribution AS contributionPercent,inserted.signatureDate,inserted.signaturePlace,inserted.signedAt
        VALUES(@id,(SELECT id FROM dbo.users WHERE arcSubject=@arcUsername AND isActive=1),@arcUsername,@name,@campus,@idPassport,@nationality,@contribution,@signature,@contentType,@signatureDate,@signaturePlace,CASE WHEN @signature IS NULL THEN NULL ELSE SYSUTCDATETIME() END)`);
    return result.recordset[0];
  });
  await auditMutation(req.user!, "disclosure.inventor.create", "disclosure", disclosureId, { inventorId: inventor.id });
  res.status(201).json({ inventor });
}));

router.delete("/:id/inventors/:inventorId", requireRoles("USER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), asyncHandler(async (req, res) => {
  const disclosureId = parseBody(idSchema, req.params.id);
  const inventorId = parseBody(idSchema, req.params.inventorId);
  const parent = await query<{ createdBy: number; status: string }>("SELECT createdBy,status FROM dbo.disclosures WHERE id=@id",
    (request) => request.input("id", sql.Int, disclosureId));
  if (!parent.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
  if (parent.recordset[0].createdBy !== req.user!.id && !hasRole(req.user!, "ADMIN")) throw new HttpError(403, "Only the creator or an administrator may edit inventors", "forbidden");
  if (parent.recordset[0].status !== "DRAFT") throw new HttpError(409, "Inventors may only be changed on a draft", "workflow_conflict");
  const removed = await query("DELETE dbo.disclosure_inventors OUTPUT deleted.id WHERE id=@inventorId AND disclosureId=@disclosureId",
    (request) => request.input("inventorId", sql.Int, inventorId).input("disclosureId", sql.Int, disclosureId));
  if (!removed.recordset[0]) throw new HttpError(404, "Inventor not found", "not_found");
  await auditMutation(req.user!, "disclosure.inventor.delete", "disclosure", disclosureId, { inventorId });
  res.status(204).end();
}));

router.post("/:id/external-parties", requireRoles("USER", "MANAGER_IP", "ADMIN"), asyncHandler(async (req, res) => {
  const disclosureId = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({
    fullName: nonEmptyString.max(200), company: z.string().max(250).optional(), capacity: z.string().max(150).optional(),
    idPassport: z.string().trim().max(100).optional(), nationality: z.string().max(100).optional(),
    contributionPercent: contributionSchema.default(0)
  }), req.body);
  const party = await addContributor(disclosureId, req.user!.id, hasRole(req.user!, "ADMIN"), body.contributionPercent,
    async (transaction) => {
      const result = await new sql.Request(transaction).input("id", sql.Int, disclosureId).input("name", sql.NVarChar(200), body.fullName)
        .input("company", sql.NVarChar(250), body.company ?? null).input("capacity", sql.NVarChar(150), body.capacity ?? null)
        .input("idPassport", sql.NVarChar(100), body.idPassport || null).input("nationality", sql.NVarChar(100), body.nationality || null)
        .input("contribution", sql.Decimal(5, 2), body.contributionPercent)
        .query<{ id: number }>("INSERT dbo.disclosure_external_parties(disclosureId,fullName,company,capacity,idPassport,nationality,contribution) OUTPUT inserted.* VALUES(@id,@name,@company,@capacity,@idPassport,@nationality,@contribution)");
      return result.recordset[0];
    });
  await auditMutation(req.user!, "disclosure.external_party.create", "disclosure", disclosureId, { partyId: party.id });
  res.status(201).json({ externalParty: party });
}));

router.delete("/:id/external-parties/:partyId", requireRoles("USER", "MANAGER_IP", "ADMIN"), asyncHandler(async (req, res) => {
  const disclosureId = parseBody(idSchema, req.params.id);
  const partyId = parseBody(idSchema, req.params.partyId);
  const parent = await query<{ createdBy: number; status: string }>("SELECT createdBy,status FROM dbo.disclosures WHERE id=@id",
    (request) => request.input("id", sql.Int, disclosureId));
  if (!parent.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
  if (parent.recordset[0].createdBy !== req.user!.id && !hasRole(req.user!, "ADMIN")) {
    throw new HttpError(403, "Only the creator or an administrator may edit external parties", "forbidden");
  }
  if (parent.recordset[0].status !== "DRAFT") throw new HttpError(409, "External parties may only be changed on a draft", "workflow_conflict");
  const result = await query("DELETE dbo.disclosure_external_parties OUTPUT deleted.id WHERE id=@partyId AND disclosureId=@disclosureId",
    (request) => request.input("partyId", sql.Int, partyId).input("disclosureId", sql.Int, disclosureId));
  if (!result.recordset[0]) throw new HttpError(404, "External party not found", "not_found");
  await auditMutation(req.user!, "disclosure.external_party.delete", "disclosure", disclosureId, { partyId });
  res.status(204).end();
}));

router.post("/:id/attach-description", requireRoles("USER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), upload.single("file"), asyncHandler(async (req, res) => {
  const disclosureId = parseBody(idSchema, req.params.id);
  if (!req.file) throw new HttpError(400, "A description document is required", "validation_error");
  const parent = await query<{ createdBy: number; status: string }>("SELECT createdBy,status FROM dbo.disclosures WHERE id=@id",
    (request) => request.input("id", sql.Int, disclosureId));
  if (!parent.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
  if (parent.recordset[0].createdBy !== req.user!.id && !hasRole(req.user!, "ADMIN")) {
    throw new HttpError(403, "Only the creator or an administrator may attach a disclosure document", "forbidden");
  }
  if (parent.recordset[0].status !== "DRAFT") throw new HttpError(409, "Description documents may only be attached to a draft", "workflow_conflict");
  const document = await storeDocument(req.file, req.user!.id, { disclosureId }, parseDocumentDescription(req.body));
  await auditMutation(req.user!, "disclosure.description.attach", "disclosure", disclosureId, { documentId: document.id });
  res.status(201).json({ document });
}));

router.put("/:id", requireRoles("USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({ title: nonEmptyString.max(250).optional(), abstract: nonEmptyString.optional(), description: nonEmptyString.nullable().optional() })
    .refine((value) => Object.keys(value).length > 0), req.body);
  const existing = await query<{ createdBy: number; status: DisclosureStatus }>("SELECT createdBy,status FROM dbo.disclosures WHERE id=@id",
    (request) => request.input("id", sql.Int, id));
  const disclosure = existing.recordset[0];
  if (!disclosure) throw new HttpError(404, "Disclosure not found", "not_found");
  if (disclosure.createdBy !== req.user!.id && !hasRole(req.user!, "ADMIN")) throw new HttpError(403, "Only the creator or an administrator may edit this disclosure", "forbidden");
  if (disclosure.status !== "DRAFT") throw new HttpError(409, "Only draft disclosures can be edited", "workflow_conflict");
  const result = await query(
    "UPDATE dbo.disclosures SET title=COALESCE(@title,title),abstract=COALESCE(@abstract,abstract),description=CASE WHEN @descriptionSet=1 THEN @description ELSE description END,updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id",
    (request) => request.input("id", sql.Int, id).input("title", sql.NVarChar(250), body.title ?? null)
      .input("abstract", sql.NVarChar(sql.MAX), body.abstract ?? null).input("descriptionSet", sql.Bit, body.description !== undefined)
      .input("description", sql.NVarChar(sql.MAX), body.description ?? null)
  );
  await auditMutation(req.user!, "disclosure.update", "disclosure", id, { fieldsSubmitted: Object.keys(body) });
  res.json({ disclosure: result.recordset[0] });
}));

router.put("/:id/inventors", requireRoles("USER", "MANAGER_IP", "PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const { inventors } = parseBody(z.object({
    inventors: z.array(z.object({
      userId: idSchema,
      contribution: contributionSchema
    })).min(1).max(100).refine((items) => new Set(items.map((item) => item.userId)).size === items.length, "Inventors must be unique")
  }), req.body);
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const current = await new sql.Request(transaction).input("id", sql.Int, id)
      .query<{ status: DisclosureStatus; createdBy: number }>("SELECT status,createdBy FROM dbo.disclosures WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
    if (!current.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
    if (current.recordset[0].createdBy !== req.user!.id && !hasRole(req.user!, "ADMIN")) throw new HttpError(403, "Only the creator or an administrator may edit inventors", "forbidden");
    if (current.recordset[0].status !== "DRAFT") throw new HttpError(409, "Inventors may only be changed on a draft disclosure", "workflow_conflict");
    const external = await new sql.Request(transaction).input("id", sql.Int, id)
      .query<{ total: number }>("SELECT COALESCE(SUM(contribution),0) AS total FROM dbo.disclosure_external_parties WHERE disclosureId=@id");
    if (inventors.reduce((sum, inventor) => sum + Math.round(inventor.contribution * 100), Math.round(external.recordset[0].total * 100)) !== 10000) {
      throw new HttpError(400, "Inventor and external party contributions must total exactly 100%", "validation_error");
    }
    await new sql.Request(transaction).input("id", sql.Int, id).query("DELETE dbo.disclosure_inventors WHERE disclosureId=@id");
    for (const inventor of inventors) {
      await new sql.Request(transaction).input("disclosureId", sql.Int, id).input("userId", sql.Int, inventor.userId)
        .input("contribution", sql.Decimal(5, 2), inventor.contribution)
        .query("INSERT dbo.disclosure_inventors(disclosureId,userId,contribution) VALUES(@disclosureId,@userId,@contribution)");
    }
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  await auditMutation(req.user!, "disclosure.inventors.update", "disclosure", id, { inventorCount: inventors.length });
  res.json({ updated: true });
}));

router.post("/:id/inventors/:inventorId/sign", requireRoles("USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const inventorId = parseBody(idSchema, req.params.inventorId);
  const body = parseBody(z.object({
    signatureBase64: z.string().min(1).max(1024 * 1024),
    signatureContentType: z.literal("image/png"),
    signatureDate: z.iso.date().optional(),
    signaturePlace: z.string().trim().min(1).max(250).optional()
  }), req.body);
  const bytes = signatureBytes(body.signatureBase64);
  const result = await query(
    `UPDATE i SET signatureData=@signature,signatureContentType='image/png',signatureDate=@signatureDate,signaturePlace=@signaturePlace,signedAt=SYSUTCDATETIME()
     OUTPUT inserted.id FROM dbo.disclosure_inventors i
     JOIN dbo.disclosures d ON d.id=i.disclosureId
     WHERE i.id=@inventorId AND i.disclosureId=@id AND i.userId=@userId
       AND i.arcUsername=@subject AND i.signedAt IS NULL AND d.status='DRAFT'`,
    (request) => request.input("id", sql.Int, id).input("inventorId", sql.Int, inventorId)
      .input("userId", sql.Int, req.user!.id).input("subject", sql.NVarChar(255), req.user!.subject)
      .input("signature", sql.VarBinary(sql.MAX), bytes)
      .input("signatureDate", sql.Date, body.signatureDate ? new Date(`${body.signatureDate}T00:00:00.000Z`) : null)
      .input("signaturePlace", sql.NVarChar(250), body.signaturePlace ?? null));
  if (!result.recordset.length) throw new HttpError(403, "You cannot sign this inventor entry", "forbidden");
  await auditMutation(req.user!, "disclosure.sign", "disclosure", id, { inventorId });
  res.json({ signed: true });
}));

router.post("/:id/sign", requireRoles("USER", "MANAGER_IP", "PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query(
    "UPDATE dbo.disclosure_inventors SET signedAt=SYSUTCDATETIME() OUTPUT inserted.disclosureId WHERE disclosureId=@id AND userId=@userId AND arcUsername IS NULL",
    (request) => request.input("id", sql.Int, id).input("userId", sql.Int, req.user!.id)
  );
  if (!result.recordset.length) throw new HttpError(404, "You are not an inventor on this disclosure", "not_found");
  await auditMutation(req.user!, "disclosure.sign", "disclosure", id);
  res.json({ signed: true });
}));

router.post("/:id/submit", requireRoles("USER", "MANAGER_IP", "PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  let disclosure: Record<string, unknown> | undefined;
  try {
    const current = await new sql.Request(transaction).input("id", sql.Int, id)
      .query<{ status: DisclosureStatus; createdBy: number }>("SELECT status,createdBy FROM dbo.disclosures WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
    if (!current.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
    if (current.recordset[0].createdBy !== req.user!.id && !hasRole(req.user!, "ADMIN")) {
      const membership = await new sql.Request(transaction).input("id", sql.Int, id).input("userId", sql.Int, req.user!.id)
        .query("SELECT 1 AS isInventor FROM dbo.disclosure_inventors WHERE disclosureId=@id AND userId=@userId");
      if (!membership.recordset[0]) throw new HttpError(403, "Only the creator or an inventor may submit it", "forbidden");
    }
    assertDisclosureTransition(current.recordset[0].status, "SUBMITTED");
    const inventors = await new sql.Request(transaction).input("id", sql.Int, id)
      .query<{ contribution: number; signedAt: Date | null }>("SELECT contribution,signedAt FROM dbo.disclosure_inventors WHERE disclosureId=@id");
    const external = await new sql.Request(transaction).input("id", sql.Int, id)
      .query<{ contribution: number }>("SELECT contribution FROM dbo.disclosure_external_parties WHERE disclosureId=@id");
    assertDisclosureCanSubmit(inventors.recordset, external.recordset);
    const updated = await new sql.Request(transaction).input("id", sql.Int, id)
      .query("UPDATE dbo.disclosures SET status='SUBMITTED',submittedAt=SYSUTCDATETIME(),updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id");
    disclosure = updated.recordset[0] as Record<string, unknown>;
    const now = new Date();
    await new sql.Request(transaction).input("id", sql.Int, id).input("now", sql.DateTime2, now)
      .input("reminder", sql.DateTime2, addBusinessDays(now, 2)).input("escalate", sql.DateTime2, addBusinessDays(now, 5))
      .query(`UPDATE dbo.disclosure_assignments SET managerId=NULL,assignedBy=NULL,assignedAt=NULL,acceptedAt=NULL,
        cycleStartedAt=@now,nextReminderAt=@reminder,escalateAt=@escalate,escalatedAt=NULL WHERE disclosureId=@id;
        IF @@ROWCOUNT=0 INSERT dbo.disclosure_assignments(disclosureId,cycleStartedAt,nextReminderAt,escalateAt)
        VALUES(@id,@now,@reminder,@escalate)`);
    const managers = await roleRecipients(transaction, "MANAGER_IP");
    if (!managers.length) console.error("No active IP manager available for disclosure submission notification", { disclosureId: id });
    await assignmentNotification(transaction, managers,
      "Disclosure submitted", `Disclosure ${id} is ready for IP management review and assignment.`, id);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  await auditMutation(req.user!, "disclosure.submit", "disclosure", id);
  res.json({ disclosure });
}));

router.get("/:id/submit", requireRoles("USER", "MANAGER_IP", "PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query<{ status: string; createdBy: number }>("SELECT id,status,createdBy FROM dbo.disclosures WHERE id=@id",
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
  if (hasRole(req.user!, "USER") && req.user!.roles.length === 1 && result.recordset[0].createdBy !== req.user!.id) {
    const membership = await query("SELECT 1 FROM dbo.disclosure_inventors WHERE disclosureId=@id AND userId=@userId",
      (request) => request.input("id", sql.Int, id).input("userId", sql.Int, req.user!.id));
    if (!membership.recordset[0]) throw new HttpError(403, "You do not have access to this disclosure", "forbidden");
  }
  res.json({ id, status: result.recordset[0].status });
}));

router.post("/:id/status", requireRoles("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const { status } = parseBody(z.object({ status: z.enum(["DRAFT", "UNDER_REVIEW", "APPROVED", "REJECTED", "CLOSED"]) }), req.body);
  const current = await query<{ status: DisclosureStatus }>("SELECT status FROM dbo.disclosures WHERE id=@id", (request) => request.input("id", sql.Int, id));
  if (!current.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
  assertDisclosureTransition(current.recordset[0].status, status);
  const result = await query("UPDATE dbo.disclosures SET status=@status,updatedAt=SYSUTCDATETIME() OUTPUT inserted.* WHERE id=@id",
    (request) => request.input("id", sql.Int, id).input("status", sql.NVarChar(30), status));
  await auditMutation(req.user!, "disclosure.status.update", "disclosure", id, { status });
  res.json({ disclosure: result.recordset[0] });
}));

export default router;
