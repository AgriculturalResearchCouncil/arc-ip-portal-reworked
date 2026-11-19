import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config";
import { query } from "../db/query";
import { sql } from "../db/pool";
import { HttpError } from "../errors";
import { z } from "zod";
import { parseBody } from "../validation";

export interface DocumentParent {
  disclosureId?: number;
  assessmentId?: number;
  patentCaseId?: number;
}

export function parseDocumentDescription(body: unknown): string | null {
  const parsed = parseBody(z.object({ documentDescription: z.string().trim().max(2000).optional() }), body);
  return parsed.documentDescription || null;
}

export function validateDocument(file: Express.Multer.File): void {
  if (!file.size) throw new HttpError(400, "Empty documents are not allowed", "validation_error");
  if (file.mimetype === "application/pdf" && file.buffer.subarray(0, 5).toString("ascii") === "%PDF-") return;
  if (file.mimetype === "image/png" && file.buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return;
  if (file.mimetype === "image/jpeg" && file.buffer[0] === 0xff && file.buffer[1] === 0xd8 && file.buffer[2] === 0xff) return;
  if (file.mimetype === "application/msword" && file.buffer.subarray(0, 2).equals(Buffer.from([0xd0,0xcf]))) return;
  if (file.mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
      file.buffer.subarray(0, 4).toString("ascii") === "PK\u0003\u0004") return;
  throw new HttpError(415, "File content does not match the declared MIME type", "unsupported_media_type");
}

function safeStoredPath(root: string, value: string): string {
  const resolvedRoot = path.resolve(root);
  const resolvedFile = path.resolve(value);
  if (!resolvedFile.startsWith(`${resolvedRoot}${path.sep}`)) throw new HttpError(500, "Invalid document storage reference", "storage_error");
  return resolvedFile;
}

export async function storeDocument(file: Express.Multer.File, userId: number, parent: DocumentParent, description: string | null = null) {
  const parentValues = [parent.disclosureId, parent.assessmentId, parent.patentCaseId].filter((value) => value !== undefined);
  if (parentValues.length !== 1) throw new HttpError(400, "Specify exactly one document parent", "validation_error");
  validateDocument(file);
  const fileName = file.originalname.replace(/[^\w.\- ()]/g, "_").slice(0, 255);
  let fileData: Buffer | null = file.buffer;
  let storagePath: string | null = null;
  if (config.DOCUMENT_STORAGE === "filesystem") {
    await fs.mkdir(config.DOCUMENT_STORAGE_PATH, { recursive: true });
    storagePath = path.join(path.resolve(config.DOCUMENT_STORAGE_PATH), `${randomUUID()}.blob`);
    await fs.writeFile(storagePath, file.buffer, { flag: "wx", mode: 0o600 });
    fileData = null;
  }
  try {
    const result = await query(
      "INSERT dbo.documents(disclosureId,assessmentId,patentCaseId,uploadedBy,fileName,description,mimeType,fileSize,fileData,storagePath) OUTPUT inserted.id,inserted.disclosureId,inserted.assessmentId,inserted.patentCaseId,inserted.uploadedBy,inserted.fileName,inserted.description,inserted.mimeType,inserted.fileSize,inserted.createdAt VALUES(@disclosureId,@assessmentId,@patentCaseId,@userId,@fileName,@description,@mimeType,@fileSize,@fileData,@storagePath)",
      (request) => request.input("disclosureId", sql.Int, parent.disclosureId ?? null)
        .input("assessmentId", sql.Int, parent.assessmentId ?? null).input("patentCaseId", sql.Int, parent.patentCaseId ?? null)
        .input("userId", sql.Int, userId).input("fileName", sql.NVarChar(255), fileName)
        .input("description", sql.NVarChar(2000), description)
        .input("mimeType", sql.NVarChar(100), file.mimetype).input("fileSize", sql.Int, file.size)
        .input("fileData", sql.VarBinary(sql.MAX), fileData).input("storagePath", sql.NVarChar(1000), storagePath)
    );
    return result.recordset[0] as Record<string, unknown> & { id: number };
  } catch (error) {
    if (storagePath) await fs.rm(safeStoredPath(config.DOCUMENT_STORAGE_PATH, storagePath), { force: true });
    throw error;
  }
}

export async function readDocument(fileData: Buffer | null, storagePath: string | null): Promise<Buffer> {
  if (storagePath) return fs.readFile(safeStoredPath(config.DOCUMENT_STORAGE_PATH, storagePath));
  if (fileData) return fileData;
  throw new HttpError(500, "Document content is unavailable", "storage_error");
}

export async function removeDocumentFile(storagePath: string | null): Promise<void> {
  if (storagePath) await fs.rm(safeStoredPath(config.DOCUMENT_STORAGE_PATH, storagePath), { force: true });
}
