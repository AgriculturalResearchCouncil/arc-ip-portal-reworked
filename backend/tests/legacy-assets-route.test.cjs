const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

process.env.ARC_AUTH_BASE_URL ||= "http://localhost:3010";
process.env.DB_SERVER ||= "localhost";
process.env.DB_NAME ||= "test";
process.env.DB_USER ||= "test";
process.env.DB_PASSWORD ||= "test";

test("legacy assets restrict access and validate pagination, search and detail requests", async () => {
  const queryPath = require.resolve("../src/db/query.js");
  const previous = require.cache[queryPath];
  const calls = [];
  const sourceId = "550e8400-e29b-41d4-a716-446655440000";
  const id = `legacy:${sourceId}`;
  require.cache[queryPath] = { id: queryPath, filename: queryPath, loaded: true, exports: {
    query: async (statement, bind) => {
      const inputs = {};
      const request = { input: (name, _type, value) => { inputs[name] = value; return request; } };
      bind(request);
      calls.push({ statement, inputs });
      if (statement.includes("COUNT_BIG")) {
        return { recordsets: [[{ total: 3 }], [{ recordId: id, source: "LEGACY", sourceRecordId: sourceId }]] };
      }
      return { recordset: inputs.id === sourceId ? [{ sourceId, recordId: id, title: "Test" }] : [] };
    }
  } };
  const routePath = require.resolve("../src/routes/legacyAssets.js");
  delete require.cache[routePath];
  const app = express();
  app.use((req, _res, next) => {
    const role = req.get("x-test-role");
    if (role) req.user = { roles: [role] };
    next();
  });
  app.use("/assets", require(routePath).default);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const base = `http://127.0.0.1:${server.address().port}/assets`;
  const get = (path, role) => fetch(base + path, { headers: role ? { "x-test-role": role } : {} });
  try {
    assert.equal((await get("/", null)).status, 401);
    for (const role of ["USER", "PATENT_ATTORNEY"]) {
      assert.equal((await get("/", role)).status, 403);
      assert.equal((await get(`/${id}`, role)).status, 403);
    }
    assert.equal(calls.length, 0);
    for (const role of ["IP_OFFICER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN", "SUPER_ADMIN"]) {
      const response = await get("/?page=2&pageSize=1&search=%25_%5B%5C", role);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.deepEqual(await response.json(), {
        items: [{ recordId: id, source: "LEGACY", sourceRecordId: sourceId }], page: 2, pageSize: 1, total: 3, hasMore: true
      });
      assert.equal(calls.at(-1).inputs.offset, 1);
      assert.equal(calls.at(-1).inputs.pattern, "%\\%\\_\\[\\\\%");
    }
    for (const path of ["/?page=0", "/?pageSize=101", "/?search=" + "a".repeat(101), "/not-a-guid"]) {
      assert.equal((await get(path, "ADMIN")).status, 400);
    }
    const detail = await get(`/${id}`, "ADMIN");
    assert.equal(detail.status, 200);
    assert.equal((await detail.json()).asset.recordId, id);
    assert.equal((await get("/legacy:00000000-0000-0000-0000-000000000000", "ADMIN")).status, 404);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    delete require.cache[routePath];
    if (previous) require.cache[queryPath] = previous; else delete require.cache[queryPath];
  }
});
