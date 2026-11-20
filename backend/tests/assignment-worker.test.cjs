const test = require("node:test");
const assert = require("node:assert/strict");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

for (const mode of ["unassigned", "assigned", "notification failure"]) {
  test(`assignment reminder worker: ${mode}`, async () => {
    const calls = [];
    const now = new Date("2026-11-20T13:00:00Z");
    const row = { disclosureId: 7, managerId: mode === "assigned" ? 4 : null,
      nextReminderAt: new Date("2026-11-19T13:00:00Z"), escalateAt: new Date("2026-11-19T13:00:00Z"), escalatedAt: null };
    class Transaction {
      async begin() { calls.push("begin"); }
      async commit() { calls.push("commit"); }
      async rollback() { calls.push("rollback"); }
    }
    class Request {
      input() { return this; }
      async query(statement) {
        calls.push(statement);
        if (statement.includes("SELECT TOP 1")) return { recordset: [row] };
        return { recordset: [] };
      }
    }
    const recipients = async (_tx, role) => role === "MANAGER_IP" ? [4, 5] : [9];
    const notify = async (_tx, ids, title) => {
      calls.push({ ids, title });
      if (mode === "notification failure") throw new Error("notification failed");
    };
    const restores = [
      installMock("../dist/db/pool.js", { getPool: async () => ({}), sql: {
        Transaction, Request, ISOLATION_LEVEL: { SERIALIZABLE: 4 }, Int: "int", DateTime2: "datetime"
      } }),
      installMock("../dist/workflow/assignment.js", {
        roleRecipients: recipients, assignmentNotification: notify, addBusinessDays: () => new Date("2026-11-24T13:00:00Z")
      })
    ];
    const path = require.resolve("../dist/workflow/assignmentWorker.js");
    delete require.cache[path];
    try {
      const { processAssignmentReminder } = require(path);
      if (mode === "notification failure") {
        await assert.rejects(processAssignmentReminder(now), /notification failed/);
        assert.ok(calls.includes("rollback"));
        assert.ok(!calls.includes("commit"));
      } else {
        assert.equal(await processAssignmentReminder(now), true);
        assert.deepEqual(calls.filter((item) => typeof item === "object"), [
          { ids: mode === "assigned" ? [4] : [4, 5], title: "Disclosure assignment reminder" },
          { ids: [9], title: "Disclosure assignment escalation" }
        ]);
        assert.ok(calls.includes("commit"));
        assert.equal(calls.filter((item) => typeof item === "string" && item.includes("UPDATE dbo.disclosure_assignments")).length, 2);
      }
    } finally {
      delete require.cache[path];
      restores.reverse().forEach((restore) => restore());
    }
  });
}
