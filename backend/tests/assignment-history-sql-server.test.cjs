const test = require("node:test");
const assert = require("node:assert/strict");

test("assignment history API reads SQL Server history and enforces roles", {
  skip: process.env.TEST_ASSIGNMENT_HISTORY_SQL !== "true"
}, async () => {
  const express = require("express");
  const { getPool, closePool } = require("../src/db/pool.js");
  const pool = await getPool();
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: -1, roles: [req.header("x-test-role") || "ADMIN"] };
    next();
  });
  app.use("/assignments", require("../src/routes/assignments.js").default);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}/assignments`;
    const sample = (await pool.request().query(`SELECT TOP 1 h.disclosureId,h.id,u.displayName AS officerName
      FROM dbo.disclosure_assignment_history h JOIN dbo.users u ON u.id=h.newOfficerId
      ORDER BY h.assignedAt DESC,h.id DESC`)).recordset[0];
    const disclosureId = sample?.disclosureId ?? 2147483647;
    const response = await fetch(`${base}/${disclosureId}/history`);
    assert.equal(response.status, 200);
    const { history, managerHistory } = await response.json();
    assert.ok(Array.isArray(history));
    assert.ok(Array.isArray(managerHistory));
    if (sample) {
      assert.equal(history[0].id, sample.id);
      assert.equal(history[0].newOfficerName, sample.officerName);
    } else {
      assert.deepEqual(history, []);
    }
    const managerSample = (await pool.request().query(`SELECT TOP 1 a.id,a.resourceId,a.action,a.userId,
      actor.displayName AS actorName FROM dbo.audit_events a JOIN dbo.users actor ON actor.id=a.userId
      WHERE a.resourceType='disclosure' AND a.action IN ('disclosure.assignment.update','disclosure.assignment.accept')
      ORDER BY a.createdAt DESC,a.id DESC`)).recordset[0];
    if (managerSample) {
      const managerResponse = await fetch(`${base}/${managerSample.resourceId}/history`);
      assert.equal(managerResponse.status, 200);
      const managerEvents = (await managerResponse.json()).managerHistory;
      const event = managerEvents.find((entry) => entry.id === managerSample.id);
      assert.ok(event);
      assert.equal(event.action, managerSample.action);
      assert.equal(event.actorName, managerSample.actorName);
      if (event.action === "disclosure.assignment.accept") assert.equal(event.managerId, managerSample.userId);
    }
    assert.equal((await fetch(`${base}/${disclosureId}/history`, { headers: { "x-test-role": "USER" } })).status, 403);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await closePool();
  }
});
