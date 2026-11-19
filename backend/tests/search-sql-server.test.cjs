const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const email = process.env.TEST_SEARCH_USER_EMAIL;

test("SQL Server search returns user-linked records without exposing inaccessible records", { skip: !email }, async () => {
  const { getPool, closePool, sql } = require("../dist/db/pool.js");
  const source = fs.readFileSync(path.join(__dirname, "../dist/routes/search.js"), "utf8");
  const match = source.match(/\(0, query_1\.query\)\(`([\s\S]*?)`,/);
  assert.ok(match, "compiled search SQL must be present");
  const statement = Function(`return \`${match[1]}\``)();
  const pool = await getPool();

  async function search(q, userId, privileged) {
    const pattern = `%${q.replace(/[\\%_\[]/g, "\\$&")}%`;
    return (await pool.request()
      .input("limit", sql.Int, 50)
      .input("q", sql.NVarChar(100), q)
      .input("pattern", sql.NVarChar(202), pattern)
      .input("userId", sql.Int, userId)
      .input("privileged", sql.Bit, privileged)
      .input("canReadAllDisclosures", sql.Bit, privileged)
      .input("canReadAssessments", sql.Bit, privileged)
      .query(statement)).recordset;
  }

  try {
    const user = (await pool.request().input("email", sql.NVarChar(320), email)
      .query("SELECT id FROM dbo.users WHERE LOWER(email)=LOWER(@email)")).recordset[0];
    assert.ok(user, "configured search test user must exist");
    const results = await search(email, user.id, true);
    const sample = results.filter((row) => row.label === "DEMO ONLY - Sample crop innovation"
      || row.sublabel === "DEMO ONLY - Sample crop innovation"
      || row.meta === "DEMO ONLY - Sample crop innovation");
    for (const kind of ["person", "disclosure", "assessment", "pbr", "document"]) {
      assert.ok(sample.some((row) => row.kind === kind), `missing linked ${kind}`);
    }
    assert.ok(results.some((row) => row.kind === "patent" && row.label === "DEMO ONLY - Sample provisional patent"));
    assert.deepEqual(await search(email, -1, false), []);
    const unprivileged = await search(email, user.id, false);
    assert.ok(unprivileged.some((row) => row.kind === "disclosure" && row.label === "DEMO ONLY - Sample crop innovation"));
    assert.ok(!unprivileged.some((row) => row.kind === "patent" || row.kind === "assessment"));
    assert.ok((await search(`DEMO-USER-PAT-${user.id}`, user.id, true)).some((row) => row.kind === "patent"));
    assert.deepEqual(await search("%%", user.id, true), []);
  } finally {
    await closePool();
  }
});

test("relationship graph includes accessible linked records and excludes private records", { skip: !email }, async () => {
  const express = require("express");
  const { getPool, closePool, sql } = require("../dist/db/pool.js");
  const router = require("../dist/routes/search.js").default;
  const pool = await getPool();
  const user = (await pool.request().input("email", sql.NVarChar(320), email)
    .query("SELECT id FROM dbo.users WHERE LOWER(email)=LOWER(@email)")).recordset[0];
  assert.ok(user, "configured search test user must exist");
  let identity = { id: user.id, roles: ["ADMIN"] };
  const app = express();
  app.use((req, _res, next) => { req.user = identity; next(); });
  app.use("/search", router);
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const url = `http://127.0.0.1:${server.address().port}/search/graph?q=${encodeURIComponent(email)}`;
    const response = await fetch(url);
    assert.equal(response.status, 200, await response.clone().text());
    const graph = await response.json();
    for (const kind of ["person", "disclosure", "assessment", "pbr", "patent", "asset", "document"]) {
      assert.ok(graph.nodes.some((node) => node.kind === kind), `missing graph ${kind}`);
    }
    assert.ok(graph.edges.some((edge) => edge.label === "Inventor" || edge.label === "Created by"));
    assert.ok(graph.edges.some((edge) => edge.label === "Asset" && edge.source.startsWith("patent:")));
    assert.ok(graph.nodes.length <= 100);
    assert.ok(graph.edges.every((edge) => graph.nodes.some((node) => node.key === edge.source)
      && graph.nodes.some((node) => node.key === edge.target)));

    identity = { id: -1, roles: ["USER"] };
    const restricted = await fetch(url);
    assert.equal(restricted.status, 200);
    const hidden = await restricted.json();
    assert.deepEqual(hidden.nodes, []);
    assert.deepEqual(hidden.edges, []);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await closePool();
  }
});
