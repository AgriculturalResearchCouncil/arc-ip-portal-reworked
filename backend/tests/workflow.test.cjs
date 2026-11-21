const test = require("node:test");
const assert = require("node:assert/strict");
const {
  assertDisclosureCanSubmit,
  assertDisclosureTransition,
  assertPbrReady,
  assertPatentTransition
} = require("../dist/workflow/stateMachine");

test("disclosure submission requires 100 percent contribution and signatures", () => {
  assert.doesNotThrow(() => assertDisclosureCanSubmit([
    { contribution: 60, signedAt: new Date() },
    { contribution: 40, signedAt: new Date() }
  ]));
  assert.throws(() => assertDisclosureCanSubmit([
    { contribution: 60, signedAt: new Date() },
    { contribution: 39, signedAt: null }
  ]));
  assert.doesNotThrow(() => assertDisclosureCanSubmit([{ contribution: 60, signedAt: new Date() }], [{ contribution: 40 }]));
  assert.throws(() => assertDisclosureCanSubmit([{ contribution: 60, signedAt: null }], [{ contribution: 40 }]), /sign/);
  assert.throws(() => assertDisclosureCanSubmit([{ contribution: 60, signedAt: new Date() }], [{ contribution: 41 }]), /100%/);
  assert.throws(() => assertDisclosureCanSubmit([], [{ contribution: 100 }]), /100%/);
});

test("disclosure status transitions are constrained", () => {
  assert.doesNotThrow(() => assertDisclosureTransition("DRAFT", "SUBMITTED"));
  assert.throws(() => assertDisclosureTransition("DRAFT", "APPROVED"));
});

test("PBR submission requires a nonzero four-bit mask and a country", () => {
  assert.doesNotThrow(() => assertPbrReady(15, ["ZA"]));
  assert.throws(() => assertPbrReady(16, ["ZA"]));
  assert.throws(() => assertPbrReady(0, ["ZA"]));
  assert.throws(() => assertPbrReady(3, []));
});

test("patent phase, office-action, and renewal rules are enforced", () => {
  assert.doesNotThrow(() => assertPatentTransition("PROVISIONAL", "FILED", "PCT", "FILED"));
  assert.throws(() => assertPatentTransition("PROVISIONAL", "DRAFT", "PCT", "FILED"));
  assert.throws(() => assertPatentTransition("PROVISIONAL", "FILED", "NATIONAL", "FILED", { hasCountries: true }));
  assert.doesNotThrow(() => assertPatentTransition("PCT", "FILED", "NATIONAL", "FILED", { hasCountries: true }));
  assert.throws(() => assertPatentTransition("NATIONAL", "OFFICE_ACTION", "NATIONAL", "GRANTED", { officeActionResponded: false }));
  assert.throws(() => assertPatentTransition("NATIONAL", "GRANTED", "NATIONAL", "GRANTED", { renewals: 21 }));
});
