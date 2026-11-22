"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAdmin = void 0;
const errors_1 = require("../errors");
const types_1 = require("../types");
const requireAdmin = (req, _res, next) => {
    if (!req.user)
        return next(new errors_1.HttpError(401, "Authentication required", "unauthorized"));
    if (!(0, types_1.hasRole)(req.user, "ADMIN"))
        return next(new errors_1.HttpError(403, "Administrator role required", "forbidden"));
    next();
};
exports.requireAdmin = requireAdmin;
