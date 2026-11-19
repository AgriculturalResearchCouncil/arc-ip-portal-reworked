const test = require("node:test");
const assert = require("node:assert/strict");
const { notificationEmail } = require("../dist/email/content.js");

test("known workflow notifications contain an action and direct link without record contents", () => {
  const result = notificationEmail({ title: "Disclosure submitted", resourceType: "disclosure", resourceId: 23 }, "http://arcgeoserver01.arc.local:8201");
  assert.match(result.text, /Disclosure #23.*IP management review/);
  assert.match(result.text, /http:\/\/arcgeoserver01\.arc\.local:8201\/disclosures\/23/);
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
