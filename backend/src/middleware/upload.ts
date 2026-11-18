import multer from "multer";
import { allowedUploadMimeTypes, config } from "../config";
import { HttpError } from "../errors";

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.UPLOAD_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!allowedUploadMimeTypes.has(file.mimetype)) {
      callback(new HttpError(415, "Unsupported document MIME type", "unsupported_media_type"));
      return;
    }
    callback(null, true);
  }
});
