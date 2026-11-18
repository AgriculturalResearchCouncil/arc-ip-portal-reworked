import fs from "node:fs/promises";
import path from "node:path";
import { getPool, closePool } from "./pool";
import sql from "mssql";
import { config } from "../config";

function databaseIdentifier(databaseName: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(databaseName)) {
    throw new Error("DB_NAME must contain only letters, numbers, and underscores");
  }
  return `[${databaseName}]`;
}

function sqlString(value: string): string {
  return `N'${value.replace(/'/g, "''")}'`;
}

async function ensureDatabase(): Promise<void> {
  const pool = await new sql.ConnectionPool({
    server: config.DB_SERVER,
    port: config.DB_PORT,
    database: "master",
    user: config.DB_USER,
    password: config.DB_PASSWORD,
    options: {
      encrypt: config.DB_ENCRYPT,
      trustServerCertificate: config.DB_TRUST_SERVER_CERTIFICATE
    },
    connectionTimeout: config.DB_CONNECTION_TIMEOUT_MS,
    requestTimeout: config.DB_REQUEST_TIMEOUT_MS
  }).connect();
  try {
    await pool.request().batch(
      `IF DB_ID(${sqlString(config.DB_NAME)}) IS NULL CREATE DATABASE ${databaseIdentifier(config.DB_NAME)}`
    );
  } finally {
    await pool.close();
  }
}

async function deploy(): Promise<void> {
  await ensureDatabase();
  const pool = await getPool();
  for (const file of ["schema.sql", "seed.sql", "views.sql"]) {
    const source = await fs.readFile(path.join(process.cwd(), "db", file), "utf8");
    const batches = source.split(/^\s*GO\s*$/gim).map((batch) => batch.trim()).filter(Boolean);
    for (let index = 0; index < batches.length; index++) {
      try {
        await pool.request().batch(batches[index]);
      } catch (error) {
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
}

deploy().catch((error: unknown) => {
  console.error("Database deployment failed.");
  console.error(error instanceof Error ? error.message : "Unknown deployment error");
  process.exitCode = 1;
}).finally(closePool);
