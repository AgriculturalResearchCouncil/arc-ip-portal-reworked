const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { randomUUID } = require("node:crypto");

test("read-only legacy asset API returns every imported record and literal search results", {
  skip: process.env.RUN_LEGACY_ASSET_LIVE_READ_TEST !== "1"
}, async () => {
  const { config } = require("../src/config.js");
  assert.equal(config.DB_NAME, "arc_ip_portal_reworked", "live verification must target the approved destination");
  const { getPool, closePool, sql } = require("../src/db/pool.js");
  const router = require("../src/routes/legacyAssets.js").default;
  const app = express();
  app.use((req, _res, next) => { req.user = { roles: ["ADMIN"] }; next(); });
  app.use("/assets", router);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: "Request failed" }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const base = `http://127.0.0.1:${server.address().port}/assets`;
  try {
    const pool = await getPool();
    const count = (await pool.request().query("SELECT COUNT(*) AS total FROM dbo.legacy_ip_assets")).recordset[0].total;
    assert.ok(count > 0, "destination must contain imported records");
    const ids = new Set();
    let first;
    for (let page = 1; page <= Math.ceil(count / 100); page++) {
      const response = await fetch(`${base}?page=${page}&pageSize=100`);
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.total, count);
      assert.equal(result.hasMore, page * 100 < count);
      assert.equal(result.items.length, Math.min(100, count - (page - 1) * 100));
      first ||= result.items[0];
      for (const item of result.items) ids.add(item.recordId);
    }
    assert.equal(ids.size, count);
    const detail = await fetch(`${base}/${encodeURIComponent(first.recordId)}`);
    assert.equal(detail.status, 200);
    const asset = (await detail.json()).asset;
    assert.equal(asset.recordId, first.recordId);
    assert.equal(asset.title, first.title);
    const missing = await fetch(`${base}/legacy:${randomUUID()}`);
    assert.equal(missing.status, 404);
    for (const term of [first.title.slice(0, 10), "%", "_", "["]) {
      const pattern = `%${term.replace(/[\\%_\[]/g, "\\$&")}%`;
      const expected = (await pool.request().input("pattern", sql.NVarChar(202), pattern).query(
        `SELECT COUNT(*) AS total FROM dbo.legacy_ip_assets
         WHERE title LIKE @pattern ESCAPE '\\'
           OR record_type LIKE @pattern ESCAPE '\\' OR status LIKE @pattern ESCAPE '\\'`
      )).recordset[0].total;
      const response = await fetch(`${base}?search=${encodeURIComponent(term)}`);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).total, expected);
    }
    console.log(`Verified ${count} legacy assets through the read-only API.`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await closePool();
  }
});
