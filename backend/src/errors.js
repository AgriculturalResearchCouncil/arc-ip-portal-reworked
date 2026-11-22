"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HttpError = void 0;
exports.assertFound = assertFound;
class HttpError extends Error {
    status;
    code;
    constructor(status, message, code = "request_error") {
        super(message);
        this.status = status;
        this.code = code;
        this.name = "HttpError";
    }
}
exports.HttpError = HttpError;
function assertFound(value, message = "Resource not found") {
    if (value === null || value === undefined)
        throw new HttpError(404, message, "not_found");
    return value;
}
