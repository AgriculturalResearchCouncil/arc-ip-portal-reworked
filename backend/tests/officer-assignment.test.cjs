const test = require("node:test");
const assert = require("node:assert/strict");

function installMock(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => { if (previous) require.cache[resolved] = previous; else delete require.cache[resolved]; };
}

function loadAssignmentService({ candidates = [], current = null, eligible = true } = {}) {
  const calls = [];
  let finalInputs;
  class Request {
    constructor() { this.values = {}; }
    input(name, _type, value) { this.values[name] = value; return this; }
    async query(statement) {
      calls.push(statement);
      if (statement.includes("sp_getapplock")) return { recordset: [{ result: 0 }] };
      if (statement.includes("SELECT officerId,assignmentMethod")) {
        return { recordset: current ? [current] : [] };
      }
      if (statement.includes("SELECT u.id,s.maxActiveWorkload")) {
        if (!eligible) return { recordset: [] };
        return { recordset: [{
          id: this.values.officer,
          maxActiveWorkload: typeof eligible === "object" ? eligible.maxActiveWorkload : null,
          activeWorkload: typeof eligible === "object" ? eligible.activeWorkload : 0
        }] };
      }
      if (statement.includes("SELECT u.id,COALESCE(s.capacity,1)")) return { recordset: candidates };
      if (statement.includes("DECLARE @now DATETIME2(3)")) {
        finalInputs = this.values;
        return { recordset: [{
          historyId: 31, officerId: this.values.officer, assignmentMethod: this.values.method
        }] };
      }
      throw new Error(`Unexpected SQL in assignment test: ${statement}`);
    }
  }
  const restore = installMock("../src/config.js", {
    config: { AUTO_DISCLOSURE_ASSIGNMENT_ENABLED: true }
  });
  const poolRestore = installMock("../src/db/pool.js", {
    sql: { Request, Int: "int", NVarChar: (size) => `nvarchar(${size})`, MAX: -1 }
  });
  const modulePath = require.resolve("../src/workflow/assignment.js");
  delete require.cache[modulePath];
  return {
    service: require(modulePath),
    calls,
    get finalInputs() { return finalInputs; },
    cleanup() {
      delete require.cache[modulePath];
      poolRestore();
      restore();
    }
  };
}

test("automatic assignment selects the lowest normalized workload deterministically", async () => {
  const fixture = loadAssignmentService({ candidates: [
    { id: 8, activeWorkload: 6, capacity: 10, maxActiveWorkload: null, lastAutomaticAssignment: new Date("2026-01-01") },
    { id: 3, activeWorkload: 4, capacity: 5, maxActiveWorkload: null, lastAutomaticAssignment: null },
    { id: 6, activeWorkload: 5, capacity: 10, maxActiveWorkload: null, lastAutomaticAssignment: null }
  ] });
  try {
    const result = await fixture.service.assignDisclosureOfficer({}, 12, 4, null, null);
    assert.equal(result.assignment.officerId, 6);
    assert.equal(result.assignment.assignmentMethod, "AUTOMATIC");
    assert.equal(fixture.finalInputs.algorithm, "weighted-capacity-v1");
    assert.match(fixture.finalInputs.snapshot, /"normalizedWorkload":0\.5/);
  } finally {
    fixture.cleanup();
  }
});

test("automatic assignment tie-breaks by oldest automatic assignment then stable ID", async () => {
  const fixture = loadAssignmentService({ candidates: [
    { id: 9, activeWorkload: 2, capacity: 4, maxActiveWorkload: null, lastAutomaticAssignment: null },
    { id: 4, activeWorkload: 1, capacity: 2, maxActiveWorkload: null, lastAutomaticAssignment: new Date("2026-01-01") },
    { id: 2, activeWorkload: 2, capacity: 4, maxActiveWorkload: null, lastAutomaticAssignment: null }
  ] });
  try {
    const result = await fixture.service.assignDisclosureOfficer({}, 12, 4, null, null);
    assert.equal(result.assignment.officerId, 2);
  } finally {
    fixture.cleanup();
  }
});

test("existing assignments are preserved by automatic assignment", async () => {
  const fixture = loadAssignmentService({
    current: { officerId: 7, assignmentMethod: "MANUAL" }
  });
  try {
    const result = await fixture.service.assignDisclosureOfficer({}, 12, 4, null, null);
    assert.equal(result.changed, false);
    assert.equal(result.assignment.officerId, 7);
    assert.equal(fixture.calls.some((statement) => statement.includes("SELECT u.id,COALESCE(s.capacity,1)")), false);
  } finally {
    fixture.cleanup();
  }
});

test("automatic assignment leaves the disclosure unassigned when no officer has capacity", async () => {
  const fixture = loadAssignmentService({ candidates: [
    { id: 9, activeWorkload: 2, capacity: 1, maxActiveWorkload: 2, lastAutomaticAssignment: null }
  ] });
  try {
    const result = await fixture.service.assignDisclosureOfficer({}, 12, 4, null, null);
    assert.equal(result.changed, false);
    assert.equal(result.assignment, null);
  } finally {
    fixture.cleanup();
  }
});

test("manual assignment rejects unavailable or non-officer accounts", async () => {
  const fixture = loadAssignmentService({ eligible: false });
  try {
    await assert.rejects(fixture.service.assignDisclosureOfficer({}, 12, 4, 9, undefined),
      (error) => error.status === 422);
  } finally {
    fixture.cleanup();
  }
});

test("manual assignment respects a configured hard workload limit", async () => {
  const fixture = loadAssignmentService({ eligible: { maxActiveWorkload: 2, activeWorkload: 2 } });
  try {
    await assert.rejects(fixture.service.assignDisclosureOfficer({}, 12, 4, 9, undefined),
      (error) => error.status === 409);
  } finally {
    fixture.cleanup();
  }
});
