const test = require("node:test");
const assert = require("node:assert/strict");

test("assessment API includes its disclosure and selected protection mechanism", { skip: !process.env.TEST_SEARCH_USER_EMAIL }, async () => {
  const express = require("express");
  const { getPool, closePool, sql } = require("../dist/db/pool.js");
  const pool = await getPool();
  const sample = (await pool.request().input("email", sql.NVarChar(320), process.env.TEST_SEARCH_USER_EMAIL)
    .query(`SELECT TOP 1 a.id,d.title,mechanism.code,mechanism.name
      FROM dbo.assessments a JOIN dbo.disclosures d ON d.id=a.disclosureId
      JOIN dbo.users u ON u.id=d.createdBy
      LEFT JOIN dbo.ProtectionMechanisms mechanism ON mechanism.id=a.protectionMechanismId
      WHERE LOWER(u.email)=LOWER(@email) ORDER BY a.id`)).recordset[0];
  assert.ok(sample, "configured user must have a demo assessment");
  const app = express();
  app.use((req, _res, next) => { req.user = { id: -1, roles: ["ADMIN"] }; next(); });
  app.use("/assessments", require("../dist/routes/assessments.js").default);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}/assessments`;
    for (const url of [base, `${base}/${sample.id}`]) {
      const response = await fetch(url);
      assert.equal(response.status, 200, await response.clone().text());
      const result = await response.json();
      const assessment = Array.isArray(result) ? result.find((item) => item.id === sample.id) : result;
      assert.ok(assessment);
      assert.equal(assessment.disclosureTitle, sample.title);
      assert.equal(assessment.mechanismCode, sample.code);
      assert.equal(assessment.mechanismName, sample.name);
    }
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await closePool();
  }
});
