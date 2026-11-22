"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.auditMutation = auditMutation;
const query_1 = require("./db/query");
async function auditMutation(user, action, resourceType, resourceId, details = {}) {
    await (0, query_1.query)("INSERT dbo.audit_events (userId,action,resourceType,resourceId,detailsJson) VALUES (@userId,@action,@resourceType,@resourceId,@details)", (request) => request
        .input("userId", user.id)
        .input("action", action)
        .input("resourceType", resourceType)
        .input("resourceId", resourceId)
        .input("details", JSON.stringify(details)));
}
