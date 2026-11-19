const test = require("node:test");
const assert = require("node:assert/strict");

test("document list and details include uploader name without changing access", {
  skip: process.env.TEST_DOCUMENT_UPLOADER_SQL !== "true"
}, async () => {
  const express = require("express");
  const { getPool, closePool } = require("../dist/db/pool.js");
  const pool = await getPool();
  const app = express();
  let identity = { id: -1, roles: ["ADMIN"] };
  app.use((req, _res, next) => { req.user = identity; next(); });
  app.use("/documents", require("../dist/routes/documents.js").default);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const sample = (await pool.request().query(`SELECT TOP 1 d.id,d.uploadedBy,u.displayName
      FROM dbo.documents d JOIN dbo.users u ON u.id=d.uploadedBy ORDER BY d.id DESC`)).recordset[0];
    assert.ok(sample, "an existing document is required for this read-only test");
    const base = `http://127.0.0.1:${server.address().port}/documents`;
    const listResponse = await fetch(base);
    assert.equal(listResponse.status, 200);
    const list = await listResponse.json();
    assert.equal(list.find((document) => document.id === sample.id)?.uploadedByName, sample.displayName);
    const detailResponse = await fetch(`${base}/${sample.id}`);
    assert.equal(detailResponse.status, 200);
    assert.equal((await detailResponse.json()).uploadedByName, sample.displayName);
    identity = { id: -1, roles: ["USER"] };
    assert.equal((await fetch(`${base}/${sample.id}`)).status, 403);
    assert.ok(!(await (await fetch(base)).json()).some((document) => document.id === sample.id));
    identity = { id: sample.uploadedBy, roles: ["USER"] };
    const ownDetail = await fetch(`${base}/${sample.id}`);
    assert.equal(ownDetail.status, 200);
    assert.equal((await ownDetail.json()).uploadedByName, sample.displayName);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await closePool();
  }
});
