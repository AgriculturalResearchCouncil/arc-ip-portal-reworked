"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.upload = void 0;
const multer_1 = __importDefault(require("multer"));
const config_1 = require("../config");
const errors_1 = require("../errors");
exports.upload = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
    limits: { fileSize: config_1.config.UPLOAD_MAX_BYTES, files: 1 },
    fileFilter: (_req, file, callback) => {
        if (!config_1.allowedUploadMimeTypes.has(file.mimetype)) {
            callback(new errors_1.HttpError(415, "Unsupported document MIME type", "unsupported_media_type"));
            return;
        }
        callback(null, true);
    }
});
