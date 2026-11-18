const test = require("node:test");
const assert = require("node:assert/strict");
const { tokenCacheExpiresAt } = require("../dist/auth/tokenCache.js");
const { arcAuthFailure } = require("../dist/auth/arcAuthErrors.js");

function tokenWithExp(exp) {
  const payload = Buffer.from(JSON.stringify({ exp })).toString("base64url");
  return `header.${payload}.signature`;
}

test("ARC token validation cache respects exp and the configured TTL cap", () => {
  const now = 1_000_000;
  assert.equal(tokenCacheExpiresAt(tokenWithExp(1_020), now, 60_000), 1_020_000);
  assert.equal(tokenCacheExpiresAt(tokenWithExp(1_120), now, 60_000), 1_060_000);
  assert.equal(tokenCacheExpiresAt(tokenWithExp(999), now, 60_000), now);
  assert.equal(tokenCacheExpiresAt("not-a-jwt", now, 60_000), now);
});

test("ARC validation 401 and unavailable errors map to interceptor-compatible status and codes", () => {
  const expired = arcAuthFailure(401, true);
  assert.equal(expired.status, 401);
  assert.equal(expired.code, "AUTH_EXPIRED");
  const unavailable = arcAuthFailure(503);
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.code, "AUTH_UNAVAILABLE");
  assert.equal(arcAuthFailure(401).code, "AUTH_INVALID");
});
