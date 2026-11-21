import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { config, corsOrigins } from "./config";
import { authenticate } from "./auth/middleware";
import { HttpError } from "./errors";
import authRouter from "./routes/auth";
import usersRouter from "./routes/users";
import disclosuresRouter from "./routes/disclosures";
import assessmentsRouter from "./routes/assessments";
import pbrRouter, { pbrAssessmentRouter } from "./routes/pbr";
import patentsRouter, { patentAssessmentRouter } from "./routes/patents";
import documentsRouter from "./routes/documents";
import notificationsRouter from "./routes/notifications";
import auditRouter from "./routes/audit";
import countriesRouter from "./routes/countries";
import protectionMechanismsRouter from "./routes/protectionMechanisms";
import dashboardRouter from "./routes/dashboard";
import searchRouter from "./routes/search";
import assignmentsRouter from "./routes/assignments";
import legacyAssetsRouter from "./routes/legacyAssets";

export const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: corsOrigins, credentials: true }));
app.use(express.json({ limit: "2mb" }));
app.use((req, res, next) => {
  req.requestId = randomUUID();
  res.setHeader("x-request-id", req.requestId);
  next();
});
app.get("/health", (_req, res) => res.json({ status: "ok" }));

const api = express.Router();
api.use("/auth", rateLimit({ windowMs: 15 * 60_000, limit: 100, standardHeaders: true, legacyHeaders: false }), authRouter);
api.use(authenticate);
api.use("/dashboard", dashboardRouter);
api.use("/search", searchRouter);
api.use("/countries", countriesRouter);
api.use("/protection-mechanisms", protectionMechanismsRouter);
api.use("/users", usersRouter);
api.use("/disclosures", disclosuresRouter);
api.use("/assignments", assignmentsRouter);
api.use("/legacy-assets", legacyAssetsRouter);
api.use("/assessments", assessmentsRouter);
api.use("/assessments", pbrAssessmentRouter);
api.use("/assessments", patentAssessmentRouter);
api.use("/pbr", pbrRouter);
api.use("/patent", patentsRouter);
api.use("/documents", documentsRouter);
api.use("/notifications", notificationsRouter);
api.use("/audit", auditRouter);
app.use(config.API_BASE_PATH, api);

app.use((_req, _res, next) => next(new HttpError(404, "Route not found", "not_found")));

const errorHandler: ErrorRequestHandler = (error: unknown, req, res, _next) => {
  const isMulterError = error instanceof multer.MulterError;
  const isMulterLimit = isMulterError && error.code === "LIMIT_FILE_SIZE";
  const bodyParserError = typeof error === "object" && error !== null && "type" in error
    ? (error as { type?: string }).type
    : undefined;
  const isPayloadLimit = bodyParserError === "entity.too.large";
  const isInvalidJson = bodyParserError === "entity.parse.failed";
  const status = isMulterLimit || isPayloadLimit ? 413
    : isMulterError || isInvalidJson ? 400
      : error instanceof HttpError ? error.status : 500;
  const message = isMulterLimit ? "Uploaded file exceeds the configured size limit"
    : isPayloadLimit ? "Request body exceeds the configured size limit"
      : isMulterError ? "Invalid file upload"
        : isInvalidJson ? "Malformed JSON request body"
          : error instanceof HttpError ? error.message : "Internal server error";
  const code = isMulterLimit ? "file_too_large"
    : isPayloadLimit ? "payload_too_large"
      : isMulterError ? "invalid_upload"
        : isInvalidJson ? "invalid_json"
          : error instanceof HttpError ? error.code : "internal_error";
  if (status >= 500) {
    console.error({
      requestId: req.requestId,
      code,
      message: "Request failed",
      error: error instanceof Error
        ? { name: error.name, message: error.message }
        : { name: typeof error, message: "Non-Error throwable" }
    });
  }
  res.status(status).json({ error: { code, message } });
};
app.use(errorHandler);
