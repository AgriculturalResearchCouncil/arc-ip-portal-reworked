import { Router } from "express";
import { z } from "zod";
import { requireRoles } from "../auth/middleware";
import { asyncHandler } from "../asyncHandler";
import { getPool, sql } from "../db/pool";
import { query } from "../db/query";
import { HttpError } from "../errors";
import { idSchema, parseBody } from "../validation";
import { addBusinessDays, assignmentNotification } from "../workflow/assignment";

const router = Router();
router.use(requireRoles("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"));

router.get("/", asyncHandler(async (_req, res) => {
  const result = await query(`SELECT a.disclosureId,d.title,d.status,a.managerId,m.displayName AS managerName,
    a.assignedAt,a.acceptedAt,a.cycleStartedAt,a.nextReminderAt,a.escalatedAt
    FROM dbo.disclosure_assignments a JOIN dbo.disclosures d ON d.id=a.disclosureId
    LEFT JOIN dbo.users m ON m.id=a.managerId ORDER BY a.acceptedAt, a.cycleStartedAt`);
  const managers = await query(`SELECT DISTINCT u.id,u.displayName,u.email FROM dbo.users u
    JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
    WHERE u.isActive=1 AND r.name='MANAGER_IP' ORDER BY u.displayName`);
  res.json({ assignments: result.recordset, managers: managers.recordset });
}));

router.put("/:id", asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const { managerId } = parseBody(z.object({ managerId: idSchema }), req.body);
  const tx = new sql.Transaction(await getPool());
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const current = await new sql.Request(tx).input("id", sql.Int, id).query<{ managerId: number | null }>(`
      SELECT a.managerId FROM dbo.disclosure_assignments a WITH (UPDLOCK,HOLDLOCK)
      WHERE a.disclosureId=@id`);
    if (!current.recordset[0]) throw new HttpError(404, "Assignment not found", "not_found");
    if (current.recordset[0].managerId === managerId) throw new HttpError(409, "This manager is already assigned", "workflow_conflict");
    const manager = await new sql.Request(tx).input("manager", sql.Int, managerId).query(`
      SELECT u.id FROM dbo.users u JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
      WHERE u.id=@manager AND u.isActive=1 AND r.name='MANAGER_IP'`);
    if (!manager.recordset[0]) throw new HttpError(422, "Select an active IP manager", "validation_error");
    const now = new Date();
    await new sql.Request(tx).input("id", sql.Int, id).input("manager", sql.Int, managerId)
      .input("actor", sql.Int, req.user!.id).input("now", sql.DateTime2, now)
      .input("reminder", sql.DateTime2, addBusinessDays(now, 2)).input("escalate", sql.DateTime2, addBusinessDays(now, 5))
      .query(`UPDATE dbo.disclosure_assignments SET managerId=@manager,assignedBy=@actor,assignedAt=@now,
        acceptedAt=NULL,cycleStartedAt=@now,nextReminderAt=@reminder,escalateAt=@escalate,escalatedAt=NULL WHERE disclosureId=@id`);
    await assignmentNotification(tx, [managerId], "Disclosure assigned", `Disclosure ${id} is assigned to you for acceptance.`, id);
    await new sql.Request(tx).input("actor", sql.Int, req.user!.id).input("id", sql.Int, id)
      .input("details", sql.NVarChar(sql.MAX), JSON.stringify({ managerId }))
      .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@actor,'disclosure.assignment.update','disclosure',@id,@details)");
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  }
  res.json({ assigned: true });
}));

router.post("/:id/accept", requireRoles("MANAGER_IP"), asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const tx = new sql.Transaction(await getPool());
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const result = await new sql.Request(tx).input("id", sql.Int, id).input("user", sql.Int, req.user!.id).query<{ createdBy: number; displayName: string; email: string; phone: string | null }>(`
      SELECT d.createdBy,u.displayName,u.email,u.phone FROM dbo.disclosure_assignments a WITH (UPDLOCK,HOLDLOCK)
      JOIN dbo.disclosures d ON d.id=a.disclosureId
      JOIN dbo.users u ON u.id=a.managerId AND u.isActive=1
      WHERE a.disclosureId=@id AND a.managerId=@user AND a.acceptedAt IS NULL
        AND EXISTS (SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
          WHERE ur.userId=u.id AND r.name='MANAGER_IP')`);
    if (!result.recordset[0]) throw new HttpError(409, "This disclosure is not awaiting your acceptance", "workflow_conflict");
    await new sql.Request(tx).input("id", sql.Int, id).query("UPDATE dbo.disclosure_assignments SET acceptedAt=SYSUTCDATETIME() WHERE disclosureId=@id");
    await assignmentNotification(tx, [result.recordset[0].createdBy], "Disclosure assignment accepted",
      `An IP manager accepted disclosure ${id}.\nManager: ${result.recordset[0].displayName}\nEmail: ${result.recordset[0].email}\nPhone: ${result.recordset[0].phone?.trim() || "Not available"}`, id);
    await new sql.Request(tx).input("actor", sql.Int, req.user!.id).input("id", sql.Int, id)
      .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId) VALUES(@actor,'disclosure.assignment.accept','disclosure',@id)");
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  }
  res.json({ accepted: true });
}));

export default router;
