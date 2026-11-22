"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sql = void 0;
exports.getPool = getPool;
exports.closePool = closePool;
const mssql_1 = __importDefault(require("mssql"));
exports.sql = mssql_1.default;
const config_1 = require("../config");
const poolConfig = {
    server: config_1.config.DB_SERVER,
    port: config_1.config.DB_PORT,
    database: config_1.config.DB_NAME,
    user: config_1.config.DB_USER,
    password: config_1.config.DB_PASSWORD,
    options: {
        encrypt: config_1.config.DB_ENCRYPT,
        trustServerCertificate: config_1.config.DB_TRUST_SERVER_CERTIFICATE
    },
    pool: { max: config_1.config.DB_POOL_MAX, min: config_1.config.DB_POOL_MIN, idleTimeoutMillis: 30000 },
    connectionTimeout: config_1.config.DB_CONNECTION_TIMEOUT_MS,
    requestTimeout: config_1.config.DB_REQUEST_TIMEOUT_MS
};
let poolPromise;
function getPool() {
    if (!poolPromise) {
        poolPromise = new mssql_1.default.ConnectionPool(poolConfig).connect().catch((error) => {
            poolPromise = undefined;
            throw error;
        });
    }
    return poolPromise;
}
async function closePool() {
    const pool = await poolPromise;
    poolPromise = undefined;
    if (pool)
        await pool.close();
}
