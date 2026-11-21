const test = require("node:test");
const assert = require("node:assert/strict");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

test("me returns the identity validated by authentication middleware", async () => {
  const express = require("express");
  const user = { id: 8, subject: "user", email: "user@arc.agric.za", name: "User", campus: "iscw", roles: ["USER"] };
  const restores = [
    installMock("../dist/auth/middleware.js", { authenticate: (req, _res, next) => { req.user = user; next(); } }),
    installMock("../dist/auth/arcAuthClient.js", { arcAuthClient: {
      me: async () => { throw new Error("Unvalidated identity must not be used"); }
    } }),
    installMock("../dist/auth/userRepository.js", {
      provisionIdentity: async () => { throw new Error("Must not provision an unvalidated identity"); }
    })
  ];
  const routePath = require.resolve("../dist/routes/auth.js");
  delete require.cache[routePath];
  const app = express();
  app.use("/auth", require(routePath).default);
  app.use((err, _req, res, _next) => res.status(err.status || 500).json({ error: err.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/auth/me`, {
      headers: { authorization: "Bearer example" }
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.user.id, user.id);
    assert.equal(body.user.email, user.email);
    assert.equal(body.user.username, "user");
    assert.equal(body.user.campus, "iscw");
    assert.deepEqual(body.roles, user.roles);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    delete require.cache[routePath];
    restores.reverse().forEach((restore) => restore());
  }
});

for (const matching of [true, false]) {
  test(`login ${matching ? "synchronizes matching phone" : "rejects mismatched login email"}`, async () => {
    const express = require("express");
    const statements = [];
    const inputs = {};
    let provisions = 0;
    const identity = { subject: "subject-1", email: "user@arc.agric.za", name: "User", roles: [], groups: [] };
    const user = { ...identity, id: 8, isActive: true, roles: ["USER"] };
    const restores = [
      installMock("../dist/auth/arcAuthClient.js", { arcAuthClient: {
        login: async () => ({ token: "test-token", expiresIn: "8h", user: {
          email: matching ? "user@arc.agric.za" : "other@arc.agric.za", phone: "(012) 123-4567"
        } }),
        validate: async () => identity
      } }),
      installMock("../dist/auth/userRepository.js", { provisionIdentity: async () => { provisions++; return user; } }),
      installMock("../dist/db/query.js", { query: async (statement, bind) => {
        statements.push(statement);
        const request = { input: (name, _type, value) => { inputs[name] = value; return request; } };
        bind(request);
        return { rowsAffected: [1] };
      } })
    ];
    const routePath = require.resolve("../dist/routes/auth.js");
    delete require.cache[routePath];
    const app = express();
    app.use(express.json());
    app.use("/auth", require(routePath).default);
    app.use((err, _req, res, _next) => res.status(err.status || 500).json({ error: err.message }));
    const server = await new Promise((resolve) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    const previousError = console.error;
    console.error = () => {};
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/auth/login`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "test", password: "example" })
      });
      assert.equal(response.status, matching ? 200 : 502, await response.clone().text());
      assert.equal(provisions, matching ? 1 : 0);
      assert.equal(statements.length, matching ? 1 : 0);
      if (matching) {
        assert.match(statements[0], /id=@id AND arcSubject=@subject AND isActive=1/);
        assert.equal(inputs.phone, "(012) 123-4567");
        assert.equal(inputs.subject, "subject-1");
        assert.equal(inputs.id, 8);
        assert.equal((await response.json()).user.username, "subject-1");
      }
    } finally {
      console.error = previousError;
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      delete require.cache[routePath];
      restores.reverse().forEach((restore) => restore());
    }
  });
}
