const test = require("node:test");
const assert = require("node:assert/strict");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

for (const scenario of ["conflict", "email-collision", "update"]) {
  test(`provisioning handles ${scenario} without transferring an account`, async () => {
    const identity = {
      subject: "subject-1", email: "new@arc.agric.za", name: "New Name",
      firstName: null, lastName: null, department: null, title: null, roles: [], groups: []
    };
    const old = {
      id: 1, arcSubject: "subject-1", email: "old@arc.agric.za", displayName: "Old Name",
      firstName: null, lastName: null, department: null, title: null, isActive: true
    };
    const conflicting = { ...old, id: 2, arcSubject: "subject-2", email: identity.email };
    const events = [];
    class Transaction {
      async begin() { events.push("begin"); }
      async commit() { events.push("commit"); }
      async rollback() { events.push("rollback"); }
    }
    class Request {
      input() { return this; }
      async query(statement) {
        events.push(statement);
        if (statement.includes("SELECT id,arcSubject,email")) {
          return { recordset: scenario === "conflict" ? [conflicting] : scenario === "email-collision" ? [old, conflicting] : [old] };
        }
        if (statement.startsWith("UPDATE dbo.users")) {
          return { recordset: [{ ...old, email: identity.email, displayName: identity.name }] };
        }
        if (statement.includes("COUNT(DISTINCT")) return { recordset: [{ count: 1 }] };
        if (statement.includes("SELECT r.name")) return { recordset: [{ name: "USER" }] };
        return { recordset: [] };
      }
    }
    const sql = {
      Transaction, Request, ISOLATION_LEVEL: { SERIALIZABLE: 1 },
      NVarChar: () => ({}), Int: {}, MAX: -1
    };
    const restores = [
      installMock("../dist/db/pool.js", { getPool: async () => ({}), sql }),
      installMock("../dist/config.js", { config: { BOOTSTRAP_ADMIN_EMAIL: "admin@arc.agric.za" } })
    ];
    const path = require.resolve("../dist/auth/userRepository.js");
    delete require.cache[path];
    try {
      const { provisionIdentity } = require(path);
      if (scenario === "update") {
        const user = await provisionIdentity(identity);
        assert.equal(user.email, identity.email);
        assert.equal(user.name, identity.name);
        assert.ok(events.includes("commit"));
        assert.ok(events.some((event) => event.includes("UPDATE dbo.disclosure_inventors SET userId=@userId WHERE userId IS NULL AND arcUsername=@subject")));
      } else {
        await assert.rejects(provisionIdentity(identity), { code: "identity_conflict" });
        assert.ok(events.includes("rollback"));
        assert.ok(!events.some((event) => event.startsWith("UPDATE dbo.users")));
      }
    } finally {
      delete require.cache[path];
      restores.reverse().forEach((restore) => restore());
    }
  });
}
