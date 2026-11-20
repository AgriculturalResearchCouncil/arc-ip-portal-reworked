const test = require("node:test");
const assert = require("node:assert/strict");
const { loginPhone } = require("../dist/auth/loginContact.js");

test("accepts phone only for the matched validated identity", () => {
  const response = { user: { email: " Person@arc.agric.za ", phone: " (012) 123-4567 " } };
  assert.equal(loginPhone(response, "person@arc.agric.za"), "(012) 123-4567");
  assert.throws(() => loginPhone(response, "other@arc.agric.za"), /does not match/);
});

test("handles missing phone but rejects invalid contact and multiline values", () => {
  assert.equal(loginPhone({ user: { email: "user@arc.agric.za" } }, "user@arc.agric.za"), null);
  assert.equal(loginPhone({ user: { email: "user@arc.agric.za", phone: "" } }, "user@arc.agric.za"), null);
  assert.throws(() => loginPhone({}, "user@arc.agric.za"), /no valid user contact/);
  assert.throws(() => loginPhone({ user: { email: "user@arc.agric.za", phone: "123\n456" } }, "user@arc.agric.za"), /invalid phone/);
});
