import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../asyncHandler";
import { requireRoles } from "../auth/middleware";
import { query } from "../db/query";
import { sql } from "../db/pool";
import { HttpError } from "../errors";
import { parseBody } from "../validation";

const router = Router();
router.use(requireRoles("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"));

router.get("/", asyncHandler(async (req, res) => {
  const { page, pageSize, search } = parseBody(z.object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
    search: z.string().trim().max(100).default("")
  }), req.query);
  const pattern = search ? `%${search.replace(/[\\%_\[]/g, "\\$&")}%` : null;
  const result = await query(
    `SELECT CAST(COUNT_BIG(*) AS INT) AS total FROM dbo.legacy_ip_assets
     WHERE @pattern IS NULL OR title LIKE @pattern ESCAPE '\\'
       OR reference_number LIKE @pattern ESCAPE '\\' OR record_type LIKE @pattern ESCAPE '\\'
       OR status LIKE @pattern ESCAPE '\\' OR legacy_reference LIKE @pattern ESCAPE '\\';
     SELECT ip_record_id AS sourceId,reference_number AS referenceNumber,record_type AS recordType,title,status
     FROM dbo.legacy_ip_assets
     WHERE @pattern IS NULL OR title LIKE @pattern ESCAPE '\\'
       OR reference_number LIKE @pattern ESCAPE '\\' OR record_type LIKE @pattern ESCAPE '\\'
       OR status LIKE @pattern ESCAPE '\\' OR legacy_reference LIKE @pattern ESCAPE '\\'
     ORDER BY title,ip_record_id OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY`,
    (request) => request.input("pattern", sql.NVarChar(202), pattern)
      .input("offset", sql.Int, (page - 1) * pageSize).input("pageSize", sql.Int, pageSize));
  const total = (result.recordsets[0] as Array<{ total: number }>)[0].total;
  res.set("Cache-Control", "no-store").json({
    items: result.recordsets[1], page, pageSize, total, hasMore: page * pageSize < total
  });
}));

router.get("/:id", asyncHandler(async (req, res) => {
  const id = parseBody(z.string().regex(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i), req.params.id);
  const result = await query(
    `SELECT ip_record_id AS sourceId,reference_number AS referenceNumber,record_type AS recordType,title,description,
       institute_id AS instituteId,owner_id AS ownerId,status,confidentiality_level AS confidentialityLevel,
       migration_batch_id AS migrationBatchId,legacy_reference AS legacyReference,migration_source AS migrationSource,
       created_by AS createdBy,created_at AS createdAt,updated_at AS updatedAt,updated_by AS updatedBy
     FROM dbo.legacy_ip_assets WHERE ip_record_id=@id`,
    (request) => request.input("id", sql.UniqueIdentifier, id));
  if (!result.recordset[0]) throw new HttpError(404, "Legacy asset not found", "not_found");
  res.set("Cache-Control", "no-store").json({ asset: result.recordset[0] });
}));

export default router;
