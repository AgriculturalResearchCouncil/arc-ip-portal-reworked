"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const pool_1 = require("./pool");
const mssql_1 = __importDefault(require("mssql"));
const config_1 = require("../config");
function databaseIdentifier(databaseName) {
    if (!/^[A-Za-z0-9_]+$/.test(databaseName)) {
        throw new Error("DB_NAME must contain only letters, numbers, and underscores");
    }
    return `[${databaseName}]`;
}
function sqlString(value) {
    return `N'${value.replace(/'/g, "''")}'`;
}
async function ensureDatabase() {
    const pool = await new mssql_1.default.ConnectionPool({
        server: config_1.config.DB_SERVER,
        port: config_1.config.DB_PORT,
        database: "master",
        user: config_1.config.DB_USER,
        password: config_1.config.DB_PASSWORD,
        options: {
            encrypt: config_1.config.DB_ENCRYPT,
            trustServerCertificate: config_1.config.DB_TRUST_SERVER_CERTIFICATE
        },
        connectionTimeout: config_1.config.DB_CONNECTION_TIMEOUT_MS,
        requestTimeout: config_1.config.DB_REQUEST_TIMEOUT_MS
    }).connect();
    try {
        await pool.request().batch(`IF DB_ID(${sqlString(config_1.config.DB_NAME)}) IS NULL CREATE DATABASE ${databaseIdentifier(config_1.config.DB_NAME)}`);
    }
    finally {
        await pool.close();
    }
}
async function deploy() {
    await ensureDatabase();
    const pool = await (0, pool_1.getPool)();
    for (const file of ["schema.sql", "migrations/20261210-ip-officer-assignment.sql", "migrations/20261210-notification-archive.sql", "seed.sql", "views.sql"]) {
        const source = await promises_1.default.readFile(node_path_1.default.join(process.cwd(), "db", file), "utf8");
        const batches = source.split(/^\s*GO\s*$/gim).map((batch) => batch.trim()).filter(Boolean);
        for (let index = 0; index < batches.length; index++) {
            try {
                await pool.request().batch(batches[index]);
            }
            catch (error) {
                const detail = error && typeof error === "object"
                    ? {
                        message: "message" in error ? error.message : undefined,
                        number: "number" in error ? error.number : undefined,
                        lineNumber: "lineNumber" in error ? error.lineNumber : undefined,
                        serverName: "serverName" in error ? error.serverName : undefined,
                        procName: "procName" in error ? error.procName : undefined
                    }
                    : { message: String(error) };
                throw new Error(`Failed applying ${file}, batch ${index + 1}: ${JSON.stringify(detail)}`, { cause: error });
            }
        }
        console.log(`Applied ${file}`);
    }
    const enrichment = await pool.request().query(`SELECT CASE WHEN OBJECT_ID('dbo.legacy_asset_enrichment','U') IS NULL
      AND OBJECT_ID('dbo.legacy_ip_assets','U') IS NOT NULL
      AND DB_ID('arc_ip_legacy_import_20261121_0259') IS NOT NULL THEN 1 ELSE 0 END AS shouldAlign`);
    if (enrichment.recordset[0]?.shouldAlign === 1) {
        const migrationFile = "migrations/20261122-align-unified-ip-assets.sql";
        const source = await promises_1.default.readFile(node_path_1.default.join(process.cwd(), "db", migrationFile), "utf8");
        await pool.request().batch(source);
        console.log(`Applied ${migrationFile}`);
    }
}
deploy().catch((error) => {
    console.error("Database deployment failed.");
    console.error(error instanceof Error ? error.message : "Unknown deployment error");
    process.exitCode = 1;
}).finally(pool_1.closePool);
