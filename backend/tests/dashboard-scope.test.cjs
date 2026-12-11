const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

for (const role of ["IP_OFFICER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN", "USER", "PATENT_ATTORNEY"]) {
  test(`dashboard scope for ${role} follows the IP office role policy`, async () => {
    const queries = [];
    const query = async (statement, bind) => {
      const inputs = {};
      if (bind) bind({ input(name, _type, value) { inputs[name] = value; return this; } });
      queries.push({ statement, inputs });
      if (statement.includes("AS totalIpAssets")) return { recordset: [{
        totalIpAssets: 2, activeIpAssets: 1, activeLicences: 0, grantedPatents: 0,
        pendingDisclosures: 1, totalDisclosures: 2, activeResearchers: 0, commercialisations: 0
      }] };
      if (statement.includes("WITH unified_assets")) return { recordset: [{ category: "PATENT", count: 2, activeCount: 1 }] };
      if (statement.includes("SELECT UPPER(ar.assetType) AS category")) return { recordset: [{ category: "PATENT", count: 2, activeCount: 1 }] };
      if (statement.includes("AS total FROM dbo.disclosures")) return { recordset: [{ total: 1 }] };
      if (statement.includes("AS total FROM dbo.assessments")) return { recordset: [{ total: 1 }] };
      if (statement.includes("AS unread FROM dbo.notifications")) return { recordset: [{ unread: 0 }] };
      throw new Error(`Unexpected dashboard query: ${statement}`);
    };
    const restores = [
      installMock("../src/db/query.js", { query }),
      installMock("../src/db/pool.js", { sql: { Int: "int" } })
    ];
    const routePath = require.resolve("../src/routes/dashboard.js");
    delete require.cache[routePath];
    const app = express();
    app.use((req, _res, next) => { req.user = { id: 17, roles: [role] }; next(); });
    app.use("/dashboard", require(routePath).default);
    app.use((error, _req, res, _next) => res.status(500).json({ message: error.message }));
    const server = await new Promise((resolve) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/dashboard`);
      assert.equal(response.status, 200);
      const payload = await response.json();
      const shouldBeFull = ["IP_OFFICER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN"].includes(role);
      assert.equal(payload.dashboardScope, shouldBeFull ? "full" : "personal");
      const metricsQuery = queries.find(({ statement }) => statement.includes("AS totalIpAssets"));
      if (shouldBeFull) {
        assert.ok(queries.some(({ statement }) => statement.includes("dbo.legacy_ip_assets")));
        assert.equal(metricsQuery.inputs.userId, undefined);
      } else {
        assert.ok(metricsQuery.statement.includes("WHERE d.createdBy=@userId"));
        assert.ok(metricsQuery.statement.includes("dbo.disclosure_inventors"));
        assert.ok(metricsQuery.statement.includes("pc.attorneyUserId=@userId"));
        assert.equal(metricsQuery.inputs.userId, 17);
        assert.ok(!queries.some(({ statement }) => statement.includes("dbo.legacy_ip_assets")));
      }
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      delete require.cache[routePath];
      restores.reverse().forEach((restore) => restore());
    }
  });
}
