const test = require("node:test");
const assert = require("node:assert/strict");
const { notificationEmail } = require("../src/email/content.js");

test("disclosure submission email contains creator contact and direct link", () => {
  const result = notificationEmail({ title: "Disclosure submitted", resourceType: "disclosure", resourceId: 23 },
    "http://arcgeoserver01.arc.local:8201", { displayName: "Example Creator", email: "creator@example.invalid" });
  assert.match(result.text, /Disclosure #23.*IP management review/);
  assert.match(result.text, /http:\/\/arcgeoserver01\.arc\.local:8201\/disclosures\/23/);
  assert.match(result.text, /Creator: Example Creator\nEmail: creator@example\.invalid\nPhone: Not available/);
  assert.match(result.html, /Open the ARC IP Portal/);
});

test("disclosure submission email fails if creator contact is unavailable", () => {
  assert.throws(() => notificationEmail({ title: "Disclosure submitted", resourceType: "disclosure", resourceId: 23 }),
    /creator contact information is unavailable/);
});

test("assignment emails provide the requested action and contacts", () => {
  const assigned = notificationEmail({ title: "Disclosure assigned", resourceType: "disclosure", resourceId: 23 },
    "https://portal.example.test", { displayName: "Creator", email: "creator@example.test" });
  assert.match(assigned.text, /Creator: Creator\nEmail: creator@example\.test\nPhone: Not available/);
  assert.match(assigned.text, /https:\/\/portal\.example\.test\/assignments/);
  const accepted = notificationEmail({ title: "Disclosure assignment accepted", resourceType: "disclosure", resourceId: 23 },
    "https://portal.example.test", undefined, "Manager: Manager\nEmail: manager@example.test\nPhone: Not available");
  assert.match(accepted.text, /Manager: Manager/);
  assert.match(accepted.text, /https:\/\/portal\.example\.test\/disclosures\/23/);
  assert.throws(() => notificationEmail({ title: "Disclosure assignment accepted", resourceType: "disclosure", resourceId: 23 }), /unavailable/);
  const withPhone = notificationEmail({ title: "Disclosure submitted", resourceType: "disclosure", resourceId: 23 },
    undefined, { displayName: "Creator", email: "creator@example.test", phone: "(012) 123-4567" });
  assert.match(withPhone.text, /Phone: \(012\) 123-4567/);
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

test("officer assignment notifications use safe direct links and escaped HTML", () => {
  const result = notificationEmail({ title: "Disclosure officer assigned", resourceType: "disclosure", resourceId: 23 },
    "https://portal.example.test");
  assert.match(result.subject, /Disclosure officer assigned \| #23/);
  assert.match(result.text, /https:\/\/portal\.example\.test\/disclosures\/23/);
  const escaped = notificationEmail({ title: "Disclosure assignment accepted", resourceType: "disclosure", resourceId: 23 },
    undefined, undefined, "Manager: <Manager & Co>");
  assert.match(escaped.html, /&lt;Manager &amp; Co&gt;/);
  assert.doesNotMatch(escaped.html, /<Manager & Co>/);
});
