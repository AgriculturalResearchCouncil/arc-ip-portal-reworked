const test = require("node:test");
const assert = require("node:assert/strict");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

test("notification inbox and archive isolate users, paginate, and preserve unread state", {
  skip: process.env.TEST_NOTIFICATION_ARCHIVE_SQL !== "true"
}, async () => {
  const express = require("express");
  const { getPool, closePool, sql } = require("../src/db/pool.js");
  const tx = new sql.Transaction(await getPool());
  await tx.begin();
  await new sql.Request(tx).batch(`
    CREATE TABLE #notifications (
      id INT PRIMARY KEY, recipientId INT NOT NULL, title NVARCHAR(250) NOT NULL,
      message NVARCHAR(MAX) NOT NULL, resourceType NVARCHAR(50) NULL, resourceId INT NULL,
      isRead BIT NOT NULL, readAt DATETIME2(3) NULL, archivedAt DATETIME2(3) NULL,
      restoredAt DATETIME2(3) NULL, createdAt DATETIME2(3) NOT NULL
    );
    CREATE TABLE #audit_events (userId INT,action NVARCHAR(100),resourceType NVARCHAR(50),resourceId INT);
    ;WITH numbers AS (SELECT 1 AS n UNION ALL SELECT n+1 FROM numbers WHERE n<45)
    INSERT #notifications(id,recipientId,title,message,isRead,createdAt)
      SELECT n,1,'Update','Details',0,DATEADD(second,n,CAST('2026-01-01' AS DATETIME2)) FROM numbers;
    INSERT #notifications(id,recipientId,title,message,isRead,createdAt)
      VALUES(100,2,'Other','Details',0,'2026-01-01');
  `);
  const rewrite = (statement) => statement.replaceAll("dbo.notifications", "#notifications").replaceAll("dbo.audit_events", "#audit_events");
  class Request {
    constructor() { this.request = new sql.Request(tx); }
    input(...args) { this.request.input(...args); return this; }
    query(statement) { return this.request.query(rewrite(statement)); }
  }
  class Transaction {
    async begin() {}
    async commit() {}
    async rollback() {}
  }
  const restores = [
    installMock("../src/db/pool.js", { getPool: async () => ({}), sql: { ...sql, Request, Transaction } }),
    installMock("../src/db/query.js", { query: async (statement, bind) => {
      const request = new Request();
      return (bind ? bind(request) : request).query(statement);
    } }),
    installMock("../src/auth/middleware.js", { requireRoles: () => (_req, _res, next) => next() }),
    installMock("../src/audit.js", { auditMutation: async () => {} })
  ];
  const routePath = require.resolve("../src/routes/notifications.js");
  delete require.cache[routePath];
  const app = express();
  app.use((req, _res, next) => { req.user = { id: Number(req.header("x-user-id") || 1), roles: ["USER"] }; next(); });
  app.use("/notifications", require(routePath).default);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}/notifications`;
    const get = async (path, headers) => {
      const response = await fetch(`${base}${path}`, { headers });
      assert.equal(response.status, 200);
      return response.json();
    };
    const active = await get("?scope=active&page=1");
    assert.equal(active.items.length, 20);
    assert.deepEqual(active.items.map((item) => item.id), Array.from({ length: 20 }, (_, i) => 45 - i));
    const archive = await get("?scope=archive&page=1");
    assert.equal(archive.items.length, 20);
    assert.equal(archive.hasMore, true);
    assert.equal((await get("?scope=archive&page=2")).items.length, 5);
    assert.equal((await get("/unread-count")).unreadCount, 45);
    assert.equal((await get("?scope=active&page=1", { "x-user-id": "2" })).items.length, 1);
    assert.equal((await fetch(`${base}/45/archive`, { method: "PATCH", headers: { "x-user-id": "2" } })).status, 404);
    assert.equal((await fetch(`${base}/45/archive`, { method: "PATCH" })).status, 200);
    assert.ok((await get("?scope=archive&page=1")).items.some((item) => item.id === 45));
    assert.equal((await get("/unread-count")).unreadCount, 45);
    assert.equal((await fetch(`${base}/1/restore`, { method: "PATCH" })).status, 200);
    assert.ok((await get("?scope=active&page=1")).items.some((item) => item.id === 1));
    assert.equal((await get("/unread-count")).unreadCount, 45);
    assert.equal((await fetch(`${base}/1/read`, { method: "PATCH" })).status, 200);
    assert.equal((await get("/unread-count")).unreadCount, 44);
    assert.equal((await fetch(`${base}?scope=archive&page=0`)).status, 400);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    delete require.cache[routePath];
    restores.reverse().forEach((restore) => restore());
    await tx.rollback();
    await closePool();
  }
});
