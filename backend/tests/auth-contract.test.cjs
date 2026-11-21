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

test("directory search forwards the bearer token and validates the upstream response", async () => {
  const configPath = require.resolve("../dist/config.js");
  const clientPath = require.resolve("../dist/auth/arcAuthClient.js");
  const previousConfig = require.cache[configPath];
  const previousClient = require.cache[clientPath];
  const previousFetch = global.fetch;
  require.cache[configPath] = {
    id: configPath, filename: configPath, loaded: true,
    exports: { config: { ARC_AUTH_BASE_URL: "http://localhost:3010", ARC_AUTH_TIMEOUT_MS: 8000 } }
  };
  delete require.cache[clientPath];
  try {
    global.fetch = async (url, options) => {
      assert.equal(url, "http://localhost:3010/api/users/search?search=Jane+Doe");
      assert.equal(options.headers.authorization, "Bearer example");
      return new Response(JSON.stringify({
        success: true, users: [{ username: "jane", name: "Jane Doe", email: null }], truncated: true
      }), { status: 200 });
    };
    const { arcAuthClient } = require(clientPath);
    const identity = arcAuthClient.identity({ user: {
      userId: "jane", email: "jane@example.com", displayName: "Jane", campus: "  ISCw  "
    } });
    assert.equal(identity.campus, "ISCw");
    assert.equal(arcAuthClient.identity({ user: { userId: "jane", email: "jane@example.com", campus: "unknown" } }).campus, null);
    assert.equal(arcAuthClient.identity({ user: { userId: "jane", email: "jane@example.com" } }).campus, null);
    assert.deepEqual(await arcAuthClient.searchUsers("Jane Doe", "Bearer example"), {
      users: [{ username: "jane", name: "Jane Doe", email: null }], truncated: true
    });
    global.fetch = async () => new Response(JSON.stringify({ users: [] }), { status: 200 });
    await assert.rejects(arcAuthClient.searchUsers("Jane Doe", "Bearer example"), { status: 502, code: "arc_auth_error" });
  } finally {
    global.fetch = previousFetch;
    if (previousConfig) require.cache[configPath] = previousConfig; else delete require.cache[configPath];
    if (previousClient) require.cache[clientPath] = previousClient; else delete require.cache[clientPath];
  }
});
