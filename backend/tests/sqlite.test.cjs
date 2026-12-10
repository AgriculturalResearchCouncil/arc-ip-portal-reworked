const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const schema = fs.readFileSync(path.join(__dirname, "fixtures", "sqlite-test-schema.sql"), "utf8");
const demoSchema = fs.readFileSync(path.join(__dirname, "..", "db", "sqlite-schema.sql"), "utf8");
const demoSeed = fs.readFileSync(path.join(__dirname, "..", "db", "sqlite-demo-seed.sql"), "utf8");
const demoCleanup = fs.readFileSync(path.join(__dirname, "..", "db", "sqlite-demo-cleanup.sql"), "utf8");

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

    db.prepare("INSERT INTO disclosure_external_parties(disclosureId,contribution) VALUES(?,?)").run(disclosure.lastInsertRowid, 0.01);
    assert.equal(submit.run(disclosure.lastInsertRowid).changes, 1);
    assert.equal(
      db.prepare("SELECT status FROM disclosures WHERE id=?").get(disclosure.lastInsertRowid).status,
      "SUBMITTED"
    );
  } finally {
    db.close();
  }
});

test("SQLite schema supports officer settings, assignment history, and notification idempotency", () => {
  const db = new Database(":memory:");
  try {
    db.exec(demoSchema);
    const user = db.prepare(
      "INSERT INTO users(arcSubject,email,displayName) VALUES(?,?,?)"
    ).run("arc-officer", "officer@example.test", "IP Officer");
    const disclosure = db.prepare("INSERT INTO disclosures(title,createdBy) VALUES(?,?)")
      .run("Assigned disclosure", user.lastInsertRowid);
    assert.ok(db.prepare("SELECT id FROM Roles WHERE name='IP_OFFICER'").get());
    assert.throws(() => db.prepare(
      "INSERT INTO ip_officer_assignment_settings(userId,capacity) VALUES(?,0)"
    ).run(user.lastInsertRowid), /CHECK constraint failed/);
    db.prepare("INSERT INTO ip_officer_assignment_settings(userId,capacity) VALUES(?,?)")
      .run(user.lastInsertRowid, 2);
    db.prepare(`INSERT INTO disclosure_officer_assignments(
      disclosureId,officerId,assignmentMethod,algorithmVersion,workloadSnapshotJson
    ) VALUES(?,?,'AUTOMATIC','weighted-capacity-v1','{"officerId":1}')`)
      .run(disclosure.lastInsertRowid, user.lastInsertRowid);
    db.prepare(`INSERT INTO disclosure_assignment_history(
      disclosureId,newOfficerId,assignmentMethod,algorithmVersion,workloadSnapshotJson
    ) VALUES(?,?,'AUTOMATIC','weighted-capacity-v1','{"officerId":1}')`)
      .run(disclosure.lastInsertRowid, user.lastInsertRowid);
    const notification = db.prepare(
      "INSERT INTO notifications(recipientId,title,message,eventKey) VALUES(?,?,?,?)"
    );
    notification.run(user.lastInsertRowid, "Assignment", "Review the disclosure", "assignment:1");
    assert.throws(() => notification.run(
      user.lastInsertRowid, "Assignment", "Review the disclosure", "assignment:1"
    ), /UNIQUE constraint failed/);
  } finally {
    db.close();
  }
});

test("SQLite demo setup seeds and removes a complete synthetic workflow", () => {
  const db = new Database(":memory:");
  try {
    db.exec(demoSchema);
    db.exec(demoSeed);
    db.exec(demoSeed);

    const expectedCounts = {
      users: 1,
      UserRoles: 5,
      Campuses: 1,
      ProtectionMechanisms: 5,
      countries: 1,
      Jurisdictions: 1,
      disclosures: 1,
      disclosure_inventors: 1,
      disclosure_external_parties: 1,
      assessments: 1,
      assessment_comments: 1,
      pbrs: 1,
      pbr_assessments: 1,
      pbr_strategies: 1,
      pbr_country_selections: 1,
      pbr_applications: 1,
      patent_assessments: 1,
      patent_strategies: 1,
      patent_cases: 3,
      patent_case_countries: 1,
      documents: 1,
      patent_office_actions: 1,
      patent_specification_versions: 1,
      patent_office_action_decisions: 1,
      patent_grants: 1,
      patent_renewals: 1,
      asset_register: 1,
      notifications: 1,
      audit_events: 1
    };
    for (const [table, expected] of Object.entries(expectedCounts)) {
      assert.equal(db.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get().count, expected, table);
    }
    assert.deepEqual(db.pragma("foreign_key_check"), []);
    assert.equal(
      db.prepare("SELECT filingDate,priorityDate,jurisdictionId FROM patent_cases WHERE id=9003").get().priorityDate,
      "2026-02-02"
    );
    assert.equal(
      db.prepare("SELECT status,researcherDecision FROM patent_specification_versions WHERE id=9001").get().status,
      "APPROVED"
    );

    db.exec(demoCleanup);
    assert.deepEqual(db.pragma("foreign_key_check"), []);
    for (const table of Object.keys(expectedCounts).filter((name) => name !== "UserRoles")) {
      assert.equal(db.prepare(`SELECT COUNT(*) AS count FROM "${table}" WHERE id=9001`).get().count, 0, table);
    }
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM UserRoles WHERE userId=9001").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM patent_cases").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM ProtectionMechanisms").get().count, 5);
  } finally {
    db.close();
  }
});

