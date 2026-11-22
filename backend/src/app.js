"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.app = void 0;
const node_crypto_1 = require("node:crypto");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const multer_1 = __importDefault(require("multer"));
const config_1 = require("./config");
const middleware_1 = require("./auth/middleware");
const errors_1 = require("./errors");
const auth_1 = __importDefault(require("./routes/auth"));
const users_1 = __importDefault(require("./routes/users"));
const disclosures_1 = __importDefault(require("./routes/disclosures"));
const assessments_1 = __importDefault(require("./routes/assessments"));
const pbr_1 = __importStar(require("./routes/pbr"));
const patents_1 = __importStar(require("./routes/patents"));
const documents_1 = __importDefault(require("./routes/documents"));
const notifications_1 = __importDefault(require("./routes/notifications"));
const audit_1 = __importDefault(require("./routes/audit"));
const countries_1 = __importDefault(require("./routes/countries"));
const protectionMechanisms_1 = __importDefault(require("./routes/protectionMechanisms"));
const dashboard_1 = __importDefault(require("./routes/dashboard"));
const search_1 = __importDefault(require("./routes/search"));
const assignments_1 = __importDefault(require("./routes/assignments"));
const legacyAssets_1 = __importDefault(require("./routes/legacyAssets"));
exports.app = (0, express_1.default)();
exports.app.disable("x-powered-by");
exports.app.use((0, helmet_1.default)());
exports.app.use((0, cors_1.default)({ origin: config_1.corsOrigins, credentials: true }));
exports.app.use(express_1.default.json({ limit: "2mb" }));
exports.app.use((req, res, next) => {
    req.requestId = (0, node_crypto_1.randomUUID)();
    res.setHeader("x-request-id", req.requestId);
    next();
});
exports.app.get("/health", (_req, res) => res.json({ status: "ok" }));
const api = express_1.default.Router();
api.use("/auth", (0, express_rate_limit_1.default)({ windowMs: 15 * 60_000, limit: 100, standardHeaders: true, legacyHeaders: false }), auth_1.default);
api.use(middleware_1.authenticate);
api.use("/dashboard", dashboard_1.default);
api.use("/search", search_1.default);
api.use("/countries", countries_1.default);
api.use("/protection-mechanisms", protectionMechanisms_1.default);
api.use("/users", users_1.default);
api.use("/disclosures", disclosures_1.default);
api.use("/assignments", assignments_1.default);
api.use("/legacy-assets", legacyAssets_1.default);
api.use("/asset-register", legacyAssets_1.default);
api.use("/assessments", assessments_1.default);
api.use("/assessments", pbr_1.pbrAssessmentRouter);
api.use("/assessments", patents_1.patentAssessmentRouter);
api.use("/pbr", pbr_1.default);
api.use("/patent", patents_1.default);
api.use("/documents", documents_1.default);
api.use("/notifications", notifications_1.default);
api.use("/audit", audit_1.default);
exports.app.use(config_1.config.API_BASE_PATH, api);
exports.app.use((_req, _res, next) => next(new errors_1.HttpError(404, "Route not found", "not_found")));
const errorHandler = (error, req, res, _next) => {
    const isMulterError = error instanceof multer_1.default.MulterError;
    const isMulterLimit = isMulterError && error.code === "LIMIT_FILE_SIZE";
    const bodyParserError = typeof error === "object" && error !== null && "type" in error
        ? error.type
        : undefined;
    const isPayloadLimit = bodyParserError === "entity.too.large";
    const isInvalidJson = bodyParserError === "entity.parse.failed";
    const status = isMulterLimit || isPayloadLimit ? 413
        : isMulterError || isInvalidJson ? 400
            : error instanceof errors_1.HttpError ? error.status : 500;
    const message = isMulterLimit ? "Uploaded file exceeds the configured size limit"
        : isPayloadLimit ? "Request body exceeds the configured size limit"
            : isMulterError ? "Invalid file upload"
                : isInvalidJson ? "Malformed JSON request body"
                    : error instanceof errors_1.HttpError ? error.message : "Internal server error";
    const code = isMulterLimit ? "file_too_large"
        : isPayloadLimit ? "payload_too_large"
            : isMulterError ? "invalid_upload"
                : isInvalidJson ? "invalid_json"
                    : error instanceof errors_1.HttpError ? error.code : "internal_error";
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
exports.app.use(errorHandler);
