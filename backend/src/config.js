"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.allowedUploadMimeTypes = exports.corsOrigins = exports.config = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
const zod_1 = require("zod");
dotenv_1.default.config();
const booleanFromEnv = zod_1.z.preprocess((value) => {
    if (typeof value !== "string")
        return value;
    const normalized = value.toLowerCase();
    if (normalized === "true" || normalized === "1")
        return true;
    if (normalized === "false" || normalized === "0")
        return false;
    return value;
}, zod_1.z.boolean());
const envSchema = zod_1.z.object({
    NODE_ENV: zod_1.z.enum(["development", "test", "production"]).default("development"),
    PORT: zod_1.z.coerce.number().int().min(1).max(65535).default(3000),
    API_BASE_PATH: zod_1.z.string().default("/api"),
    CORS_ORIGINS: zod_1.z.string().default("http://localhost:8100"),
    ARC_AUTH_BASE_URL: zod_1.z.string().url(),
    ARC_AUTH_TIMEOUT_MS: zod_1.z.coerce.number().int().positive().default(8000),
    ARC_AUTH_VALIDATE_CACHE_TTL_MS: zod_1.z.coerce.number().int().positive().max(60000).default(60000),
    ARC_AUTH_VALIDATE_PATH: zod_1.z.literal("/auth/validate").default("/auth/validate"),
    ARC_AUTH_LOGIN_PATH: zod_1.z.literal("/auth/login").default("/auth/login"),
    ARC_AUTH_ME_PATH: zod_1.z.literal("/auth/me").default("/auth/me"),
    ARC_AUTH_REFRESH_PATH: zod_1.z.literal("/auth/refresh").default("/auth/refresh"),
    ARC_AUTH_HEALTH_PATH: zod_1.z.string().default("/health"),
    BOOTSTRAP_ADMIN_EMAIL: zod_1.z.string().email().default("ncubez@arc.agric.za"),
    DB_SERVER: zod_1.z.string().min(1),
    DB_PORT: zod_1.z.coerce.number().int().min(1).max(65535).default(1433),
    DB_NAME: zod_1.z.string().min(1),
    DB_USER: zod_1.z.string().min(1),
    DB_PASSWORD: zod_1.z.string().min(1),
    DB_ENCRYPT: booleanFromEnv.default(true),
    DB_TRUST_SERVER_CERTIFICATE: booleanFromEnv.default(false),
    DB_POOL_MAX: zod_1.z.coerce.number().int().positive().default(10),
    DB_POOL_MIN: zod_1.z.coerce.number().int().nonnegative().default(0),
    DB_CONNECTION_TIMEOUT_MS: zod_1.z.coerce.number().int().positive().default(15000),
    DB_REQUEST_TIMEOUT_MS: zod_1.z.coerce.number().int().positive().default(30000),
    UPLOAD_MAX_BYTES: zod_1.z.coerce.number().int().positive().max(50 * 1024 * 1024).default(25 * 1024 * 1024),
    UPLOAD_ALLOWED_MIME_TYPES: zod_1.z.string().default("application/pdf,image/jpeg,image/png,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    DOCUMENT_STORAGE: zod_1.z.enum(["database", "filesystem"]).default("database"),
    DOCUMENT_STORAGE_PATH: zod_1.z.string().default("./uploads"),
    SMTP_ENABLED: booleanFromEnv.default(false),
    SMTP_HOST: zod_1.z.string().optional(),
    SMTP_PORT: zod_1.z.coerce.number().int().min(1).max(65535).default(25),
    SMTP_SECURE: booleanFromEnv.default(false),
    EMAIL_USER: zod_1.z.string().email().optional(),
    AUTO_DISCLOSURE_ASSIGNMENT_ENABLED: booleanFromEnv.default(true),
    PORTAL_BASE_URL: zod_1.z.string().url().optional().refine((value) => {
        if (!value)
            return true;
        if (!URL.canParse(value))
            return false;
        const url = new URL(value);
        return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
            && !url.search && !url.hash && (url.pathname === "/" || url.pathname === "");
    }, "Must be an HTTP(S) portal origin without credentials, path, query or fragment"),
}).superRefine((value, context) => {
    if (value.DB_POOL_MIN > value.DB_POOL_MAX) {
        context.addIssue({ code: "custom", path: ["DB_POOL_MIN"], message: "Must not exceed DB_POOL_MAX" });
    }
    if (value.SMTP_ENABLED && (!value.SMTP_HOST?.trim() || !value.EMAIL_USER)) {
        context.addIssue({ code: "custom", path: ["SMTP_ENABLED"], message: "SMTP_HOST and EMAIL_USER are required when SMTP is enabled" });
    }
});
const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
}
exports.config = parsed.data;
exports.corsOrigins = exports.config.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean);
exports.allowedUploadMimeTypes = new Set(exports.config.UPLOAD_ALLOWED_MIME_TYPES.split(",").map((mime) => mime.trim()).filter(Boolean));
