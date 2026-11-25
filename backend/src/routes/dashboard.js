"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const asyncHandler_1 = require("../asyncHandler");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const router = (0, express_1.Router)();
/**
 * GET /dashboard
 *
 * Returns the metrics required by the portal dashboard:
 *   - top stat cards: total IP assets, active IP assets, active licences, granted patents
 *   - portfolio breakdown by asset category with per-category active count
 *   - key metrics: total and pending disclosures, active researchers, commercialisations
 *   - per-user counters retained for backwards compatibility:
 *       disclosures (own), assessments (own), unreadNotifications
 *
 * Portfolio breakdown merges native assets (dbo.asset_register) with
 * migrated/legacy assets (dbo.legacy_ip_assets) so historical and new data
 * appear together. category is normalised to upper-case so both tables line up.
 */
router.get("/", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const userId = req.user.id;

    // --- Global stats ------------------------------------------------------
    const statsResult = await (0, query_1.query)(`
      SELECT
        (SELECT COUNT(*) FROM dbo.asset_register) AS totalIpAssets,
        (SELECT COUNT(*) FROM dbo.asset_register WHERE status = 'ACTIVE') AS activeIpAssets,
        -- Active licences: placeholders, replace with the real predicate when the
        -- licence workflow is modelled. Kept on the row so the frontend interface
        -- does not change when the data source is wired up.
        (SELECT COUNT(*) FROM dbo.asset_register WHERE assetType = 'LICENCE' AND status = 'ACTIVE') AS activeLicences,
        -- Granted patents: driven by dbo.patent_grants, which is written by the
        -- patent grant route. One row per granted patent case.
        (SELECT COUNT(*) FROM dbo.patent_grants) AS grantedPatents,
        -- Pending disclosures: DRAFT and SUBMITTED are the two states where the
        -- IP office still needs to act.
        (SELECT COUNT(*) FROM dbo.disclosures WHERE status IN ('DRAFT','SUBMITTED')) AS pendingDisclosures,
        (SELECT COUNT(*) FROM dbo.disclosures) AS totalDisclosures,
        -- Active researchers: any active user with the USER role. Adjust the
        -- predicate if the definition changes.
        (SELECT COUNT(DISTINCT ur.userId)
           FROM dbo.UserRoles ur
           JOIN dbo.Roles r ON r.id = ur.roleId
           JOIN dbo.users u ON u.id = ur.userId
          WHERE r.name = 'USER' AND u.isActive = 1) AS activeResearchers,
        -- Commercialisations: placeholder until the commercialisation workflow
        -- is modelled. Left as 0 rather than removed so the frontend contract
        -- is stable.
        0 AS commercialisations
    `);
    const stats = statsResult.recordset[0];

    // --- Portfolio breakdown ----------------------------------------------
    // Merge native and legacy assets, normalise category and status, then
    // aggregate. `activeCount` is 0 when no asset in a category is active, and
    // the frontend only renders the "Active: N" pill when activeCount > 0.
    const breakdownResult = await (0, query_1.query)(`
      WITH unified_assets AS (
        SELECT UPPER(ar.assetType) AS category,
               CASE WHEN ar.status = 'ACTIVE' THEN 1 ELSE 0 END AS isActive
          FROM dbo.asset_register ar
        UNION ALL
        SELECT UPPER(l.record_type) AS category,
               CASE WHEN l.status = 'ACTIVE' THEN 1 ELSE 0 END AS isActive
          FROM dbo.legacy_ip_assets l
      )
      SELECT
        category,
        COUNT(*) AS count,
        SUM(isActive) AS activeCount
      FROM unified_assets
      GROUP BY category
      ORDER BY count DESC, category
    `);

    // --- Per-user counters (kept for existing callers) --------------------
    const disclosures = await (0, query_1.query)(
        "SELECT COUNT(*) AS total FROM dbo.disclosures WHERE createdBy=@userId",
        (request) => request.input("userId", pool_1.sql.Int, userId));
    const assessments = await (0, query_1.query)(
        "SELECT COUNT(*) AS total FROM dbo.assessments WHERE assessorId=@userId",
        (request) => request.input("userId", pool_1.sql.Int, userId));
    const notifications = await (0, query_1.query)(
        "SELECT COUNT(*) AS unread FROM dbo.notifications WHERE recipientId=@userId AND isRead=0",
        (request) => request.input("userId", pool_1.sql.Int, userId));

    res.json({
        // New dashboard payload
        totalIpAssets: stats.totalIpAssets,
        activeIpAssets: stats.activeIpAssets,
        activeLicences: stats.activeLicences,
        grantedPatents: stats.grantedPatents,
        pendingDisclosures: stats.pendingDisclosures,
        totalDisclosures: stats.totalDisclosures,
        activeResearchers: stats.activeResearchers,
        commercialisations: stats.commercialisations,
        portfolioBreakdown: breakdownResult.recordset,
        // Legacy counters, unchanged so existing callers keep working
        disclosures: disclosures.recordset[0].total,
        assessments: assessments.recordset[0].total,
        unreadNotifications: notifications.recordset[0].unread
    });
}));
exports.default = router;