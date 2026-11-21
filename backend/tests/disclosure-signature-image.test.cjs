const test = require("node:test");
const assert = require("node:assert/strict");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

test("signature images require disclosure access and do not expose unsupported content", async () => {
  const express = require("express");
  let actor = { id: 1, roles: ["USER"] };
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  const restores = [
    installMock("../dist/auth/middleware.js", { requireRoles: () => (_req, _res, next) => next() }),
    installMock("../dist/db/query.js", { query: async (statement, bind) => {
      const inputs = {};
      const request = { input: (name, _type, value) => { inputs[name] = value; return request; } };
      bind(request);
      assert.match(statement, /d\.createdBy=@userId/);
      assert.match(statement, /member\.disclosureId=d\.id AND member\.userId=@userId/);
      if (inputs.disclosureId !== 10 || ![3, 4, 5].includes(inputs.inventorId)) return { recordset: [] };
      return { recordset: [{
        canRead: inputs.privileged || [1, 2].includes(inputs.userId),
        signatureData: inputs.inventorId === 4 ? Buffer.from("invalid") : png,
        signatureContentType: "image/png",
        signedAt: inputs.inventorId === 5 ? null : new Date()
      }] };
    } })
  ];
  const routePath = require.resolve("../dist/routes/disclosures.js");
  delete require.cache[routePath];
  const app = express();
  app.use((req, _res, next) => { req.user = actor; next(); });
  app.use("/disclosures", require(routePath).default);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const get = (inventorId) => fetch(`http://127.0.0.1:${server.address().port}/disclosures/10/inventors/${inventorId}/signature`);
  try {
    const creator = await get(3);
    assert.equal(creator.status, 200);
    assert.equal(creator.headers.get("cache-control"), "no-store");
    assert.deepEqual(await creator.json(), { contentType: "image/png", data: png.toString("base64") });
    actor = { id: 2, roles: ["USER"] };
    assert.equal((await get(3)).status, 200);
    actor = { id: 3, roles: ["USER"] };
    assert.equal((await get(3)).status, 403);
    actor = { id: 4, roles: ["USER", "PATENT_ATTORNEY"] };
    assert.equal((await get(3)).status, 403);
    actor = { id: 5, roles: ["USER", "MANAGER_IP"] };
    assert.equal((await get(3)).status, 200);
    assert.equal((await get(4)).status, 415);
    assert.equal((await get(5)).status, 404);
    assert.equal((await get(6)).status, 404);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    delete require.cache[routePath];
    restores.reverse().forEach((restore) => restore());
  }
});

test("signature image access uses the SQL Server disclosure membership", {
  skip: process.env.RUN_DISCLOSURE_SQL_TESTS !== "1" || !/^arc_ip_correction_test_[0-9a-f]{12}$/.test(process.env.DB_NAME || "")
}, async () => {
  const express = require("express");
  const { randomUUID } = require("node:crypto");
  const { getPool, closePool, sql } = require("../dist/db/pool.js");
  const pool = await getPool();
  const suffix = randomUUID();
  const users = [];
  let disclosureId;
  let inventorId;
  let server;
  try {
    for (const role of ["creator", "inventor", "other"]) {
      const user = await pool.request().input("subject", sql.NVarChar(255), `test-${role}-${suffix}`)
        .input("email", sql.NVarChar(320), `${role}-${suffix}@example.invalid`)
        .query("INSERT dbo.users(arcSubject,email,displayName) OUTPUT inserted.id VALUES(@subject,@email,'Synthetic signature test')");
      users.push(user.recordset[0].id);
    }
    const disclosure = await pool.request().input("creator", sql.Int, users[0])
      .query("INSERT dbo.disclosures(title,abstract,createdBy) OUTPUT inserted.id VALUES('Synthetic signature test','Test',@creator)");
    disclosureId = disclosure.recordset[0].id;
    const inventor = await pool.request().input("disclosureId", sql.Int, disclosureId).input("userId", sql.Int, users[1])
      .query(`INSERT dbo.disclosure_inventors(disclosureId,userId,contribution,signatureData,signatureContentType,signedAt)
        OUTPUT inserted.id VALUES(@disclosureId,@userId,100,0x89504E470D0A1A0A,'image/png',SYSUTCDATETIME())`);
    inventorId = inventor.recordset[0].id;
    let actor = { id: users[0], roles: ["USER"] };
    const app = express();
    app.use((req, _res, next) => { req.user = actor; next(); });
    app.use("/disclosures", require("../dist/routes/disclosures.js").default);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
    server = await new Promise((resolve) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    const url = `http://127.0.0.1:${server.address().port}/disclosures/${disclosureId}/inventors/${inventorId}/signature`;
    assert.equal((await fetch(url)).status, 200);
    actor = { id: users[1], roles: ["USER"] };
    assert.equal((await fetch(url)).status, 200);
    actor = { id: users[2], roles: ["USER"] };
    assert.equal((await fetch(url)).status, 403);
    actor = { id: users[2], roles: ["USER", "MANAGER_IP"] };
    assert.equal((await fetch(url)).status, 200);
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (disclosureId) {
      await pool.request().input("id", sql.Int, disclosureId).query("DELETE dbo.disclosures WHERE id=@id");
    }
    for (const id of users) {
      await pool.request().input("id", sql.Int, id).query("DELETE dbo.users WHERE id=@id");
    }
    await closePool();
  }
});
