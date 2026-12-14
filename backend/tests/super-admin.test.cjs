const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

async function requestAs(actorRoles, initialRoles, method, path, body, activeSuperAdmins = 2) {
  const roles = new Set(initialRoles);
  const roleIds = { USER: 1, ADMIN: 2, SUPER_ADMIN: 3 };
  const namesById = Object.fromEntries(Object.entries(roleIds).map(([name, id]) => [id, name]));
  class Transaction {
    async begin() {}
    async commit() {}
    async rollback() {}
  }
  class Request {
    constructor() { this.inputs = {}; }
    input(name, _type, value) { this.inputs[name] = value; return this; }
    async query(statement) {
      if (statement.includes("SELECT u.id,u.isActive")) {
        return { recordset: [{ id: 1, isActive: true, isAdmin: roles.has("ADMIN"), isSuperAdmin: roles.has("SUPER_ADMIN") }] };
      }
      if (statement.startsWith("SELECT id,isActive")) return { recordset: [{ id: 1, isActive: true }] };
      if (statement.startsWith("SELECT id FROM dbo.users")) return { recordset: [{ id: 1 }] };
      if (statement.startsWith("SELECT r.name")) return { recordset: [...roles].map((name) => ({ name })) };
      if (statement.includes("SELECT COUNT(*) AS count")) return { recordset: [{ count: activeSuperAdmins }] };
      if (statement.startsWith("SELECT id FROM dbo.Roles")) return { recordset: [{ id: roleIds[this.inputs.name] }] };
      if (statement.startsWith("IF NOT EXISTS(SELECT 1 FROM dbo.UserRoles")) {
        roles.add(namesById[this.inputs.roleId]);
        return { recordset: [] };
      }
      if (statement.startsWith("DELETE ur")) {
        const existed = roles.delete(this.inputs.role);
        return { recordset: existed ? [{ userId: 1 }] : [] };
      }
      throw new Error(`Unexpected transaction query: ${statement}`);
    }
  }
  const restores = [
    installMock("../src/db/pool.js", { getPool: async () => ({}), sql: {
      Transaction, Request, Int: "int", Bit: "bit", NVarChar: () => "nvarchar",
      ISOLATION_LEVEL: { SERIALIZABLE: "serializable" }
    } }),
    installMock("../src/db/query.js", { query: async () => ({ recordset: [...roles].map((name) => ({ name })) }) }),
    installMock("../src/audit.js", { auditMutation: async () => {} })
  ];
  const routePath = require.resolve("../src/routes/users.js");
  delete require.cache[routePath];
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = { id: 2, roles: actorRoles }; next(); });
  app.use("/users", require(routePath).default);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ code: error.code }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: { "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: response.status, body: await response.json(), roles: [...roles] };
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    delete require.cache[routePath];
    restores.reverse().forEach((restore) => restore());
  }
}

test("ordinary administrators cannot grant super administrator through any user endpoint", async () => {
  const attempts = [
    ["POST", "/users", { arcSubject: "new", email: "new@example.test", displayName: "New", role: "SUPER_ADMIN" }],
    ["POST", "/users/1/roles", { role: "SUPER_ADMIN" }],
    ["PUT", "/users/1/roles", { roles: ["USER", "ADMIN", "SUPER_ADMIN"] }],
    ["PATCH", "/users/1", { roles: ["USER", "ADMIN", "SUPER_ADMIN"] }]
  ];
  for (const [method, path, body] of attempts) {
    const result = await requestAs(["ADMIN"], ["USER"], method, path, body);
    assert.equal(result.status, 403, `${method} ${path}`);
    assert.deepEqual(result.roles, ["USER"]);
  }
});

test("ordinary administrators cannot remove or deactivate a super administrator", async () => {
  const attempts = [
    ["DELETE", "/users/1/roles/SUPER_ADMIN"],
    ["PUT", "/users/1/roles", { roles: ["USER", "ADMIN"] }],
    ["PATCH", "/users/1", { roles: ["USER", "ADMIN"] }],
    ["PATCH", "/users/1", { isActive: false }]
  ];
  for (const [method, path, body] of attempts) {
    const result = await requestAs(["ADMIN"], ["USER", "ADMIN", "SUPER_ADMIN"], method, path, body);
    assert.equal(result.status, 403, `${method} ${path}`);
    assert.deepEqual(result.roles, ["USER", "ADMIN", "SUPER_ADMIN"]);
  }
});

test("super administrators can grant and remove the role while retaining administrator access", async () => {
  const granted = await requestAs(["ADMIN", "SUPER_ADMIN"], ["USER"], "POST", "/users/1/roles", { role: "SUPER_ADMIN" });
  assert.equal(granted.status, 201);
  assert.deepEqual(granted.roles, ["USER", "ADMIN", "SUPER_ADMIN"]);
  const removed = await requestAs(["ADMIN", "SUPER_ADMIN"], granted.roles, "DELETE", "/users/1/roles/SUPER_ADMIN");
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.roles, ["USER", "ADMIN"]);
  const adminRemoval = await requestAs(["ADMIN", "SUPER_ADMIN"], granted.roles, "DELETE", "/users/1/roles/ADMIN");
  assert.equal(adminRemoval.status, 409);
});

test("the last active super administrator cannot be removed or deactivated", async () => {
  const attempts = [
    ["DELETE", "/users/1/roles/SUPER_ADMIN"],
    ["PUT", "/users/1/roles", { roles: ["USER", "ADMIN"] }],
    ["PATCH", "/users/1", { roles: ["USER", "ADMIN"] }],
    ["PATCH", "/users/1", { isActive: false }]
  ];
  for (const [method, path, body] of attempts) {
    const result = await requestAs(["ADMIN", "SUPER_ADMIN"], ["USER", "ADMIN", "SUPER_ADMIN"], method, path, body, 1);
    assert.equal(result.status, 409, `${method} ${path}`);
    assert.equal(result.body.code, "last_super_admin");
    assert.deepEqual(result.roles, ["USER", "ADMIN", "SUPER_ADMIN"]);
  }
});
