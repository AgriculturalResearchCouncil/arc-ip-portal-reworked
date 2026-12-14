const test = require("node:test");
const assert = require("node:assert/strict");

const email = process.env.TEST_SEARCH_USER_EMAIL;

test("document parents and uploads enforce record access", { skip: !email }, async () => {
  const express = require("express");
  const { getPool, closePool, sql } = require("../src/db/pool.js");
  const router = require("../src/routes/documents.js").default;
  const pool = await getPool();
  const user = (await pool.request().input("email", sql.NVarChar(320), email)
    .query("SELECT id FROM dbo.users WHERE LOWER(email)=LOWER(@email)")).recordset[0];
  assert.ok(user, "configured test user must exist");
  const disclosure = (await pool.request().input("userId", sql.Int, user.id)
    .query("SELECT TOP 1 id FROM dbo.disclosures WHERE createdBy=@userId AND title='DEMO ONLY - Sample crop innovation'")).recordset[0];
  assert.ok(disclosure, "user demo disclosure must exist");
  let identity = { id: user.id, roles: ["USER"] };
  const app = express();
  app.use((req, _res, next) => { req.user = identity; next(); });
  app.use("/documents", router);
  app.use("/search", require("../src/routes/search.js").default);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const base = `http://127.0.0.1:${server.address().port}/documents`;
  const createdIds = [];
  async function send(fields) {
    const form = new FormData();
    form.append("file", new Blob(["%PDF-test"], { type: "application/pdf" }), "upload-test.pdf");
    for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
    return fetch(base, { method: "POST", body: form });
  }
  try {
    const options = await (await fetch(`${base}/parents`)).json();
    assert.ok(options.some((item) => item.kind === "disclosure" && item.id === disclosure.id));
    assert.ok(options.every((item) => item.kind === "disclosure"));
    assert.equal((await send({})).status, 400);
    assert.equal((await send({ disclosureId: disclosure.id, assessmentId: 1 })).status, 400);
    assert.equal((await send({ disclosureId: disclosure.id, documentDescription: "x".repeat(2001) })).status, 400);
    identity = { id: -1, roles: ["USER"] };
    const restricted = await (await fetch(`${base}/parents`)).json();
    assert.ok(!restricted.some((item) => item.kind === "disclosure" && item.id === disclosure.id));
    assert.equal((await send({ disclosureId: disclosure.id })).status, 404);
    identity = { id: user.id, roles: ["ADMIN"] };
    const adminOptions = await (await fetch(`${base}/parents`)).json();
    const assessment = adminOptions.find((item) => item.kind === "assessment" && item.label === "DEMO ONLY - Sample crop innovation");
    const patent = adminOptions.find((item) => item.kind === "patentCase" && item.label === "DEMO ONLY - Sample provisional patent");
    assert.ok(assessment, "user demo assessment must be available");
    assert.ok(patent, "user demo patent must be available");
    identity = { id: user.id, roles: ["USER"] };
    assert.equal((await send({ assessmentId: assessment.id })).status, 404);
    assert.equal((await send({ patentCaseId: patent.id })).status, 404);
    for (const [field, id, roles] of [
      ["disclosureId", disclosure.id, ["USER"]],
      ["assessmentId", assessment.id, ["ADMIN"]],
      ["patentCaseId", patent.id, ["ADMIN"]]
    ]) {
      identity = { id: user.id, roles };
      const description = field === "patentCaseId" ? undefined : "  Document description test unique marker  ";
      const fields = { [field]: id };
      if (description) fields.documentDescription = description;
      const response = await send(fields);
      assert.equal(response.status, 201, await response.clone().text());
      const document = (await response.json()).document;
      createdIds.push(document.id);
      assert.equal(document.description, description ? description.trim() : null);
      for (const key of ["disclosureId", "assessmentId", "patentCaseId"]) {
        assert.equal(document[key], key === field ? id : null);
      }
      const detail = await fetch(`${base}/${document.id}`);
      assert.equal((await detail.json()).description, description ? description.trim() : null);
    }
    const listing = await (await fetch(base)).json();
    assert.ok(createdIds.slice(0, 2).every((id) => listing.some((document) => document.id === id && document.description === "Document description test unique marker")));
    const mine = await (await fetch(`${base}?scope=mine`)).json();
    assert.ok(createdIds.every((id) => mine.some((document) => document.id === id)), "creator should see all linked parent types");
    const inventor = (await pool.request().input("id", sql.Int, disclosure.id).input("creator", sql.Int, user.id)
      .query("SELECT TOP 1 userId FROM dbo.disclosure_inventors WHERE disclosureId=@id AND userId IS NOT NULL AND userId<>@creator")).recordset[0];
    assert.ok(inventor, "demo disclosure must have a linked inventor distinct from its creator");
    identity = { id: inventor.userId, roles: ["USER"] };
    const inventorListing = await (await fetch(`${base}?scope=mine`)).json();
    assert.ok(createdIds.every((id) => inventorListing.some((document) => document.id === id)), "inventor should see all linked parent types");
    identity = { id: -1, roles: ["ADMIN"] };
    assert.ok((await (await fetch(base)).json()).some((document) => createdIds.includes(document.id)), "unfiltered admin listing remains unchanged");
    assert.deepEqual(await (await fetch(`${base}?scope=mine`)).json(), [], "privileged access does not bypass the personal filter");
    identity = { id: -1, roles: ["IP_OFFICER"] };
    const officerListing = await (await fetch(base)).json();
    assert.ok(createdIds.every((id) => officerListing.some((document) => document.id === id)), "IP officers can see documents across records");
    assert.equal((await fetch(`${base}/${createdIds[0]}`)).status, 200, "IP officers can view document details");
    assert.deepEqual(await (await fetch(`${base}?scope=mine`)).json(), [], "IP officer access does not bypass the personal filter");
    assert.equal((await fetch(`${base}?scope=unknown`)).status, 400);
    identity = { id: -1, roles: ["IP_OFFICER"] };
    const search = await fetch(`${base.replace("/documents", "/search")}?q=${encodeURIComponent("description test unique marker")}`);
    assert.equal(search.status, 200);
    const results = (await search.json()).results;
    assert.ok(createdIds.slice(0, 2).every((id) => results.some((result) => result.kind === "document" && result.id === id)), "IP officers can find documents across records");
  } finally {
    for (const createdId of createdIds) {
      await pool.request().input("id", sql.Int, createdId)
        .query("DELETE FROM dbo.audit_events WHERE resourceType='document' AND resourceId=@id AND action='document.upload'");
      const { removeDocumentFile } = require("../src/documents/storage.js");
      const stored = (await pool.request().input("id", sql.Int, createdId)
        .query("SELECT storagePath FROM dbo.documents WHERE id=@id")).recordset[0];
      if (stored) {
        await removeDocumentFile(stored.storagePath);
        await pool.request().input("id", sql.Int, createdId).query("DELETE FROM dbo.documents WHERE id=@id");
      }
    }
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await closePool();
  }
});
