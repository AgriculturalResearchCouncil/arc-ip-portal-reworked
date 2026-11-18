import { Router } from "express";
import { z } from "zod";
import { auditMutation } from "../audit";
import { asyncHandler } from "../asyncHandler";
import { requireRoles } from "../auth/middleware";
import { query } from "../db/query";
import { sql } from "../db/pool";
import { HttpError } from "../errors";
import { parseBody, nonEmptyString, idSchema } from "../validation";

const router = Router();

router.get("/", asyncHandler(async (req, res) => {
  const unread = req.query.unread === "true";
  const result = await query("SELECT id,title,message,resourceType,resourceId,isRead,createdAt FROM dbo.notifications WHERE recipientId=@userId AND (@unread=0 OR isRead=0) ORDER BY createdAt DESC",
    (request) => request.input("userId", sql.Int, req.user!.id).input("unread", sql.Bit, unread));
  res.json(result.recordset);
}));

router.post("/", requireRoles("ADMIN"), asyncHandler(async (req, res) => {
  const body = parseBody(z.object({ recipientId: idSchema, title: nonEmptyString.max(250), message: nonEmptyString, resourceType: z.string().max(50).optional(), resourceId: idSchema.optional() }), req.body);
  const result = await query("INSERT dbo.notifications(recipientId,title,message,resourceType,resourceId) OUTPUT inserted.* VALUES(@recipientId,@title,@message,@resourceType,@resourceId)",
    (request) => request.input("recipientId", sql.Int, body.recipientId).input("title", sql.NVarChar(250), body.title)
      .input("message", sql.NVarChar(sql.MAX), body.message).input("resourceType", sql.NVarChar(50), body.resourceType ?? null)
      .input("resourceId", sql.Int, body.resourceId ?? null));
  const notification = result.recordset[0] as { id: number };
  await auditMutation(req.user!, "notification.create", "notification", notification.id);
  res.status(201).json({ notification });
}));

router.patch("/:id/read", asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query("UPDATE dbo.notifications SET isRead=1,readAt=SYSUTCDATETIME() OUTPUT inserted.id WHERE id=@id AND recipientId=@userId",
    (request) => request.input("id", sql.Int, id).input("userId", sql.Int, req.user!.id));
  if (!result.recordset[0]) throw new HttpError(404, "Notification not found", "not_found");
  await auditMutation(req.user!, "notification.read", "notification", id);
  res.json({ read: true });
}));

export default router;
