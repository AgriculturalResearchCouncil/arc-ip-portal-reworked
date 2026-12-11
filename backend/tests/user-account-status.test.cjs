const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

for (const scenario of ["last-active-admin", "another-active-admin", "inactive-admin"]) {
  test(`administrator role removal is transactional: ${scenario}`, async () => {
    let commits = 0;
    let rollbacks = 0;
    let deleted = false;
    let countQueries = 0;
    class Transaction {
      async begin(level) { assert.equal(level, "serializable"); }
      async commit() { commits++; }
      async rollback() { rollbacks++; }
    }
    class Request {
      input() { return this; }
      async query(statement) {
        if (statement.startsWith("SELECT id,isActive")) {
          return { recordset: [{ id: 1, isActive: scenario !== "inactive-admin" }] };
        }
        if (statement.startsWith("SELECT r.name")) return { recordset: [{ name: "ADMIN" }, { name: "USER" }] };
        if (statement.includes("SELECT COUNT(*) AS count")) {
          countQueries++;
          return { recordset: [{ count: scenario === "last-active-admin" ? 1 : 2 }] };
        }
        if (statement.startsWith("DELETE ur")) {
          deleted = true;
          return { recordset: [{ userId: 1 }] };
        }
        throw new Error(`Unexpected transaction query: ${statement}`);
      }
    }
    const restores = [
      installMock("../src/db/pool.js", { getPool: async () => ({}), sql: {
        Transaction, Request, Int: "int", NVarChar: () => "nvarchar", ISOLATION_LEVEL: { SERIALIZABLE: "serializable" }
      } }),
      installMock("../src/db/query.js", { query: async () => ({ recordset: [{ name: "USER" }] }) }),
      installMock("../src/audit.js", { auditMutation: async () => {} })
    ];
    const routePath = require.resolve("../src/routes/users.js");
    delete require.cache[routePath];
    const app = express();
    app.use((req, _res, next) => { req.user = { id: 2, roles: ["ADMIN"] }; next(); });
    app.use("/users", require(routePath).default);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ code: error.code }));
    const server = await new Promise((resolve) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/users/1/roles/ADMIN`, { method: "DELETE" });
      if (scenario === "last-active-admin") {
        assert.equal(response.status, 409);
        assert.equal(deleted, false);
        assert.equal(commits, 0);
        assert.equal(rollbacks, 1);
      } else {
        assert.equal(response.status, 200);
        assert.equal(deleted, true);
        assert.equal(commits, 1);
        assert.equal(rollbacks, 0);
      }
      assert.equal(countQueries, scenario === "inactive-admin" ? 0 : 1);
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      delete require.cache[routePath];
      restores.reverse().forEach((restore) => restore());
    }
  });
}

for (const scenario of ["last-active-admin", "another-active-admin", "non-admin", "reactivation", "self", "self-with-roles"]) {
  test(`account status update: ${scenario}`, async () => {
    let active = scenario !== "reactivation";
    let commits = 0;
    let rollbacks = 0;
    let adminCountQueries = 0;
    const auditEvents = [];
    class Transaction {
      async begin() {}
      async commit() { commits++; }
      async rollback() { rollbacks++; }
    }
    class Request {
      constructor() { this.inputs = {}; }
      input(name, _type, value) { this.inputs[name] = value; return this; }
      async query(statement) {
        if (statement.includes("SELECT u.id,u.isActive")) {
          return { recordset: [{ id: 1, isActive: active, isAdmin: scenario !== "non-admin" }] };
        }
        if (statement.includes("SELECT COUNT(*) AS count")) {
          adminCountQueries++;
          return { recordset: [{ count: scenario === "last-active-admin" ? 1 : 2 }] };
        }
        if (statement.startsWith("UPDATE dbo.users")) {
          active = this.inputs.isActive;
          return { recordset: [] };
        }
        throw new Error(`Unexpected transaction query: ${statement}`);
      }
    }
    const restores = [
      installMock("../src/db/pool.js", { getPool: async () => ({}), sql: {
        Transaction, Request, Int: "int", Bit: "bit", ISOLATION_LEVEL: { SERIALIZABLE: "serializable" }
      } }),
      installMock("../src/db/query.js", { query: async () => ({ recordset: [{
        id: 1, email: "admin@example.test", displayName: "Admin", isActive: active,
        roleNames: "ADMIN"
      }] }) }),
      installMock("../src/audit.js", { auditMutation: async (_user, action) => { auditEvents.push(action); } })
    ];
    const routePath = require.resolve("../src/routes/users.js");
    delete require.cache[routePath];
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = { id: scenario.startsWith("self") ? 1 : 2, roles: ["ADMIN"] }; next(); });
    app.use("/users", require(routePath).default);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ code: error.code }));
    const server = await new Promise((resolve) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/users/1`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(scenario === "self-with-roles"
          ? { isActive: false, roles: ["USER"] }
          : { isActive: scenario === "reactivation" })
      });
      if (scenario.startsWith("self")) {
        assert.equal(response.status, 403);
        assert.equal((await response.json()).code, "self_deactivation_forbidden");
        assert.equal(active, true);
        assert.equal(commits, 0);
        assert.equal(rollbacks, 0);
        assert.equal(adminCountQueries, 0);
        assert.deepEqual(auditEvents, []);
      } else if (scenario === "last-active-admin") {
        assert.equal(response.status, 409);
        assert.equal((await response.json()).code, "workflow_conflict");
        assert.equal(active, true);
        assert.equal(commits, 0);
        assert.equal(rollbacks, 1);
        assert.deepEqual(auditEvents, []);
      } else {
        assert.equal(response.status, 200);
        assert.equal((await response.json()).user.isActive, scenario === "reactivation");
        assert.equal(active, scenario === "reactivation");
        assert.equal(commits, 1);
        assert.equal(rollbacks, 0);
        assert.equal(adminCountQueries, scenario === "another-active-admin" ? 1 : 0);
        assert.deepEqual(auditEvents, ["user.admin.update"]);
      }
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      delete require.cache[routePath];
      restores.reverse().forEach((restore) => restore());
    }
  });
}
