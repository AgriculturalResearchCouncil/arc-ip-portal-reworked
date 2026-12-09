const test = require("node:test");
const assert = require("node:assert/strict");

test("assessment transitions enforce shared phase-one and mechanism-specific reviews", {
  skip: process.env.RUN_DISCLOSURE_SQL_TESTS !== "1" || !/^arc_ip_correction_test_[0-9a-f]{12}$/.test(process.env.DB_NAME || "")
}, async () => {
  const express = require("express");
  const { randomUUID } = require("node:crypto");
  const { getPool, closePool, sql } = require("../src/db/pool.js");
  const pool = await getPool();
  const suffix = randomUUID();
  let userId;
  let disclosureId;
  const ids = [];
  const documentIds = [];
  let server;
  try {
    const user = await pool.request().input("subject", sql.NVarChar(255), `test-gate-${suffix}`)
      .input("email", sql.NVarChar(320), `gate-${suffix}@example.invalid`)
      .query("INSERT dbo.users(arcSubject,email,displayName) OUTPUT inserted.id VALUES(@subject,@email,'Synthetic gate test')");
    userId = user.recordset[0].id;
    const disclosure = await pool.request().input("userId", sql.Int, userId)
      .query("INSERT dbo.disclosures(title,abstract,createdBy) OUTPUT inserted.id VALUES('Synthetic gate test','Test',@userId)");
    disclosureId = disclosure.recordset[0].id;
    for (const code of ["PATENT", "PBR"]) {
      const assessment = await pool.request().input("userId", sql.Int, userId).input("disclosureId", sql.Int, disclosureId)
        .input("code", sql.NVarChar(50), code)
        .query(`INSERT dbo.assessments(disclosureId,assessorId,protectionMechanismId) OUTPUT inserted.id
          SELECT @disclosureId,@userId,id FROM dbo.ProtectionMechanisms WHERE code=@code`);
      ids.push(assessment.recordset[0].id);
    }
    const legacy = await pool.request().input("userId", sql.Int, userId).input("disclosureId", sql.Int, disclosureId)
      .query("INSERT dbo.assessments(disclosureId,assessorId) OUTPUT inserted.id VALUES(@disclosureId,@userId)");
    ids.push(legacy.recordset[0].id);
    let actor = { id: userId, roles: ["ADMIN"] };
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = actor; next(); });
    app.use("/assessments", require("../src/routes/patents.js").patentAssessmentRouter);
    app.use("/assessments", require("../src/routes/pbr.js").pbrAssessmentRouter);
    app.use("/assessments", require("../src/routes/assessments.js").default);
    app.use("/pbr", require("../src/routes/pbr.js").default);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
    server = await new Promise((resolve) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    const base = `http://127.0.0.1:${server.address().port}/assessments`;
    const send = (method, path, body = {}) => fetch(`${base}${path}`, {
      method, headers: { "content-type": "application/json" }, body: JSON.stringify(body)
    });
    const seedSharedPhaseOne = async (id) => {
      assert.equal((await send("PATCH", `/${id}/patent/prior-art`, { review: "Written shared prior-art review" })).status, 200);
      assert.equal((await send("PATCH", `/${id}/patent/freedom-to-operate`, {
        assessment: "No blocking freedom-to-operate issues identified"
      })).status, 200);
      const document = await pool.request().input("assessmentId", sql.Int, id).input("userId", sql.Int, userId)
        .query(`INSERT dbo.documents(assessmentId,uploadedBy,fileName,mimeType,fileSize,fileData)
          OUTPUT inserted.id VALUES(@assessmentId,@userId,'synthetic-search-report.pdf','application/pdf',1,0x25)`);
      const documentId = document.recordset[0].id;
      documentIds.push(documentId);
      await pool.request().input("assessmentId", sql.Int, id).input("documentId", sql.Int, documentId)
        .query(`UPDATE dbo.patent_assessments SET searchReportDocumentId=@documentId,
          searchReportVisibleToDiscloser=0,searchReportUploadedBy=NULL,searchReportUploadedAt=SYSUTCDATETIME()
          WHERE assessmentId=@assessmentId`);
      await pool.request().input("assessmentId", sql.Int, id).input("userId", sql.Int, userId)
        .query(`INSERT dbo.patent_assessment_recommendations(assessmentId,recommendation,comments,createdBy)
          VALUES(@assessmentId,'REJECT','Synthetic assessment recommendation',@userId)`);
    };
    const [patentId, pbrId, legacyId] = ids;
    const signoff = { decision: "NotRecommended", comments: "Not suitable for protection" };

    assert.equal((await send("POST", `/${legacyId}/submit`)).status, 409);
    assert.equal((await send("POST", `/${patentId}/submit`)).status, 409);
    assert.equal((await send("PUT", `/${patentId}`, { status: "SUBMITTED" })).status, 409);
    assert.equal((await send("PUT", `/${patentId}/patent`, { legacySource: "Source" })).status, 200);
    assert.equal((await send("POST", `/${patentId}/submit`)).status, 409);
    assert.equal((await send("PUT", `/${patentId}/patent`, { writtenPriorArtReview: 123 })).status, 200);
    assert.equal((await send("POST", `/${patentId}/submit`)).status, 409);
    assert.equal((await send("PATCH", `/${patentId}/patent/prior-art`, { review: "x".repeat(5000) })).status, 200);
    await seedSharedPhaseOne(patentId);
    for (const windowKey of ["ASSESSMENT_SUMMARY", "PROTECTION_MECHANISM", "PATENT_PRIORART_SUMMARY", "PATENT_FILING_RECOMMENDATION"]) {
      assert.equal((await send("POST", `/${patentId}/comments`, { windowKey, comment: "Reviewed" })).status, 201);
    }
    assert.equal((await send("POST", `/${patentId}/submit`)).status, 200);
    assert.equal((await send("PUT", `/${patentId}/patent`, { legacySource: "Changed after submission" })).status, 409);
    assert.equal((await send("PATCH", `/${patentId}/patent/prior-art`, { review: "Review after submission" })).status, 409);
    assert.equal((await send("POST", `/${patentId}/patent/recommendations`, {
      recommendation: "REJECT", comments: "Too late"
    })).status, 409);
    assert.equal((await send("POST", `/${patentId}/comments`, {
      windowKey: "PATENT_PRIORART_SUMMARY", comment: "Too late"
    })).status, 409);
    assert.equal((await send("POST", `/${patentId}/senior-signoff`, signoff)).status, 200);

    assert.equal((await send("POST", `/${pbrId}/submit`)).status, 409);
    const negative = {
      varietyOverview: "Reviewed variety", conclusion: "NotRecommended",
      isClarity: false, isUniformity: false, isStability: false, isNovelty: false
    };
    const { isNovelty, ...incomplete } = negative;
    assert.equal((await send("PUT", `/${pbrId}/pbr`, incomplete)).status, 400);
    actor = { id: userId, roles: ["PATENT_ATTORNEY"] };
    assert.equal((await send("PUT", `/${pbrId}/pbr`, negative)).status, 403);
    actor = { id: userId, roles: ["ADMIN"] };
    assert.equal((await send("PUT", `/${pbrId}/pbr`, negative)).status, 200);
    const pbrBase = `${base.replace("/assessments", "/pbr")}`;
    const sendPbr = (method, path, body = {}) => fetch(`${pbrBase}${path}`, {
      method, headers: { "content-type": "application/json" }, body: JSON.stringify(body)
    });
    assert.equal((await sendPbr("PUT", `/${pbrId}/strategy`, {
      strategies: [{ strategy: "PBR", selected: true }]
    })).status, 409);
    assert.equal((await sendPbr("PUT", `/${pbrId}/countries`, { countryIds: [1] })).status, 409);
    assert.equal((await sendPbr("POST", `/${pbrId}/close`)).status, 409);
    assert.equal((await sendPbr("POST", `/${pbrId}/application`)).status, 409);
    assert.equal((await send("POST", `/${pbrId}/submit`)).status, 409);
    await pool.request().input("id", sql.Int, pbrId).query("UPDATE dbo.assessments SET status='SUBMITTED' WHERE id=@id");
    assert.equal((await send("POST", `/${pbrId}/senior-signoff`, signoff)).status, 409);
    const returned = await send("POST", `/${pbrId}/senior-signoff`, {
      decision: "AdditionalInfoRequired", comments: "Please review prior varieties"
    });
    assert.equal(returned.status, 200);
    const returnedBody = await returned.json();
    assert.equal(returnedBody.assessment.status, "IN_PROGRESS");
    assert.equal(returnedBody.assessment.seniorSignedAt, null);
    const returnHistory = await (await fetch(`${base}/${pbrId}/decisions`)).json();
    assert.equal(returnHistory[0].decision, "AdditionalInfoRequired");
    assert.equal(returnHistory[0].comments, "Please review prior varieties");
    assert.equal((await send("POST", `/${pbrId}/comments`, { windowKey: "PBR_PRIOR_VARIETY", comment: "Related varieties reviewed" })).status, 201);
    await pool.request().input("id", sql.Int, pbrId).query("UPDATE dbo.pbr_assessments SET isNovelty=NULL WHERE assessmentId=@id");
    assert.equal((await send("PUT", `/${pbrId}`, { status: "SUBMITTED" })).status, 409);
    assert.equal((await send("PUT", `/${pbrId}/pbr`, negative)).status, 200);
    assert.equal((await send("PUT", `/${pbrId}`, { status: "SUBMITTED" })).status, 409);
    await seedSharedPhaseOne(pbrId);
    assert.equal((await send("PUT", `/${pbrId}`, { status: "SUBMITTED" })).status, 200);
    for (const windowKey of ["ASSESSMENT_SUMMARY", "PROTECTION_MECHANISM", "PATENT_PRIORART_SUMMARY", "PATENT_FILING_RECOMMENDATION", "PBR_OVERVIEW", "PBR_INNOVATION", "PBR_COMMERCIAL", "PBR_ALIGNMENT", "PBR_OWNERSHIP", "PBR_COLLABORATORS", "PBR_AGREEMENTS"]) {
      assert.equal((await send("POST", `/${pbrId}/comments`, { windowKey, comment: "Reviewed" })).status, 201);
    }
    actor = { id: userId, roles: ["USER"] };
    assert.equal((await fetch(`${base}/${pbrId}/comments`)).status, 403);
    assert.equal((await fetch(`${base}/${pbrId}/decisions`)).status, 403);
    actor = { id: userId, roles: ["ADMIN"] };
    assert.equal((await send("POST", `/${pbrId}/senior-signoff`, signoff)).status, 200);
    const finalHistory = await (await fetch(`${base}/${pbrId}/decisions`)).json();
    assert.deepEqual(finalHistory.map((entry) => entry.decision), ["NotRecommended", "AdditionalInfoRequired"]);
    assert.equal(finalHistory[1].comments, "Please review prior varieties");
    assert.equal((await send("POST", `/${pbrId}/comments`, { windowKey: "PBR_PRIOR_VARIETY", comment: "Too late" })).status, 409);

    const lock = new sql.Transaction(pool);
    await lock.begin();
    let committed = false;
    try {
      await new sql.Request(lock).input("id", sql.Int, patentId)
        .query("UPDATE dbo.assessments SET updatedAt=SYSUTCDATETIME() WHERE id=@id");
      const inFlight = send("PUT", `/${patentId}/comments/PATENT_PRIORART_SUMMARY`, { comments: "Too late" });
      await new Promise((resolve) => setTimeout(resolve, 200));
      await lock.commit();
      committed = true;
      assert.equal((await inFlight).status, 409);
    } finally {
      if (!committed) await lock.rollback();
    }
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    for (const id of documentIds) {
      await pool.request().input("id", sql.Int, id)
        .query("UPDATE dbo.patent_assessments SET searchReportDocumentId=NULL WHERE searchReportDocumentId=@id");
      await pool.request().input("id", sql.Int, id).query("DELETE dbo.documents WHERE id=@id");
    }
    for (const id of ids) {
      await pool.request().input("id", sql.Int, id).query("DELETE dbo.notifications WHERE resourceType='assessment' AND resourceId=@id");
      await pool.request().input("id", sql.Int, id).query("DELETE dbo.pbrs WHERE assessmentId=@id");
      await pool.request().input("id", sql.Int, id).query("DELETE dbo.patent_assessment_recommendations WHERE assessmentId=@id");
      await pool.request().input("id", sql.Int, id).query("DELETE dbo.assessments WHERE id=@id");
    }
    if (userId) await pool.request().input("id", sql.Int, userId).query("DELETE dbo.audit_events WHERE userId=@id");
    if (disclosureId) await pool.request().input("id", sql.Int, disclosureId).query("DELETE dbo.disclosures WHERE id=@id");
    if (userId) await pool.request().input("id", sql.Int, userId).query("DELETE dbo.users WHERE id=@id");
    await closePool();
  }
});
