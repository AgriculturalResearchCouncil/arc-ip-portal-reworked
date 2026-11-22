"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.arcAuthFailure = arcAuthFailure;
const errors_1 = require("../errors");
function arcAuthFailure(status, validationRequest = false) {
    if (status === 401) {
        return validationRequest
            ? new errors_1.HttpError(401, "ARC authentication token expired or is invalid", "AUTH_EXPIRED")
            : new errors_1.HttpError(401, "ARC authentication was rejected", "AUTH_INVALID");
    }
    return new errors_1.HttpError(503, "ARC authentication service unavailable", "AUTH_UNAVAILABLE");
}
