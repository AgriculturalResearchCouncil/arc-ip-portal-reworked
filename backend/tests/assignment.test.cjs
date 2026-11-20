const test = require("node:test");
const assert = require("node:assert/strict");
const { addBusinessDays } = require("../dist/workflow/assignment.js");

test("assignment deadlines count South African weekdays and retain time", () => {
  const friday = new Date("2026-11-20T13:00:00Z");
  assert.equal(addBusinessDays(friday, 2).toISOString(), "2026-11-24T13:00:00.000Z");
  assert.equal(addBusinessDays(friday, 5).toISOString(), "2026-11-27T13:00:00.000Z");
  const nearMidnight = new Date("2026-11-20T22:30:00Z");
  assert.equal(addBusinessDays(nearMidnight, 2).toISOString(), "2026-11-24T22:30:00.000Z");
  assert.equal(friday.toISOString(), "2026-11-20T13:00:00.000Z");
});
