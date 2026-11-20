const test = require("node:test");
const assert = require("node:assert/strict");
const { notificationEmail } = require("../dist/email/content.js");

test("disclosure submission email contains creator contact and direct link", () => {
  const result = notificationEmail({ title: "Disclosure submitted", resourceType: "disclosure", resourceId: 23 },
    "http://arcgeoserver01.arc.local:8201", { displayName: "Example Creator", email: "creator@example.invalid" });
  assert.match(result.text, /Disclosure #23.*IP management review/);
  assert.match(result.text, /http:\/\/arcgeoserver01\.arc\.local:8201\/disclosures\/23/);
  assert.match(result.text, /Creator: Example Creator\nEmail: creator@example\.invalid\nPhone: Not available/);
});

test("disclosure submission email fails if creator contact is unavailable", () => {
  assert.throws(() => notificationEmail({ title: "Disclosure submitted", resourceType: "disclosure", resourceId: 23 }),
    /creator contact information is unavailable/);
});

test("unknown and mismatched notifications use a generic safe link", () => {
  for (const notification of [
    { title: "Confidential invention name", resourceType: "assessment", resourceId: 8 },
    { title: "Assessment submitted", resourceType: "disclosure", resourceId: 8 },
    { title: "Assessment submitted", resourceType: "assessment", resourceId: -1 }
  ]) {
    const result = notificationEmail(notification, "https://portal.example.test");
    assert.match(result.text, /portal\.example\.test\/notifications/);
    assert.doesNotMatch(result.text, /Confidential invention name/);
  }
});

test("email remains usable if portal URL is not configured", () => {
  assert.doesNotMatch(notificationEmail({ title: "", resourceType: null, resourceId: null }).text, /Open the portal/);
});
