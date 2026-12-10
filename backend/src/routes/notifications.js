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
    if (req.query.scope !== undefined) {
        const { scope, page } = (0, validation_1.parseBody)(zod_1.z.object({
            scope: zod_1.z.enum(["active", "archive"]),
            page: zod_1.z.coerce.number().int().min(1).max(107374182).default(1)
        }), req.query);
        const pageSize = 20;
        const result = await (0, query_1.query)(`WITH active_notifications AS (
          SELECT TOP (20) id FROM dbo.notifications
          WHERE recipientId=@userId AND archivedAt IS NULL
          ORDER BY COALESCE(restoredAt,createdAt) DESC,id DESC
        )
        SELECT n.id,n.title,n.message,n.resourceType,n.resourceId,n.isRead,n.createdAt
        FROM dbo.notifications n LEFT JOIN active_notifications active ON active.id=n.id
        WHERE n.recipientId=@userId AND ((@archive=0 AND active.id IS NOT NULL)
          OR (@archive=1 AND active.id IS NULL))
        ORDER BY COALESCE(n.restoredAt,n.createdAt) DESC,n.id DESC
        OFFSET @offset ROWS FETCH NEXT @take ROWS ONLY`, (request) => request.input("userId", pool_1.sql.Int, req.user.id)
            .input("archive", pool_1.sql.Bit, scope === "archive")
            .input("offset", pool_1.sql.Int, (page - 1) * pageSize).input("take", pool_1.sql.Int, pageSize + 1));
        return res.json({ items: result.recordset.slice(0, pageSize), page, hasMore: result.recordset.length > pageSize });
    }
    const unread = req.query.unread === "true";
    const result = await (0, query_1.query)("SELECT id,title,message,resourceType,resourceId,isRead,createdAt FROM dbo.notifications WHERE recipientId=@userId AND (@unread=0 OR isRead=0) ORDER BY createdAt DESC", (request) => request.input("userId", pool_1.sql.Int, req.user.id).input("unread", pool_1.sql.Bit, unread));
    res.json(result.recordset);
}));
router.get("/unread-count", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const result = await (0, query_1.query)("SELECT COUNT(*) AS unreadCount FROM dbo.notifications WHERE recipientId=@userId AND isRead=0",
        (request) => request.input("userId", pool_1.sql.Int, req.user.id));
    res.json({ unreadCount: result.recordset[0].unreadCount });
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
async function setArchived(req, res, archived) {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const tx = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await tx.begin();
    try {
        const result = await new pool_1.sql.Request(tx).input("id", pool_1.sql.Int, id).input("userId", pool_1.sql.Int, req.user.id)
            .query(archived
            ? "UPDATE dbo.notifications SET archivedAt=SYSUTCDATETIME() OUTPUT inserted.id WHERE id=@id AND recipientId=@userId"
            : "UPDATE dbo.notifications SET archivedAt=NULL,restoredAt=SYSUTCDATETIME() OUTPUT inserted.id WHERE id=@id AND recipientId=@userId");
        if (!result.recordset[0])
            throw new errors_1.HttpError(404, "Notification not found", "not_found");
        await new pool_1.sql.Request(tx).input("userId", pool_1.sql.Int, req.user.id).input("id", pool_1.sql.Int, id)
            .input("action", pool_1.sql.NVarChar(100), archived ? "notification.archive" : "notification.restore")
            .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId) VALUES(@userId,@action,'notification',@id)");
        await tx.commit();
    }
    catch (error) {
        await tx.rollback();
        throw error;
    }
    res.json(archived ? { archived: true } : { restored: true });
}
router.patch("/:id/archive", (0, asyncHandler_1.asyncHandler)((req, res) => setArchived(req, res, true)));
router.patch("/:id/restore", (0, asyncHandler_1.asyncHandler)((req, res) => setArchived(req, res, false)));
exports.default = router;
