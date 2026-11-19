import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const normalized = value.toLowerCase();
  if (normalized === "true" || normalized === "1") return true;
  if (normalized === "false" || normalized === "0") return false;
  return value;
}, z.boolean());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  API_BASE_PATH: z.string().default("/api"),
  CORS_ORIGINS: z.string().default("http://localhost:8100"),
  ARC_AUTH_BASE_URL: z.string().url(),
  ARC_AUTH_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  ARC_AUTH_VALIDATE_CACHE_TTL_MS: z.coerce.number().int().positive().max(60000).default(60000),
  ARC_AUTH_VALIDATE_PATH: z.literal("/auth/validate").default("/auth/validate"),
  ARC_AUTH_LOGIN_PATH: z.literal("/auth/login").default("/auth/login"),
  ARC_AUTH_ME_PATH: z.literal("/auth/me").default("/auth/me"),
  ARC_AUTH_REFRESH_PATH: z.literal("/auth/refresh").default("/auth/refresh"),
  ARC_AUTH_HEALTH_PATH: z.string().default("/health"),
  BOOTSTRAP_ADMIN_EMAIL: z.string().email().default("ncubez@arc.agric.za"),
  DB_SERVER: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(1433),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_ENCRYPT: booleanFromEnv.default(true),
  DB_TRUST_SERVER_CERTIFICATE: booleanFromEnv.default(false),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  DB_POOL_MIN: z.coerce.number().int().nonnegative().default(0),
  DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  DB_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  UPLOAD_MAX_BYTES: z.coerce.number().int().positive().max(50 * 1024 * 1024).default(25 * 1024 * 1024),
  UPLOAD_ALLOWED_MIME_TYPES: z.string().default("application/pdf,image/jpeg,image/png,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
  DOCUMENT_STORAGE: z.enum(["database", "filesystem"]).default("database"),
  DOCUMENT_STORAGE_PATH: z.string().default("./uploads"),
  SMTP_ENABLED: booleanFromEnv.default(false),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(25),
  SMTP_SECURE: booleanFromEnv.default(false),
  EMAIL_USER: z.string().email().optional(),
  PORTAL_BASE_URL: z.string().url().optional().refine((value) => {
    if (!value) return true;
    if (!URL.canParse(value)) return false;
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

export const config = parsed.data;
export const corsOrigins = config.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean);
export const allowedUploadMimeTypes = new Set(config.UPLOAD_ALLOWED_MIME_TYPES.split(",").map((mime) => mime.trim()).filter(Boolean));
