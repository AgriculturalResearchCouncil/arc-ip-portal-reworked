const test = require("node:test");
const assert = require("node:assert/strict");

test("both assessment creation routes require a submitted disclosure and prevent duplicate types", {
  skip: process.env.RUN_DISCLOSURE_SQL_TESTS !== "1" || !/^arc_ip_correction_test_[0-9a-f]{12}$/.test(process.env.DB_NAME || "")
}, async () => {
  const express = require("express");
  const { randomUUID } = require("node:crypto");
  const { getPool, closePool, sql } = require("../src/db/pool.js");
  const pool = await getPool();
  const suffix = randomUUID();
  let userId;
  let disclosureId;
  let server;
  try {
    const user = await pool.request().input("subject", sql.NVarChar(255), `test-create-${suffix}`)
      .input("email", sql.NVarChar(320), `create-${suffix}@example.invalid`)
      .query("INSERT dbo.users(arcSubject,email,displayName) OUTPUT inserted.id VALUES(@subject,@email,'Synthetic creation test')");
    userId = user.recordset[0].id;
    const disclosure = await pool.request().input("userId", sql.Int, userId)
      .query("INSERT dbo.disclosures(title,abstract,createdBy) OUTPUT inserted.id VALUES('Synthetic creation test','Test',@userId)");
    disclosureId = disclosure.recordset[0].id;
    const mechanisms = await pool.request().query("SELECT id,code FROM dbo.ProtectionMechanisms WHERE code IN ('PATENT','PBR','TRADEMARK','COPYRIGHT') AND isActive=1");
    const patent = mechanisms.recordset.find((item) => item.code === "PATENT").id;
    const pbr = mechanisms.recordset.find((item) => item.code === "PBR").id;
    const trademark = mechanisms.recordset.find((item) => item.code === "TRADEMARK").id;
    const copyright = mechanisms.recordset.find((item) => item.code === "COPYRIGHT").id;
    let actor = { id: userId, roles: ["ADMIN"] };
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = actor; next(); });
    app.use("/assessments", require("../src/routes/assessments.js").default);
    app.use("/disclosures", require("../src/routes/disclosures.js").default);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
    server = await new Promise((resolve) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const send = (path, body) => fetch(`${base}${path}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
    });
    assert.equal((await send("/assessments", { disclosureId, protectionMechanismId: patent })).status, 409);
    assert.equal((await send(`/disclosures/${disclosureId}/assessments`, { protectionMechanismId: patent })).status, 409);
    await pool.request().input("id", sql.Int, disclosureId).query("UPDATE dbo.disclosures SET status='SUBMITTED' WHERE id=@id");
    await pool.request().input("disclosureId", sql.Int, disclosureId).input("mechanismId", sql.Int, patent)
      .input("userId", sql.Int, userId).query(`INSERT dbo.disclosure_screenings(
        disclosureId,status,selectedProtectionMechanismId,comments,screenedBy,screenedAt
      ) VALUES(@disclosureId,'COMPLETE',@mechanismId,'Screening complete',@userId,SYSUTCDATETIME())`);
    const multiAssessment = await send("/assessments", {
      disclosureId, protectionMechanismIds: [patent, pbr], reason: "Separate patent and PBR reviews are needed"
    });
    assert.equal(multiAssessment.status, 201);
    const multiBody = await multiAssessment.json();
    assert.equal(multiBody.assessments.length, 2);
    assert.deepEqual(multiBody.assessments.map((item) => item.protectionMechanismId).sort(), [patent, pbr].sort());
    assert.equal((await send("/assessments", {
      disclosureId, protectionMechanismIds: [patent, trademark], reason: "Test atomic duplicate rejection"
    })).status, 409);
    assert.equal((await pool.request().input("disclosureId", sql.Int, disclosureId)
      .query("SELECT COUNT(*) AS count FROM dbo.assessments WHERE disclosureId=@disclosureId")).recordset[0].count, 2);
    assert.equal((await send(`/disclosures/${disclosureId}/assessments`, {
      protectionMechanismId: trademark, reason: "Separate trademark review is needed"
    })).status, 201);
    const responses = await Promise.all([
      send("/assessments", { disclosureId, protectionMechanismIds: [copyright], reason: "Separate copyright review is needed" }),
      send(`/disclosures/${disclosureId}/assessments`, { protectionMechanismId: copyright, reason: "Separate copyright review is needed" })
    ]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
    assert.equal((await send("/assessments", { disclosureId, protectionMechanismId: patent })).status, 409);
    assert.equal((await send(`/disclosures/${disclosureId}/assessments`, { protectionMechanismId: pbr })).status, 409);
    actor = { id: userId, roles: ["USER"] };
    assert.equal((await send("/assessments", { disclosureId, protectionMechanismId: patent })).status, 403);
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (userId) await pool.request().input("id", sql.Int, userId).query("DELETE dbo.audit_events WHERE userId=@id");
    if (disclosureId) {
      await pool.request().input("id", sql.Int, disclosureId).query("DELETE dbo.assessments WHERE disclosureId=@id");
      await pool.request().input("id", sql.Int, disclosureId).query("DELETE dbo.disclosures WHERE id=@id");
    }
    if (userId) await pool.request().input("id", sql.Int, userId).query("DELETE dbo.users WHERE id=@id");
    await closePool();
  }
});
