import sql from "mssql";
import { config } from "../config";

const poolConfig: sql.config = {
  server: config.DB_SERVER,
  port: config.DB_PORT,
  database: config.DB_NAME,
  user: config.DB_USER,
  password: config.DB_PASSWORD,
  options: {
    encrypt: config.DB_ENCRYPT,
    trustServerCertificate: config.DB_TRUST_SERVER_CERTIFICATE
  },
  pool: { max: config.DB_POOL_MAX, min: config.DB_POOL_MIN, idleTimeoutMillis: 30000 },
  connectionTimeout: config.DB_CONNECTION_TIMEOUT_MS,
  requestTimeout: config.DB_REQUEST_TIMEOUT_MS
};

let poolPromise: Promise<sql.ConnectionPool> | undefined;

export function getPool(): Promise<sql.ConnectionPool> {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(poolConfig).connect().catch((error: unknown) => {
      poolPromise = undefined;
      throw error;
    });
  }
  return poolPromise;
}

export async function closePool(): Promise<void> {
  const pool = await poolPromise;
  poolPromise = undefined;
  if (pool) await pool.close();
}

export { sql };
