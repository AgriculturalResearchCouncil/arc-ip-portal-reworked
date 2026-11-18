import { Router } from "express";
import { asyncHandler } from "../asyncHandler";
import { query } from "../db/query";
import { sql } from "../db/pool";

const router = Router();

router.get("/", asyncHandler(async (req, res) => {
  const disclosures = await query("SELECT COUNT(*) AS total FROM dbo.disclosures WHERE createdBy=@userId",
    (request) => request.input("userId", sql.Int, req.user!.id));
  const assessments = await query("SELECT COUNT(*) AS total FROM dbo.assessments WHERE assessorId=@userId",
    (request) => request.input("userId", sql.Int, req.user!.id));
  const notifications = await query("SELECT COUNT(*) AS unread FROM dbo.notifications WHERE recipientId=@userId AND isRead=0",
    (request) => request.input("userId", sql.Int, req.user!.id));
  res.json({ disclosures: disclosures.recordset[0].total, assessments: assessments.recordset[0].total, unreadNotifications: notifications.recordset[0].unread });
}));

export default router;
