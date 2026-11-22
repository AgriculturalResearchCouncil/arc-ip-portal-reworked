"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authenticate = void 0;
exports.requireRoles = requireRoles;
const node_crypto_1 = require("node:crypto");
const errors_1 = require("../errors");
const arcAuthClient_1 = require("./arcAuthClient");
const userRepository_1 = require("./userRepository");
const config_1 = require("../config");
const tokenCache_1 = require("./tokenCache");
const cache = new Map();
const authenticate = (req, _res, next) => {
    const header = req.header("authorization");
    const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token)
        return next(new errors_1.HttpError(401, "Bearer token required", "unauthorized"));
    const digest = (0, node_crypto_1.createHash)("sha256").update(token).digest("hex");
    const cached = cache.get(digest);
    const identityPromise = cached && cached.expiresAt > Date.now()
        ? Promise.resolve(cached.identity)
        : arcAuthClient_1.arcAuthClient.validate(token).then((identity) => {
            const now = Date.now();
            const expiresAt = (0, tokenCache_1.tokenCacheExpiresAt)(token, now, config_1.config.ARC_AUTH_VALIDATE_CACHE_TTL_MS);
            if (expiresAt > now)
                cache.set(digest, { identity, expiresAt });
            if (cache.size > 5000) {
                for (const [key, value] of cache)
                    if (value.expiresAt <= now)
                        cache.delete(key);
                if (cache.size > 5000)
                    cache.delete(cache.keys().next().value);
            }
            return identity;
        });
    void identityPromise.then(userRepository_1.provisionIdentity).then((user) => {
        req.user = user;
        next();
    }).catch(next);
};
exports.authenticate = authenticate;
function requireRoles(...roles) {
    return (req, _res, next) => {
        if (!req.user)
            return next(new errors_1.HttpError(401, "Authentication required", "unauthorized"));
        if (!req.user.roles.some((role) => roles.includes(role)))
            return next(new errors_1.HttpError(403, "Insufficient permissions", "forbidden"));
        next();
    };
}
