"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const asyncHandler_1 = require("../asyncHandler");
const middleware_1 = require("../auth/middleware");
const query_1 = require("../db/query");
const router = (0, express_1.Router)();
router.get("/", (0, middleware_1.requireRoles)("USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"), (0, asyncHandler_1.asyncHandler)(async (_req, res) => {
    const result = await (0, query_1.query)("SELECT id,code,name,description FROM dbo.ProtectionMechanisms WHERE isActive=1 ORDER BY name");
    res.json(result.recordset);
}));
exports.default = router;