test("one disclosure can have assessments for different protection types", () => {
  const db = new Database(":memory:");
  try {
    db.exec(demoSchema);
    db.exec(demoSeed);
    const patent = db.prepare("SELECT id FROM ProtectionMechanisms WHERE code='PATENT'").get();
    const pbr = db.prepare("SELECT id FROM ProtectionMechanisms WHERE code='PBR'").get();
    assert.ok(patent && pbr);
    const insert = db.prepare("INSERT INTO assessments(disclosureId,assessorId,protectionMechanismId) VALUES(?,?,?)");
    insert.run(9001, 9001, patent.id);
    insert.run(9001, 9001, pbr.id);
    const mechanisms = db.prepare(`SELECT pm.code FROM assessments a
      JOIN ProtectionMechanisms pm ON pm.id=a.protectionMechanismId
      WHERE a.disclosureId=9001 AND pm.code IN ('PATENT','PBR')`).all();
    assert.deepEqual(new Set(mechanisms.map((row) => row.code)), new Set(['PATENT', 'PBR']));
    assert.deepEqual(db.pragma("foreign_key_check"), []);
  } finally {
    db.close();
  }
});

test("requested protection type is stored independently of assessments", () => {
  const db = new Database(":memory:");
  try {
    db.exec(demoSchema);
    db.exec(demoSeed);
    const patent = db.prepare("SELECT id FROM ProtectionMechanisms WHERE code='PATENT'").get();
    db.prepare("UPDATE disclosures SET requestedProtectionMechanismId=? WHERE id=9001").run(patent.id);
    assert.equal(db.prepare(`SELECT pm.code FROM disclosures d JOIN ProtectionMechanisms pm
      ON pm.id=d.requestedProtectionMechanismId WHERE d.id=9001`).get().code, "PATENT");
    const assessmentCount = db.prepare("SELECT COUNT(*) AS count FROM assessments WHERE disclosureId=9001").get().count;
    assert.equal(assessmentCount, 1);
    assert.throws(() => db.prepare("UPDATE disclosures SET requestedProtectionMechanismId=99999 WHERE id=9001").run(), /FOREIGN KEY constraint failed/);
    assert.deepEqual(db.pragma("foreign_key_check"), []);
  } finally {
    db.close();
  }
});

test("initial screening stores a separate mechanism and reason without changing the disclosure request", () => {
  const db = new Database(":memory:");
  try {
    db.exec(demoSchema);
    db.exec(demoSeed);
    const mechanisms = db.prepare("SELECT id,code FROM ProtectionMechanisms WHERE code IN ('PATENT','PBR')").all();
    const patentId = mechanisms.find((mechanism) => mechanism.code === "PATENT").id;
    const pbrId = mechanisms.find((mechanism) => mechanism.code === "PBR").id;
    db.prepare("UPDATE disclosures SET requestedProtectionMechanismId=? WHERE id=9001").run(patentId);
    db.prepare(`INSERT INTO disclosure_screenings(disclosureId,status,selectedProtectionMechanismId,
      comments,protectionMechanismChangeReason,screenedBy,screenedAt)
      VALUES(9001,'COMPLETE',?,'Initial review','Better suited to the submitted invention',9001,CURRENT_TIMESTAMP)`)
      .run(pbrId);

    const result = db.prepare(`SELECT d.requestedProtectionMechanismId,s.selectedProtectionMechanismId,
      s.protectionMechanismChangeReason FROM disclosures d
      JOIN disclosure_screenings s ON s.disclosureId=d.id WHERE d.id=9001`).get();
    assert.equal(result.requestedProtectionMechanismId, patentId);
    assert.equal(result.selectedProtectionMechanismId, pbrId);
    assert.equal(result.protectionMechanismChangeReason, "Better suited to the submitted invention");
    assert.deepEqual(db.pragma("foreign_key_check"), []);
  } finally {
    db.close();
  }
});
