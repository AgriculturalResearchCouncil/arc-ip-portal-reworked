"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const arcAuthClient_1 = require("../auth/arcAuthClient");
const middleware_1 = require("../auth/middleware");
const userRepository_1 = require("../auth/userRepository");
const asyncHandler_1 = require("../asyncHandler");
const config_1 = require("../config");
const pool_1 = require("../db/pool");
const query_1 = require("../db/query");
const loginContact_1 = require("../auth/loginContact");
const errors_1 = require("../errors");
const validation_1 = require("../validation");
const router = (0, express_1.Router)();
function authUser(user) {
    return {
        id: user.id,
        username: user.subject,
        email: user.email,
        displayName: user.name,
        firstName: user.firstName ?? null,
        lastName: user.lastName ?? null,
        department: user.department ?? null,
        title: user.title ?? null,
        campus: user.campus ?? null,
        roles: user.roles
    };
}
router.post("/login", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const body = (0, validation_1.parseBody)(zod_1.z.object({ username: zod_1.z.string().trim().min(1), password: zod_1.z.string().min(1) }), req.body);
    const response = await arcAuthClient_1.arcAuthClient.login(body);
    if (!response || typeof response.token !== "string" || typeof response.expiresIn !== "string") {
        throw new errors_1.HttpError(502, "ARC Auth returned an invalid login response", "arc_auth_error");
    }
    const identity = await arcAuthClient_1.arcAuthClient.validate(response.token);
    let phone;
    try {
        phone = (0, loginContact_1.loginPhone)(response, identity.email);
    }
    catch (error) {
        console.error("ARC Auth contact could not be verified", error instanceof Error ? error.message : "Invalid contact");
        throw new errors_1.HttpError(502, "ARC Auth returned inconsistent contact information", "arc_auth_error");
    }
    const user = await (0, userRepository_1.provisionIdentity)(identity);
    const updated = await (0, query_1.query)("UPDATE dbo.users SET phone=@phone WHERE id=@id AND arcSubject=@subject AND isActive=1", (request) => request.input("phone", pool_1.sql.NVarChar(100), phone).input("id", pool_1.sql.Int, user.id)
        .input("subject", pool_1.sql.NVarChar(255), identity.subject));
    if (!updated.rowsAffected[0])
        throw new errors_1.HttpError(502, "ARC Auth identity could not be matched to the user account", "arc_auth_error");
    res.json({ token: response.token, expiresIn: response.expiresIn, user: authUser(user), roles: user.roles });
}));
router.get("/me", middleware_1.authenticate, (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const user = authUser(req.user);
    res.json({ user, roles: user.roles });
}));
router.post("/refresh", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const body = (0, validation_1.parseBody)(zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()), req.body);
    res.json(await arcAuthClient_1.arcAuthClient.refresh(body, req.header("authorization")));
}));
router.post("/validate", middleware_1.authenticate, (req, res) => res.json({ valid: true, user: req.user }));
router.post("/logout", middleware_1.authenticate, (_req, res) => res.status(204).end());
router.get("/health", (0, asyncHandler_1.asyncHandler)(async (_req, res) => {
    const results = await Promise.allSettled([arcAuthClient_1.arcAuthClient.health(), (0, pool_1.getPool)()]);
    const auth = results[0].status === "fulfilled";
    const database = results[1].status === "fulfilled";
    res.status(auth && database ? 200 : 503).json({ status: auth && database ? "ok" : "degraded", auth, database, environment: config_1.config.NODE_ENV });
}));
exports.default = router;
