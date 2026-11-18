import { createHash } from "node:crypto";
import type { RequestHandler } from "express";
import { HttpError } from "../errors";
import type { ArcIdentity } from "../types";
import { arcAuthClient } from "./arcAuthClient";
import { provisionIdentity } from "./userRepository";
import { config } from "../config";
import { tokenCacheExpiresAt } from "./tokenCache";

const cache = new Map<string, { identity: ArcIdentity; expiresAt: number }>();

export const authenticate: RequestHandler = (req, _res, next) => {
  const header = req.header("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return next(new HttpError(401, "Bearer token required", "unauthorized"));
  const digest = createHash("sha256").update(token).digest("hex");
  const cached = cache.get(digest);
  const identityPromise = cached && cached.expiresAt > Date.now()
    ? Promise.resolve(cached.identity)
    : arcAuthClient.validate(token).then((identity) => {
      const now = Date.now();
      const expiresAt = tokenCacheExpiresAt(token, now, config.ARC_AUTH_VALIDATE_CACHE_TTL_MS);
      if (expiresAt > now) cache.set(digest, { identity, expiresAt });
      if (cache.size > 5000) {
        for (const [key, value] of cache) if (value.expiresAt <= now) cache.delete(key);
        if (cache.size > 5000) cache.delete(cache.keys().next().value as string);
      }
      return identity;
    });
  void identityPromise.then(provisionIdentity).then((user) => {
    req.user = user;
    next();
  }).catch(next);
};

export function requireRoles(...roles: string[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, "Authentication required", "unauthorized"));
    if (!req.user.roles.some((role) => roles.includes(role))) return next(new HttpError(403, "Insufficient permissions", "forbidden"));
    next();
  };
}
