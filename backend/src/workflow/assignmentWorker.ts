import { getPool, sql } from "../db/pool";
import { addBusinessDays, assignmentNotification, roleRecipients } from "./assignment";

export async function processAssignmentReminder(now = new Date()): Promise<boolean> {
  const tx = new sql.Transaction(await getPool());
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const result = await new sql.Request(tx).input("now", sql.DateTime2, now).query<{
      disclosureId: number; managerId: number | null; nextReminderAt: Date; escalateAt: Date; escalatedAt: Date | null;
    }>(`SELECT TOP 1 a.disclosureId,a.managerId,a.nextReminderAt,a.escalateAt,a.escalatedAt
      FROM dbo.disclosure_assignments a WITH (UPDLOCK,HOLDLOCK)
      WHERE a.acceptedAt IS NULL
      AND ((a.nextReminderAt<=@now AND EXISTS (
        SELECT 1 FROM dbo.users u JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
        WHERE u.isActive=1 AND r.name='MANAGER_IP' AND (a.managerId IS NULL OR a.managerId=u.id)))
      OR (a.escalatedAt IS NULL AND a.escalateAt<=@now AND EXISTS (
        SELECT 1 FROM dbo.users u JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
        WHERE u.isActive=1 AND r.name='SENIOR_MANAGER')))
      ORDER BY a.cycleStartedAt,a.disclosureId`);
    const item = result.recordset[0];
    if (!item) {
      const blocked = await new sql.Request(tx).input("now", sql.DateTime2, now).query<{ count: number }>(`
        SELECT COUNT(*) AS count FROM dbo.disclosure_assignments
        WHERE acceptedAt IS NULL AND (nextReminderAt<=@now OR (escalatedAt IS NULL AND escalateAt<=@now))`);
      if (blocked.recordset[0].count) {
        console.error("Assignment reminders or escalations are overdue but have no active eligible recipient", { count: blocked.recordset[0].count });
      }
      await tx.commit();
      return false;
    }
    let processed = false;
    if (item.nextReminderAt <= now) {
      const activeManagers = await roleRecipients(tx, "MANAGER_IP");
      const recipients = item.managerId === null ? activeManagers : activeManagers.filter((id) => id === item.managerId);
      if (recipients.length) {
        await assignmentNotification(tx, recipients, "Disclosure assignment reminder",
          `Disclosure ${item.disclosureId} is awaiting ${item.managerId === null ? "assignment" : "acceptance"}.`, item.disclosureId);
        await new sql.Request(tx).input("id", sql.Int, item.disclosureId).input("next", sql.DateTime2, addBusinessDays(now, 2))
          .query("UPDATE dbo.disclosure_assignments SET nextReminderAt=@next WHERE disclosureId=@id");
        processed = true;
      } else {
        console.error("No active IP manager available for assignment reminder", { disclosureId: item.disclosureId });
      }
    }
    if (!item.escalatedAt && item.escalateAt <= now) {
      const recipients = await roleRecipients(tx, "SENIOR_MANAGER");
      if (recipients.length) {
        await assignmentNotification(tx, recipients, "Disclosure assignment escalation",
          `Disclosure ${item.disclosureId} is still awaiting ${item.managerId === null ? "assignment" : "acceptance"}.`, item.disclosureId);
        await new sql.Request(tx).input("id", sql.Int, item.disclosureId).input("now", sql.DateTime2, now)
          .query("UPDATE dbo.disclosure_assignments SET escalatedAt=@now WHERE disclosureId=@id");
        processed = true;
      } else {
        console.error("No active senior manager available for assignment escalation", { disclosureId: item.disclosureId });
      }
    }
    await tx.commit();
    return processed;
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

export function startAssignmentWorker(): () => Promise<void> {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  function run(): void {
    running = processAssignmentReminder().then((processed) => {
      if (!stopped) timer = setTimeout(run, processed ? 0 : 60000);
    }).catch((error: unknown) => {
      console.error("Assignment reminder worker failed", error);
      if (!stopped) timer = setTimeout(run, 60000);
    });
  }
  run();
  return async () => { stopped = true; if (timer) clearTimeout(timer); await running; };
}
