const test = require("node:test");
const assert = require("node:assert/strict");

test("shared prior-art review preserves legacy data across mechanisms and cannot change signed-off assessments", {
  skip: process.env.RUN_DISCLOSURE_SQL_TESTS !== "1" || !/^arc_ip_correction_test_[0-9a-f]{12}$/.test(process.env.DB_NAME || "")
}, async () => {
  const express = require("express");
  const { randomUUID } = require("node:crypto");
  const { getPool, closePool, sql } = require("../src/db/pool.js");
  const pool = await getPool();
  const suffix = randomUUID();
  let userId;
  let disclosureId;
  let pbrId;
  const assessmentIds = [];
  let server;
  try {
    const user = await pool.request().input("subject", sql.NVarChar(255), `test-review-${suffix}`)
      .input("email", sql.NVarChar(320), `review-${suffix}@example.invalid`)
      .query("INSERT dbo.users(arcSubject,email,displayName) OUTPUT inserted.id VALUES(@subject,@email,'Synthetic review test')");
    userId = user.recordset[0].id;
    const disclosure = await pool.request().input("userId", sql.Int, userId)
      .query("INSERT dbo.disclosures(title,abstract,createdBy) OUTPUT inserted.id VALUES('Synthetic review test','Test',@userId)");
    disclosureId = disclosure.recordset[0].id;
    for (const code of ["PATENT", "PBR"]) {
      const assessment = await pool.request().input("userId", sql.Int, userId).input("disclosureId", sql.Int, disclosureId)
        .input("code", sql.NVarChar(50), code)
        .query(`INSERT dbo.assessments(disclosureId,assessorId,protectionMechanismId) OUTPUT inserted.id
          SELECT @disclosureId,@userId,id FROM dbo.ProtectionMechanisms WHERE code=@code`);
      assessmentIds.push(assessment.recordset[0].id);
    }
    let actor = { id: userId, roles: ["ADMIN"] };
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = actor; next(); });
    app.use("/assessments", require("../src/routes/patents.js").patentAssessmentRouter);
    app.use("/assessments", require("../src/routes/pbr.js").pbrAssessmentRouter);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
    server = await new Promise((resolve) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    const base = `http://127.0.0.1:${server.address().port}/assessments`;
    const send = (method, path, body) => fetch(`${base}${path}`, {
      method, headers: { "content-type": "application/json" }, body: JSON.stringify(body)
    });
    const id = assessmentIds[0];
    assert.equal((await send("PUT", `/${id}/patent`, { legacySource: "Existing source" })).status, 200);
    assert.equal((await send("PATCH", `/${id}/patent/prior-art`, { review: " Written review " })).status, 200);
    const saved = await (await fetch(`${base}/${id}/patent`)).json();
    assert.deepEqual(JSON.parse(saved.assessment.priorArtJson), {
      legacySource: "Existing source", writtenPriorArtReview: "Written review"
    });
    assert.equal((await send("PATCH", `/${assessmentIds[1]}/patent/prior-art`, { review: "PBR prior-art review" })).status, 200);
    const pbr = await pool.request().input("disclosureId", sql.Int, disclosureId).input("assessmentId", sql.Int, assessmentIds[1])
      .input("userId", sql.Int, userId).query(`INSERT dbo.pbrs(disclosureId,assessmentId,createdBy)
        OUTPUT inserted.id VALUES(@disclosureId,@assessmentId,@userId)`);
    pbrId = pbr.recordset[0].id;
    await pool.request().input("pbrId", sql.Int, pbrId).input("assessmentId", sql.Int, assessmentIds[1])
      .input("userId", sql.Int, userId).query(`INSERT dbo.pbr_assessments(pbrId,assessmentId,assessorId,selectionMask,
        varietyOverview,conclusion,isClarity,isUniformity,isStability,isNovelty)
        VALUES(@pbrId,@assessmentId,@userId,0,'Saved variety','NotRecommended',NULL,0,1,1)`);
    const savedPbr = await (await fetch(`${base}/${assessmentIds[1]}/pbr`)).json();
    assert.equal(savedPbr.assessment.varietyOverview, "Saved variety");
    assert.equal(savedPbr.assessment.isClarity, null);
    assert.equal(savedPbr.assessment.isUniformity, false);
    actor = { id: userId, roles: ["PATENT_ATTORNEY"] };
    assert.equal((await fetch(`${base}/${assessmentIds[1]}/pbr`)).status, 403);
    actor = { id: userId, roles: ["ADMIN"] };
    const negative = {
      varietyOverview: "Reviewed variety", conclusion: "NotRecommended",
      isClarity: false, isUniformity: false, isStability: false, isNovelty: false
    };
    assert.equal((await send("PUT", `/${assessmentIds[1]}/pbr`, negative)).status, 200);
    const negativeSaved = await (await fetch(`${base}/${assessmentIds[1]}/pbr`)).json();
    assert.equal(negativeSaved.assessment.conclusion, "NotRecommended");
    const lock = new sql.Transaction(pool);
    await lock.begin();
    let committed = false;
    try {
      await new sql.Request(lock).input("id", sql.Int, assessmentIds[1])
        .query("UPDATE dbo.assessments SET status='SIGNED_OFF',seniorSignedAt=SYSUTCDATETIME() WHERE id=@id");
      const inFlight = send("PUT", `/${assessmentIds[1]}/pbr`, { ...negative, varietyOverview: "Must not save" });
      await new Promise((resolve) => setTimeout(resolve, 200));
      await lock.commit();
      committed = true;
      assert.equal((await inFlight).status, 409);
    } finally {
      if (!committed) await lock.rollback();
    }
    const afterPbr = await (await fetch(`${base}/${assessmentIds[1]}/pbr`)).json();
    assert.equal(afterPbr.assessment.varietyOverview, "Reviewed variety");
    await pool.request().input("id", sql.Int, id)
      .query("UPDATE dbo.assessments SET status='SIGNED_OFF',seniorSignedAt=SYSUTCDATETIME() WHERE id=@id");
    assert.equal((await send("PATCH", `/${id}/patent/prior-art`, { review: "Must not save" })).status, 409);
    assert.equal((await send("PUT", `/${id}/patent`, { review: "Must not save" })).status, 409);
    const after = await (await fetch(`${base}/${id}/patent`)).json();
    assert.equal(JSON.parse(after.assessment.priorArtJson).writtenPriorArtReview, "Written review");
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (pbrId) await pool.request().input("id", sql.Int, pbrId).query("DELETE dbo.pbrs WHERE id=@id");
    for (const id of assessmentIds) {
      await pool.request().input("id", sql.Int, id)
        .query(`DELETE dbo.audit_events WHERE resourceId=@id AND
          ((resourceType='assessment' AND action='patent.assessment.save') OR
           (resourceType='pbr_assessment' AND action='pbr.assessment.save'))`);
      await pool.request().input("id", sql.Int, id).query("DELETE dbo.assessments WHERE id=@id");
    }
    if (disclosureId) await pool.request().input("id", sql.Int, disclosureId).query("DELETE dbo.disclosures WHERE id=@id");
    if (userId) await pool.request().input("id", sql.Int, userId).query("DELETE dbo.users WHERE id=@id");
    await closePool();
  }
});
