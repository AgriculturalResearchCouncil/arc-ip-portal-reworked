const test = require("node:test");
const assert = require("node:assert/strict");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

test("ARC inventor signing requires the selected entry to match the authenticated user", async () => {
  const express = require("express");
  let actor = { id: 8, subject: "inventor", roles: ["USER"] };
  const signed = [];
  const restores = [
    installMock("../src/auth/middleware.js", { requireRoles: () => (_req, _res, next) => next() }),
    installMock("../src/audit.js", { auditMutation: async () => {} }),
    installMock("../src/db/query.js", { query: async (statement, bind) => {
      const inputs = {};
      const request = { input: (name, _type, value) => { inputs[name] = value; return request; } };
      bind(request);
      assert.match(statement, /i\.userId=@userId/);
      assert.match(statement, /i\.arcUsername=@subject/);
      assert.match(statement, /i\.signedAt IS NULL AND d\.status='DRAFT'/);
      const valid = inputs.id === 10 && inputs.inventorId === 3 && inputs.userId === 8 && inputs.subject === "inventor";
      if (valid) signed.push(inputs);
      return { recordset: valid ? [{ id: 3 }] : [] };
    } })
  ];
  const routePath = require.resolve("../src/routes/disclosures.js");
  delete require.cache[routePath];
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = actor; next(); });
  app.use("/disclosures", require(routePath).default);
  app.use((err, _req, res, _next) => res.status(err.status || 500).json({ error: err.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });

  await test("ARC inventor drafts verify directory username and cannot be pre-signed", async () => {
    const express = require("express");
    const inserts = [];
    const externalInserts = [];
    let existingTotal = 0;
    const realSql = require("../src/db/pool.js").sql;
    class Transaction {
      async begin() {}
      async commit() {}
      async rollback() {}
    }
    class Request {
      constructor() { this.inputs = {}; }
      input(name, _type, value) { this.inputs[name] = value; return this; }
      async query(statement) {
        if (statement.includes("WITH (UPDLOCK,HOLDLOCK)")) return { recordset: [{ status: "DRAFT", createdBy: 8 }] };
        if (statement.includes("SUM(contribution)")) return { recordset: [{ total: existingTotal }] };
        if (statement.includes("INSERT dbo.disclosure_inventors")) {
          inserts.push(this.inputs);
          return { recordset: [{ id: 3 }] };
        }
        if (statement.includes("INSERT dbo.disclosure_external_parties")) {
          externalInserts.push(this.inputs);
          return { recordset: [{ id: 4 }] };
        }
        throw new Error(`Unexpected transaction query: ${statement}`);
      }
    }
    const restores = [
      installMock("../src/auth/middleware.js", { requireRoles: () => (_req, _res, next) => next() }),
      installMock("../src/db/pool.js", { getPool: async () => ({}), sql: { ...realSql, Transaction, Request } }),
      installMock("../src/auth/arcAuthClient.js", { arcAuthClient: {
        searchUsers: async (username, authorization) => {
          assert.equal(authorization, "Bearer test-token");
          return { users: username === "inventor" ? [{ username: "inventor", name: "Directory Name" }] : [], truncated: false };
        }
      } }),
      installMock("../src/audit.js", { auditMutation: async () => {} }),
      installMock("../src/db/query.js", { query: async (statement, bind) => {
        const inputs = {};
        const request = { input: (name, _type, value) => { inputs[name] = value; return request; } };
        bind(request);
        if (statement.startsWith("SELECT status,createdBy")) return { recordset: [{ status: "DRAFT", createdBy: 8 }] };
        if (statement.includes("SELECT d.*,pm.name")) return { recordset: [{ id: 10, createdBy: 8 }] };
        if (statement.includes("SELECT 1 WHERE EXISTS")) return { recordset: [{ hasAccess: 1 }] };
        if (statement.includes("FROM dbo.disclosure_inventors i JOIN dbo.users")) {
          assert.match(statement, /i\.idPassport/);
          return { recordset: [{ id: 3, idPassport: "ID-123", contribution: 60 }] };
        }
        if (statement.includes("FROM dbo.disclosure_inventors WHERE disclosureId")) {
          assert.match(statement, /idPassport/);
          return { recordset: [] };
        }
        if (statement.includes("FROM dbo.disclosure_external_parties")) {
          assert.match(statement, /idPassport,nationality,contribution AS contributionPercent/);
          return { recordset: [{ id: 4, company: "Company", idPassport: "P-456", nationality: "ZW", contributionPercent: 40 }] };
        }
        throw new Error(`Unexpected query: ${statement}`);
      } })
    ];
    const routePath = require.resolve("../src/routes/disclosures.js");
    delete require.cache[routePath];
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = { id: 8, roles: ["USER"] }; next(); });
    app.use("/disclosures", require(routePath).default);
    app.use((err, _req, res, _next) => res.status(err.status || 500).json({ error: err.message }));
    const server = await new Promise((resolve) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    const send = (body) => fetch(`http://127.0.0.1:${server.address().port}/disclosures/10/inventors`, {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer test-token" },
      body: JSON.stringify({ fullName: "Untrusted Name", contributionPercent: 100, ...body })
    });
    try {
      assert.equal((await send({ arcUsername: "unknown" })).status, 422);
      assert.equal((await send({ arcUsername: "inventor", signatureBase64: "abc", signatureContentType: "image/png" })).status, 400);
      assert.equal((await send({ arcUsername: "inventor", signatureDate: "2026-11-20" })).status, 400);
      assert.equal((await send({ arcUsername: "inventor", idPassport: " ID-123 " })).status, 201);
      assert.equal(inserts.length, 1);
      assert.equal(inserts[0].name, "Directory Name");
      assert.equal(inserts[0].arcUsername, "inventor");
      assert.equal(inserts[0].idPassport, "ID-123");
      assert.equal(inserts[0].signature, null);
      const signatureBase64 = Buffer.from("89504e470d0a1a0a", "hex").toString("base64");
      assert.equal((await send({ signatureBase64, signatureContentType: "image/png", signatureDate: "2026-02-30", signaturePlace: "Pretoria" })).status, 400);
      assert.equal((await send({ signatureBase64, signatureContentType: "image/png", signatureDate: "2026-11-20", signaturePlace: " Pretoria " })).status, 201);
      assert.equal(inserts[1].signatureDate.toISOString(), "2026-11-20T00:00:00.000Z");
      assert.equal(inserts[1].signaturePlace, "Pretoria");
      const sendExternal = (body) => fetch(`http://127.0.0.1:${server.address().port}/disclosures/10/external-parties`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
      });
      existingTotal = 60;
      assert.equal((await sendExternal({ fullName: "Partner", contributionPercent: 40.001 })).status, 400);
      assert.equal((await sendExternal({ fullName: "Partner", contributionPercent: 41 })).status, 409);
      assert.equal((await sendExternal({ fullName: "Partner", company: "Company", idPassport: " P-456 ", nationality: "ZW", contributionPercent: 40 })).status, 201);
      assert.equal(externalInserts.length, 1);
      assert.equal(externalInserts[0].idPassport, "P-456");
      assert.equal(externalInserts[0].nationality, "ZW");
      assert.equal(externalInserts[0].contribution, 40);
      const details = await (await fetch(`http://127.0.0.1:${server.address().port}/disclosures/10`)).json();
      assert.equal(details.inventors[0].idPassport, "ID-123");
      assert.deepEqual(details.externalParties[0], { id: 4, company: "Company", idPassport: "P-456", nationality: "ZW", contributionPercent: 40 });
      existingTotal = 50;
      assert.equal((await send({ arcUsername: "inventor", contributionPercent: 51 })).status, 409);
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      delete require.cache[routePath];
      restores.reverse().forEach((restore) => restore());
    }
  });
  const send = (signature, details = {}) => fetch(`http://127.0.0.1:${server.address().port}/disclosures/10/inventors/3/sign`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ signatureBase64: signature, signatureContentType: "image/png", ...details })
  });
  try {
    const png = Buffer.from("89504e470d0a1a0a", "hex").toString("base64");
    actor = { id: 9, subject: "other", roles: ["USER"] };
    assert.equal((await send(png)).status, 403);
    actor = { id: 8, subject: "inventor", roles: ["USER"] };
    assert.equal((await send("not-a-png")).status, 415);
    assert.equal((await send(png, { signatureDate: "2026-02-30" })).status, 400);
    assert.equal((await send(png, { signatureDate: "2026-11-20", signaturePlace: " Cape Town " })).status, 200);
    assert.equal(signed.length, 1);
    assert.equal(signed[0].subject, "inventor");
    assert.equal(signed[0].signatureDate.toISOString(), "2026-11-20T00:00:00.000Z");
    assert.equal(signed[0].signaturePlace, "Cape Town");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    delete require.cache[routePath];
    restores.reverse().forEach((restore) => restore());
  }
});
