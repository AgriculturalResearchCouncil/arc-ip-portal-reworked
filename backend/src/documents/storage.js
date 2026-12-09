"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseDocumentDescription = parseDocumentDescription;
exports.validateDocument = validateDocument;
exports.storeDocument = storeDocument;
exports.readDocument = readDocument;
exports.removeDocumentFile = removeDocumentFile;
const node_crypto_1 = require("node:crypto");
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const config_1 = require("../config");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const errors_1 = require("../errors");
const zod_1 = require("zod");
const validation_1 = require("../validation");
function parseDocumentDescription(body) {
    const parsed = (0, validation_1.parseBody)(zod_1.z.object({ documentDescription: zod_1.z.string().trim().max(2000).optional() }), body);
    return parsed.documentDescription || null;
}
function validateDocument(file) {
    if (!file.size)
        throw new errors_1.HttpError(400, "Empty documents are not allowed", "validation_error");
    if (file.mimetype === "application/pdf" && file.buffer.subarray(0, 5).toString("ascii") === "%PDF-")
        return;
    if (file.mimetype === "image/png" && file.buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
        return;
    if (file.mimetype === "image/jpeg" && file.buffer[0] === 0xff && file.buffer[1] === 0xd8 && file.buffer[2] === 0xff)
        return;
    if (file.mimetype === "application/msword" && file.buffer.subarray(0, 2).equals(Buffer.from([0xd0, 0xcf])))
        return;
    if (file.mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
        file.buffer.subarray(0, 4).toString("ascii") === "PK\u0003\u0004")
        return;
    throw new errors_1.HttpError(415, "File content does not match the declared MIME type", "unsupported_media_type");
}
function safeStoredPath(root, value) {
    const resolvedRoot = node_path_1.default.resolve(root);
    const resolvedFile = node_path_1.default.resolve(value);
    if (!resolvedFile.startsWith(`${resolvedRoot}${node_path_1.default.sep}`))
        throw new errors_1.HttpError(500, "Invalid document storage reference", "storage_error");
    return resolvedFile;
}
async function storeDocument(file, userId, parent, description = null, transaction = null) {
    const parentValues = [parent.disclosureId, parent.assessmentId, parent.patentCaseId].filter((value) => value !== undefined);
    if (parentValues.length !== 1)
        throw new errors_1.HttpError(400, "Specify exactly one document parent", "validation_error");
    validateDocument(file);
    const fileName = file.originalname.replace(/[^\w.\- ()]/g, "_").slice(0, 255);
    let fileData = file.buffer;
    let storagePath = null;
    if (config_1.config.DOCUMENT_STORAGE === "filesystem") {
        await promises_1.default.mkdir(config_1.config.DOCUMENT_STORAGE_PATH, { recursive: true });
        storagePath = node_path_1.default.join(node_path_1.default.resolve(config_1.config.DOCUMENT_STORAGE_PATH), `${(0, node_crypto_1.randomUUID)()}.blob`);
        await promises_1.default.writeFile(storagePath, file.buffer, { flag: "wx", mode: 0o600 });
        fileData = null;
    }
    try {
        const statement = "INSERT dbo.documents(disclosureId,assessmentId,patentCaseId,uploadedBy,fileName,description,mimeType,fileSize,fileData,storagePath) OUTPUT inserted.id,inserted.disclosureId,inserted.assessmentId,inserted.patentCaseId,inserted.uploadedBy,inserted.fileName,inserted.description,inserted.mimeType,inserted.fileSize,inserted.createdAt VALUES(@disclosureId,@assessmentId,@patentCaseId,@userId,@fileName,@description,@mimeType,@fileSize,@fileData,@storagePath)";
        const bind = (request) => request.input("disclosureId", pool_1.sql.Int, parent.disclosureId ?? null)
            .input("assessmentId", pool_1.sql.Int, parent.assessmentId ?? null).input("patentCaseId", pool_1.sql.Int, parent.patentCaseId ?? null)
            .input("userId", pool_1.sql.Int, userId).input("fileName", pool_1.sql.NVarChar(255), fileName)
            .input("description", pool_1.sql.NVarChar(2000), description)
            .input("mimeType", pool_1.sql.NVarChar(100), file.mimetype).input("fileSize", pool_1.sql.Int, file.size)
            .input("fileData", pool_1.sql.VarBinary(pool_1.sql.MAX), fileData).input("storagePath", pool_1.sql.NVarChar(1000), storagePath);
        const result = transaction
            ? await bind(new pool_1.sql.Request(transaction)).query(statement)
            : await (0, query_1.query)(statement, bind);
        return result.recordset[0];
    }
    catch (error) {
        if (storagePath)
            await promises_1.default.rm(safeStoredPath(config_1.config.DOCUMENT_STORAGE_PATH, storagePath), { force: true });
        throw error;
    }
}
async function readDocument(fileData, storagePath) {
    if (storagePath)
        return promises_1.default.readFile(safeStoredPath(config_1.config.DOCUMENT_STORAGE_PATH, storagePath));
    if (fileData)
        return fileData;
    throw new errors_1.HttpError(500, "Document content is unavailable", "storage_error");
}
async function removeDocumentFile(storagePath) {
    if (storagePath)
        await promises_1.default.rm(safeStoredPath(config_1.config.DOCUMENT_STORAGE_PATH, storagePath), { force: true });
}
