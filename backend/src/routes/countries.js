"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const asyncHandler_1 = require("../asyncHandler");
const query_1 = require("../db/query");
const router = (0, express_1.Router)();
router.get("/", (0, asyncHandler_1.asyncHandler)(async (_req, res) => {
    const result = await (0, query_1.query)("SELECT id,name,COALESCE(isoCode,code) AS isoCode,region FROM dbo.countries WHERE isActive=1 ORDER BY name");
    res.json(result.recordset);
}));
exports.default = router;
