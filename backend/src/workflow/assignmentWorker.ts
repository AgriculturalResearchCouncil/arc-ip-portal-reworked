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
      JOIN dbo.disclosures d ON d.id=a.disclosureId
      WHERE a.acceptedAt IS NULL AND d.status IN ('SUBMITTED','UNDER_REVIEW')
      AND (a.nextReminderAt<=@now OR (a.escalatedAt IS NULL AND a.escalateAt<=@now))
      ORDER BY a.cycleStartedAt,a.disclosureId`);
    const item = result.recordset[0];
    if (!item) {
      await tx.commit();
      return false;
    }
    if (item.nextReminderAt <= now) {
      const recipients = item.managerId === null ? await roleRecipients(tx, "MANAGER_IP") : [item.managerId];
      await assignmentNotification(tx, recipients, "Disclosure assignment reminder",
        `Disclosure ${item.disclosureId} is awaiting ${item.managerId === null ? "assignment" : "acceptance"}.`, item.disclosureId);
      await new sql.Request(tx).input("id", sql.Int, item.disclosureId).input("next", sql.DateTime2, addBusinessDays(now, 2))
        .query("UPDATE dbo.disclosure_assignments SET nextReminderAt=@next WHERE disclosureId=@id");
    }
    if (!item.escalatedAt && item.escalateAt <= now) {
      await assignmentNotification(tx, await roleRecipients(tx, "SENIOR_MANAGER"), "Disclosure assignment escalation",
        `Disclosure ${item.disclosureId} is still awaiting ${item.managerId === null ? "assignment" : "acceptance"}.`, item.disclosureId);
      await new sql.Request(tx).input("id", sql.Int, item.disclosureId).input("now", sql.DateTime2, now)
        .query("UPDATE dbo.disclosure_assignments SET escalatedAt=@now WHERE disclosureId=@id");
    }
    await tx.commit();
    return true;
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
