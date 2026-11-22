"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const audit_1 = require("../audit");
const asyncHandler_1 = require("../asyncHandler");
const middleware_1 = require("../auth/middleware");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const errors_1 = require("../errors");
const validation_1 = require("../validation");
const notifications_1 = require("../notifications");
const router = (0, express_1.Router)();
router.get("/", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const unread = req.query.unread === "true";
    const result = await (0, query_1.query)("SELECT id,title,message,resourceType,resourceId,isRead,createdAt FROM dbo.notifications WHERE recipientId=@userId AND (@unread=0 OR isRead=0) ORDER BY createdAt DESC", (request) => request.input("userId", pool_1.sql.Int, req.user.id).input("unread", pool_1.sql.Bit, unread));
    res.json(result.recordset);
}));
router.post("/", (0, middleware_1.requireRoles)("ADMIN"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const body = (0, validation_1.parseBody)(zod_1.z.object({ recipientId: validation_1.idSchema, title: validation_1.nonEmptyString.max(250), message: validation_1.nonEmptyString, resourceType: zod_1.z.string().max(50).optional(), resourceId: validation_1.idSchema.optional() }), req.body);
    const id = await (0, notifications_1.createNotification)(body.recipientId, body.title, body.message, body.resourceType ?? null, body.resourceId ?? null);
    const result = await (0, query_1.query)("SELECT * FROM dbo.notifications WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
    await (0, audit_1.auditMutation)(req.user, "notification.create", "notification", id);
    res.status(201).json({ notification: result.recordset[0] });
}));
router.patch("/:id/read", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)("UPDATE dbo.notifications SET isRead=1,readAt=SYSUTCDATETIME() OUTPUT inserted.id WHERE id=@id AND recipientId=@userId", (request) => request.input("id", pool_1.sql.Int, id).input("userId", pool_1.sql.Int, req.user.id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Notification not found", "not_found");
    await (0, audit_1.auditMutation)(req.user, "notification.read", "notification", id);
    res.json({ read: true });
}));
exports.default = router;
