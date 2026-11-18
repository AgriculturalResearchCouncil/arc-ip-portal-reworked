import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../asyncHandler";
import { requireRoles } from "../auth/middleware";
import { query } from "../db/query";
import { sql } from "../db/pool";
import { parseBody, idSchema } from "../validation";
import { HttpError } from "../errors";

const router = Router();

router.get("/", requireRoles("ADMIN", "SENIOR_MANAGER"), asyncHandler(async (req, res) => {
  const page = parseBody(z.coerce.number().int().min(1).max(1000).default(1), req.query.page);
  const pageSize = parseBody(z.coerce.number().int().min(1).max(100).default(50), req.query.pageSize);
  const result = await query(
    "SELECT a.id,a.userId,u.email,a.action,a.resourceType,a.resourceId,a.detailsJson,a.createdAt FROM dbo.audit_events a JOIN dbo.users u ON u.id=a.userId ORDER BY a.createdAt DESC OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY",
    (request) => request.input("offset", sql.Int, (page - 1) * pageSize).input("pageSize", sql.Int, pageSize));
  res.json({ events: result.recordset, page, pageSize });
}));

router.get("/:id", requireRoles("ADMIN", "SENIOR_MANAGER"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query("SELECT a.id,a.userId,u.email,a.action,a.resourceType,a.resourceId,a.detailsJson,a.createdAt FROM dbo.audit_events a JOIN dbo.users u ON u.id=a.userId WHERE a.id=@id",
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "Audit event not found", "not_found");
  res.json({ event: result.recordset[0] });
}));

export default router;
