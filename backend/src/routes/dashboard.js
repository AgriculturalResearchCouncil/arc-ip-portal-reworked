"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const asyncHandler_1 = require("../asyncHandler");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const router = (0, express_1.Router)();
router.get("/", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const disclosures = await (0, query_1.query)("SELECT COUNT(*) AS total FROM dbo.disclosures WHERE createdBy=@userId", (request) => request.input("userId", pool_1.sql.Int, req.user.id));
    const assessments = await (0, query_1.query)("SELECT COUNT(*) AS total FROM dbo.assessments WHERE assessorId=@userId", (request) => request.input("userId", pool_1.sql.Int, req.user.id));
    const notifications = await (0, query_1.query)("SELECT COUNT(*) AS unread FROM dbo.notifications WHERE recipientId=@userId AND isRead=0", (request) => request.input("userId", pool_1.sql.Int, req.user.id));
    res.json({ disclosures: disclosures.recordset[0].total, assessments: assessments.recordset[0].total, unreadNotifications: notifications.recordset[0].unread });
}));
exports.default = router;
