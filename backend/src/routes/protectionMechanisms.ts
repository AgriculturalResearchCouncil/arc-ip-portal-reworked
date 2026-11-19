import { Router } from "express";
import { asyncHandler } from "../asyncHandler";
import { requireRoles } from "../auth/middleware";
import { query } from "../db/query";

const router = Router();

router.get("/", requireRoles("USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), asyncHandler(async (_req, res) => {
  const result = await query(
    "SELECT id,code,name,description FROM dbo.ProtectionMechanisms WHERE isActive=1 ORDER BY name"
  );
  res.json(result.recordset);
}));

export default router;
