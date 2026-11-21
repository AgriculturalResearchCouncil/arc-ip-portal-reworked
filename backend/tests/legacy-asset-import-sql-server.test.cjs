const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

test("legacy asset import checks the source, replaces only approved assets, and rolls back atomically", {
  skip: process.env.RUN_DISCLOSURE_SQL_TESTS !== "1" || process.env.DB_NAME !== "arc_ip_correction_test_0649f6d2ed93"
}, async () => {
  const { getPool, closePool, sql } = require("../dist/db/pool.js");
  const pool = await getPool();
  const migration = fs.readFileSync(path.join(__dirname, "..", "db", "migrations", "20261121-import-legacy-ip-assets.sql"), "utf8");
  const bind = (request, first, second, fingerprint) => request
    .input("assetId1", sql.Int, first).input("assetId2", sql.Int, second)
    .input("sourceFingerprint", sql.VarChar(64), fingerprint)
    .input("sourceFileHash", sql.VarChar(64), "A".repeat(64));
  try {
    const preflight = await pool.request().query(`SELECT COUNT_BIG(*) AS assets,
      CASE WHEN OBJECT_ID('dbo.legacy_ip_assets','U') IS NULL THEN 0 ELSE 1 END AS existing
      FROM dbo.asset_register`);
    assert.equal(Number(preflight.recordset[0].assets), 0);
    assert.equal(preflight.recordset[0].existing, 0);
    const fingerprint = await pool.request().query(`SELECT CONVERT(VARCHAR(64),HASHBYTES('SHA2_256',
      (SELECT * FROM [arc_ip_legacy_import_20261121_0259].dbo.ip_records ORDER BY ip_record_id FOR JSON PATH,INCLUDE_NULL_VALUES)),2) AS value`);
    await assert.rejects(bind(pool.request(), 1, 2, "0".repeat(64)).query(migration), /Staged asset data changed/);
    await assert.rejects(bind(pool.request(), 1, 2, fingerprint.recordset[0].value).query(migration), /Existing asset records differ/);

    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      const suffix = randomUUID();
      const user = await new sql.Request(transaction).input("subject", sql.NVarChar(255), `test-import-${suffix}`)
        .input("email", sql.NVarChar(320), `import-${suffix}@example.invalid`)
        .query("INSERT dbo.users(arcSubject,email,displayName) OUTPUT inserted.id VALUES(@subject,@email,'Synthetic import test')");
      const userId = user.recordset[0].id;
      const disclosure = await new sql.Request(transaction).input("userId", sql.Int, userId)
        .query("INSERT dbo.disclosures(title,abstract,createdBy) OUTPUT inserted.id VALUES('Synthetic import test','Test',@userId)");
      const disclosureId = disclosure.recordset[0].id;
      const patent = await new sql.Request(transaction).input("userId", sql.Int, userId).input("disclosureId", sql.Int, disclosureId)
        .query(`INSERT dbo.patent_cases(disclosureId,title,caseType,phase,createdBy) OUTPUT inserted.id
          VALUES(@disclosureId,'Synthetic patent','PROVISIONAL','PROVISIONAL',@userId)`);
      const patentId = patent.recordset[0].id;
      const assets = await new sql.Request(transaction).input("disclosureId", sql.Int, disclosureId).input("patentId", sql.Int, patentId)
        .query(`INSERT dbo.asset_register(disclosureId,patentCaseId,assetType,assetName)
          OUTPUT inserted.id VALUES(@disclosureId,@patentId,'PATENT','Synthetic one'),(@disclosureId,@patentId,'PATENT','Synthetic two')`);
      const [first, second] = assets.recordset.map((item) => item.id);
      const imported = await bind(new sql.Request(transaction), first, second, fingerprint.recordset[0].value).query(migration);
      assert.deepEqual(imported.recordset[0], { importedCount: 922, archivedCount: 2 });
      const counts = await new sql.Request(transaction).query(`SELECT
        (SELECT COUNT_BIG(*) FROM dbo.legacy_ip_assets) AS imported,
        (SELECT COUNT_BIG(*) FROM dbo.legacy_asset_replacement_archive) AS archived,
        (SELECT COUNT_BIG(*) FROM dbo.asset_register) AS currentAssets,
        (SELECT COUNT_BIG(*) FROM dbo.legacy_asset_import) AS imports`);
      assert.deepEqual(Object.values(counts.recordset[0]).map(Number), [922, 2, 0, 1]);
    } finally {
      await transaction.rollback();
    }
    const after = await pool.request().query(`SELECT COUNT_BIG(*) AS assets,
      CASE WHEN OBJECT_ID('dbo.legacy_ip_assets','U') IS NULL THEN 0 ELSE 1 END AS existing FROM dbo.asset_register`);
    assert.equal(Number(after.recordset[0].assets), 0);
    assert.equal(after.recordset[0].existing, 0);
  } finally {
    await closePool();
  }
});
