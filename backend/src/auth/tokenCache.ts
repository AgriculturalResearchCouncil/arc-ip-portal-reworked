export function tokenCacheExpiresAt(token: string, now: number, maxTtlMs: number): number {
  const boundedTtl = Math.max(0, Math.min(60_000, maxTtlMs));
  const parts = token.split(".");
  if (parts.length !== 3) return now;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { exp?: unknown };
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) return now;
    return Math.max(now, Math.min(now + boundedTtl, payload.exp * 1000));
  } catch {
    return now;
  }
}
