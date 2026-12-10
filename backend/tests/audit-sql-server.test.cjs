const test = require("node:test");
const assert = require("node:assert/strict");

test("audit API resolves record names and pages without changing audit data", {
  skip: process.env.TEST_AUDIT_SQL !== "true"
}, async () => {
  const express = require("express");
  const { getPool, closePool } = require("../src/db/pool.js");
  const pool = await getPool();
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: -1, roles: [req.header("x-test-role") || "ADMIN"] };
    next();
  });
  app.use("/audit", require("../src/routes/audit.js").default);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}/audit`;
    const sample = (await pool.request().query(`SELECT TOP 1 a.id,d.id AS disclosureId,d.title FROM dbo.audit_events a
      JOIN dbo.disclosures d ON a.resourceType='disclosure' AND d.id=a.resourceId ORDER BY a.id DESC`)).recordset[0];
    if (sample) {
      const response = await fetch(`${base}/${sample.id}`);
      assert.equal(response.status, 200);
      const { event } = await response.json();
      assert.equal(event.resourceName, sample.title);
      assert.equal(event.disclosureId, sample.disclosureId);
      assert.equal(event.disclosureName, sample.title);
      assert.ok(event.userName || event.email);
    }
    const relatedQueries = [
      `SELECT TOP 1 a.id,d.id AS disclosureId,d.title FROM dbo.audit_events a
       JOIN dbo.assessments assessment ON a.resourceType IN ('assessment','pbr_assessment') AND assessment.id=a.resourceId
       JOIN dbo.disclosures d ON d.id=assessment.disclosureId ORDER BY a.id DESC`,
      `SELECT TOP 1 a.id,d.id AS disclosureId,d.title FROM dbo.audit_events a
       JOIN dbo.patent_cases c ON a.resourceType='patent_case' AND c.id=a.resourceId
       JOIN dbo.disclosures d ON d.id=c.disclosureId ORDER BY a.id DESC`,
      `SELECT TOP 1 a.id,d.id AS disclosureId,d.title FROM dbo.audit_events a
       JOIN dbo.documents doc ON a.resourceType='document' AND doc.id=a.resourceId
       LEFT JOIN dbo.assessments assessment ON assessment.id=doc.assessmentId
       LEFT JOIN dbo.patent_cases c ON c.id=doc.patentCaseId
       JOIN dbo.disclosures d ON d.id=COALESCE(doc.disclosureId,assessment.disclosureId,c.disclosureId)
       ORDER BY a.id DESC`
    ];
    for (const statement of relatedQueries) {
      const related = (await pool.request().query(statement)).recordset[0];
      if (!related) continue;
      const response = await fetch(`${base}/${related.id}`);
      assert.equal(response.status, 200);
      const { event } = await response.json();
      assert.equal(event.disclosureId, related.disclosureId);
      assert.equal(event.disclosureName, related.title);
    }
    const firstResponse = await fetch(`${base}?page=1&pageSize=1`);
    assert.equal(firstResponse.status, 200);
    const first = await firstResponse.json();
    assert.ok(first.events.length <= 1);
    assert.equal(typeof first.hasMore, "boolean");
    if (first.hasMore) {
      const second = await (await fetch(`${base}?page=2&pageSize=1`)).json();
      assert.equal(second.events.length, 1);
      assert.notEqual(first.events[0].id, second.events[0].id);
    }
    assert.equal((await fetch(base, { headers: { "x-test-role": "MANAGER_IP" } })).status, 403);
    assert.equal((await fetch(base, { headers: { "x-test-role": "SENIOR_MANAGER" } })).status, 200);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await closePool();
  }
});
