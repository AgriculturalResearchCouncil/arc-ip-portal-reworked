"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.processAssignmentReminder = processAssignmentReminder;
exports.startAssignmentWorker = startAssignmentWorker;
const pool_1 = require("../db/pool");
const assignment_1 = require("./assignment");
async function processAssignmentReminder(now = new Date()) {
    const tx = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await tx.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const result = await new pool_1.sql.Request(tx).input("now", pool_1.sql.DateTime2, now).query(`SELECT TOP 1 a.disclosureId,a.managerId,a.nextReminderAt,a.escalateAt,a.escalatedAt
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
            const blocked = await new pool_1.sql.Request(tx).input("now", pool_1.sql.DateTime2, now).query(`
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
            const activeManagers = await (0, assignment_1.roleRecipients)(tx, "MANAGER_IP");
            const recipients = item.managerId === null ? activeManagers : activeManagers.filter((id) => id === item.managerId);
            if (recipients.length) {
                await (0, assignment_1.assignmentNotification)(tx, recipients, "Disclosure assignment reminder", `Disclosure ${item.disclosureId} is awaiting ${item.managerId === null ? "assignment" : "acceptance"}.`, item.disclosureId);
                await new pool_1.sql.Request(tx).input("id", pool_1.sql.Int, item.disclosureId).input("next", pool_1.sql.DateTime2, (0, assignment_1.addBusinessDays)(now, 2))
                    .query("UPDATE dbo.disclosure_assignments SET nextReminderAt=@next WHERE disclosureId=@id");
                processed = true;
            }
            else {
                console.error("No active IP manager available for assignment reminder", { disclosureId: item.disclosureId });
            }
        }
        if (!item.escalatedAt && item.escalateAt <= now) {
            const recipients = await (0, assignment_1.roleRecipients)(tx, "SENIOR_MANAGER");
            if (recipients.length) {
                await (0, assignment_1.assignmentNotification)(tx, recipients, "Disclosure assignment escalation", `Disclosure ${item.disclosureId} is still awaiting ${item.managerId === null ? "assignment" : "acceptance"}.`, item.disclosureId);
                await new pool_1.sql.Request(tx).input("id", pool_1.sql.Int, item.disclosureId).input("now", pool_1.sql.DateTime2, now)
                    .query("UPDATE dbo.disclosure_assignments SET escalatedAt=@now WHERE disclosureId=@id");
                processed = true;
            }
            else {
                console.error("No active senior manager available for assignment escalation", { disclosureId: item.disclosureId });
            }
        }
        await tx.commit();
        return processed;
    }
    catch (error) {
        await tx.rollback();
        throw error;
    }
}
function startAssignmentWorker() {
    let stopped = false;
    let timer;
    let running;
    function run() {
        running = processAssignmentReminder().then((processed) => {
            if (!stopped)
                timer = setTimeout(run, processed ? 0 : 60000);
        }).catch((error) => {
            console.error("Assignment reminder worker failed", error);
            if (!stopped)
                timer = setTimeout(run, 60000);
        });
    }
    run();
    return async () => { stopped = true; if (timer)
        clearTimeout(timer); await running; };
}
