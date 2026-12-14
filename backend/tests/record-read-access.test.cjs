const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

process.env.ARC_AUTH_BASE_URL ||= "http://localhost:3010";
process.env.DB_SERVER ||= "localhost";
process.env.DB_NAME ||= "test";
process.env.DB_USER ||= "test";
process.env.DB_PASSWORD ||= "test";

test("record-reader roles receive global disclosure and document read scope", async () => {
  const queryPath = require.resolve("../src/db/query.js");
  const previousQuery = require.cache[queryPath];
  const calls = [];
  require.cache[queryPath] = {
    id: queryPath,
    filename: queryPath,
    loaded: true,
    exports: {
      query: async (statement, bind) => {
        const inputs = {};
        const request = { input: (name, _type, value) => { inputs[name] = value; return request; } };
        if (bind) bind(request);
        calls.push({ statement, inputs });
        const recordset = statement.includes("SELECT id,status,createdBy FROM dbo.disclosures")
          ? [{ id: 1, status: "SUBMITTED", createdBy: 1 }]
          : [];
        return { recordset };
      }
    }
  };
  const documentsPath = require.resolve("../src/routes/documents.js");
  const disclosuresPath = require.resolve("../src/routes/disclosures.js");
  delete require.cache[documentsPath];
  delete require.cache[disclosuresPath];
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: 1, roles: [req.get("x-test-role")] };
    next();
  });
  app.use("/documents", require(documentsPath).default);
  app.use("/disclosures", require(disclosuresPath).default);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const role of ["IP_OFFICER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN", "SUPER_ADMIN", "PATENT_ATTORNEY"]) {
      for (const endpoint of ["/disclosures", "/documents"]) {
        const response = await fetch(`${base}${endpoint}`, { headers: { "x-test-role": role } });
        assert.equal(response.status, 200);
      }
      assert.equal(calls.at(-2).inputs.canReadAll, true, `${role} should see all disclosures`);
      assert.equal(calls.at(-1).inputs.privileged, true, `${role} should see all documents`);
    }

    for (const [endpoint, scope] of [["/disclosures", "canReadAll"], ["/documents", "privileged"]]) {
      const response = await fetch(`${base}${endpoint}`, { headers: { "x-test-role": "USER" } });
      assert.equal(response.status, 200);
      assert.equal(calls.at(-1).inputs[scope], false, "ordinary users retain personal record scope");
    }
    for (const role of ["IP_OFFICER", "SENIOR_MANAGER", "SUPER_ADMIN"]) {
      const response = await fetch(`${base}/disclosures/1/submit`, { headers: { "x-test-role": role } });
      assert.equal(response.status, 200, `${role} can read submission status`);
    }
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    delete require.cache[documentsPath];
    delete require.cache[disclosuresPath];
    if (previousQuery) require.cache[queryPath] = previousQuery;
    else delete require.cache[queryPath];
  }
});
