const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const schema = fs.readFileSync(path.join(__dirname, "fixtures", "sqlite-test-schema.sql"), "utf8");

function createTestDatabase() {
  const db = new Database(":memory:");
  db.exec(schema);
  return db;
}

test("SQLite test fixture enforces role assignment and foreign keys", () => {
  const db = createTestDatabase();
  try {
    const user = db.prepare(
      "INSERT INTO users(arcSubject,email,displayName) VALUES(?,?,?)"
    ).run("arc-100", "ncubez@arc.agric.za", "Test Administrator");
    const adminRole = db.prepare("SELECT id FROM Roles WHERE name='ADMIN'").get();
    db.prepare("INSERT INTO UserRoles(userId,roleId) VALUES(?,?)").run(user.lastInsertRowid, adminRole.id);
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM UserRoles ur JOIN Roles r ON r.id=ur.roleId WHERE r.name='ADMIN'").get().count,
      1
    );
    assert.throws(
      () => db.prepare("INSERT INTO UserRoles(userId,roleId) VALUES(?,?)").run(9999, adminRole.id),
      /FOREIGN KEY constraint failed/
    );
  } finally {
    db.close();
  }
});

test("SQLite test fixture only allows signed disclosure submissions totaling 100 percent", () => {
  const db = createTestDatabase();
  try {
    const disclosure = db.prepare("INSERT INTO disclosures(title) VALUES(?)").run("Test disclosure");
    const submit = db.prepare("UPDATE disclosures SET status='SUBMITTED' WHERE id=?");
    assert.throws(() => submit.run(disclosure.lastInsertRowid), /requires signed inventors totaling 100 percent/);

    const addInventor = db.prepare(
      "INSERT INTO disclosure_inventors(disclosureId,fullName,contribution,signatureData,signedAt) VALUES(?,?,?,?,?)"
    );
    addInventor.run(disclosure.lastInsertRowid, "Inventor One", 60, Buffer.from("signature"), "2026-01-01T00:00:00Z");
    addInventor.run(disclosure.lastInsertRowid, "Inventor Two", 39.99, Buffer.from("signature"), "2026-01-01T00:00:00Z");
    assert.throws(() => submit.run(disclosure.lastInsertRowid), /requires signed inventors totaling 100 percent/);

    addInventor.run(disclosure.lastInsertRowid, "Inventor Three", 0.01, Buffer.from("signature"), "2026-01-01T00:00:00Z");
    assert.equal(submit.run(disclosure.lastInsertRowid).changes, 1);
    assert.equal(
      db.prepare("SELECT status FROM disclosures WHERE id=?").get(disclosure.lastInsertRowid).status,
      "SUBMITTED"
    );
  } finally {
    db.close();
  }
});
