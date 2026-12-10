const test = require("node:test");
const assert = require("node:assert/strict");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

for (const scenario of ["disabled", "assigned", "unavailable", "failure"]) {
  test(`manager acceptance returns a correct result when automatic assignment is ${scenario}`, async () => {
    const express = require("express");
    const notifications = [];
    let commits = 0;
    let rollbacks = 0;
    class Transaction {
      async begin() {}
      async commit() { commits++; }
      async rollback() { rollbacks++; }
    }
    class Request {
      input() { return this; }
      async query(statement) {
        if (statement.includes("SELECT d.createdBy")) return { recordset: [{
          createdBy: 2, displayName: "Manager", email: "manager@example.test", phone: null
        }] };
        if (statement.includes("SELECT cycleStartedAt")) return { recordset: [{ cycleStartedAt: new Date("2026-01-01T00:00:00Z") }] };
        if (statement.includes("UPDATE dbo.disclosure_assignments") || statement.includes("INSERT dbo.audit_events")) return { recordset: [] };
        throw new Error("Unexpected acceptance query");
      }
    }
    const restores = [
      installMock("../src/auth/middleware.js", { requireRoles: () => (_req, _res, next) => next() }),
      installMock("../src/db/pool.js", { getPool: async () => ({}), sql: {
        Transaction, Request, Int: "int", ISOLATION_LEVEL: { SERIALIZABLE: "serializable" }
      } }),
      installMock("../src/config.js", { config: { AUTO_DISCLOSURE_ASSIGNMENT_ENABLED: scenario !== "disabled" } }),
      installMock("../src/workflow/assignment.js", {
        assignmentNotification: async (_tx, _recipients, title) => { notifications.push(title); },
        roleRecipients: async () => [3],
        assignDisclosureOfficer: async () => {
          if (scenario === "failure") throw new Error("assignment failed");
          return scenario === "assigned"
            ? { changed: true, assignment: { officerId: 7 }, historyId: 10 }
            : { changed: false, assignment: null };
        }
      })
    ];
    const routePath = require.resolve("../src/routes/assignments.js");
    delete require.cache[routePath];
    const app = express();
    app.use((req, _res, next) => { req.user = { id: 3, roles: ["MANAGER_IP"] }; next(); });
    app.use("/assignments", require(routePath).default);
    app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }));
    const server = await new Promise((resolve) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/assignments/5/accept`, { method: "POST" });
      if (scenario === "failure") {
        assert.equal(response.status, 500);
        assert.equal(commits, 0);
        assert.equal(rollbacks, 1);
      } else {
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
          accepted: true, officerAssignment: scenario === "assigned" ? { officerId: 7 } : null
        });
        assert.equal(commits, 1);
        assert.equal(rollbacks, 0);
        assert.ok(notifications.includes("Disclosure assignment accepted"));
        if (scenario === "unavailable") assert.ok(notifications.includes("Disclosure officer assignment failed"));
        if (scenario === "assigned") assert.ok(notifications.includes("Disclosure officer assigned"));
      }
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      delete require.cache[routePath];
      restores.reverse().forEach((restore) => restore());
    }
  });
}
