import { Router } from "express";
import { asyncHandler } from "../asyncHandler";
import { query } from "../db/query";

const router = Router();

router.get("/", asyncHandler(async (_req, res) => {
  const result = await query("SELECT id,name,COALESCE(isoCode,code) AS isoCode,region FROM dbo.countries WHERE isActive=1 ORDER BY name");
  res.json(result.recordset);
}));

export default router;
