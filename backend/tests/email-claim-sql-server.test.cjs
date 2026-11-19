const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

test("email claim works after a serializable transaction without touching real messages", {
  skip: process.env.TEST_EMAIL_CLAIM_SQL !== "true"
}, async () => {
  const { getPool, closePool, sql } = require("../dist/db/pool.js");
  const { claimEmailStatement } = require("../dist/email/worker.js");
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    await new sql.Request(transaction).batch(`
      CREATE TABLE #outbox (id INT PRIMARY KEY, notificationId INT NOT NULL, status NVARCHAR(20),
        leaseToken UNIQUEIDENTIFIER NULL, leaseUntil DATETIME2 NULL, attempts INT,
        nextAttemptAt DATETIME2);
      CREATE TABLE #notifications (id INT PRIMARY KEY, recipientId INT, title NVARCHAR(250),
        resourceType NVARCHAR(50), resourceId INT);
      CREATE TABLE #users (id INT PRIMARY KEY, email NVARCHAR(320));
      INSERT #users VALUES (1,'test@example.invalid');
      INSERT #notifications VALUES (1,1,'Assessment submitted','assessment',17);
      INSERT #outbox VALUES (1,1,'PENDING',NULL,NULL,0,DATEADD(minute,-1,SYSUTCDATETIME()));
    `);
    const statement = claimEmailStatement
      .replaceAll("dbo.notification_email_outbox", "#outbox")
      .replaceAll("dbo.notifications", "#notifications")
      .replaceAll("dbo.users", "#users");
    const result = await new sql.Request(transaction).input("lease", sql.UniqueIdentifier, randomUUID()).query(statement);
    assert.equal(result.recordset.length, 1);
    assert.equal(result.recordset[0].attempts, 1);
    assert.equal(result.recordset[0].resourceId, 17);
    const second = await new sql.Request(transaction).input("lease", sql.UniqueIdentifier, randomUUID()).query(statement);
    assert.equal(second.recordset.length, 0);
  } finally {
    await transaction.rollback();
    await closePool();
  }
});
