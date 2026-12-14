"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const asyncHandler_1 = require("../asyncHandler");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const router = (0, express_1.Router)();
const fullDashboardRoles = ["IP_OFFICER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN", "SUPER_ADMIN"];
const involvedDisclosuresCte = `WITH involved_disclosures AS (
  SELECT d.id,d.status FROM dbo.disclosures d
  WHERE d.createdBy=@userId OR d.seniorResearchManagerId=@userId
    OR EXISTS(SELECT 1 FROM dbo.disclosure_inventors i WHERE i.disclosureId=d.id AND i.userId=@userId)
    OR EXISTS(SELECT 1 FROM dbo.disclosure_assignments da
      WHERE da.disclosureId=d.id AND (da.managerId=@userId OR da.assignedBy=@userId))
    OR EXISTS(SELECT 1 FROM dbo.disclosure_officer_assignments oa
      WHERE oa.disclosureId=d.id AND (oa.officerId=@userId OR oa.assignedBy=@userId))
    OR EXISTS(SELECT 1 FROM dbo.disclosure_assignment_history ah
      WHERE ah.disclosureId=d.id AND (ah.previousOfficerId=@userId OR ah.newOfficerId=@userId OR ah.assignedBy=@userId))
    OR EXISTS(SELECT 1 FROM dbo.assessments a
      WHERE a.disclosureId=d.id AND (a.assessorId=@userId OR a.seniorSignedBy=@userId))
    OR EXISTS(SELECT 1 FROM dbo.assessment_comments ac
      JOIN dbo.assessments a ON a.id=ac.assessmentId
      WHERE a.disclosureId=d.id AND ac.commentedBy=@userId)
    OR EXISTS(SELECT 1 FROM dbo.disclosure_section_reviews sr
      JOIN dbo.assessments a ON a.id=sr.assessmentId
      WHERE a.disclosureId=d.id AND sr.reviewedBy=@userId)
    OR EXISTS(SELECT 1 FROM dbo.disclosure_section_review_events sre
      JOIN dbo.disclosure_section_reviews sr ON sr.id=sre.reviewId
      JOIN dbo.assessments a ON a.id=sr.assessmentId
      WHERE a.disclosureId=d.id AND sre.actorId=@userId)
    OR EXISTS(SELECT 1 FROM dbo.disclosure_screenings ds
      WHERE ds.disclosureId=d.id AND ds.screenedBy=@userId)
    OR EXISTS(SELECT 1 FROM dbo.pbrs p WHERE p.disclosureId=d.id AND p.createdBy=@userId)
    OR EXISTS(SELECT 1 FROM dbo.pbr_assessments pa
      JOIN dbo.pbrs p ON p.id=pa.pbrId
      WHERE p.disclosureId=d.id AND pa.assessorId=@userId)
    OR EXISTS(SELECT 1 FROM dbo.pbr_applications pba
      JOIN dbo.pbrs p ON p.id=pba.pbrId
      WHERE p.disclosureId=d.id AND pba.submittedBy=@userId)
    OR EXISTS(SELECT 1 FROM dbo.patent_cases pc
      WHERE pc.disclosureId=d.id AND (pc.createdBy=@userId OR pc.attorneyUserId=@userId OR pc.reviewedBy=@userId))
    OR EXISTS(SELECT 1 FROM dbo.patent_strategies ps
      JOIN dbo.assessments a ON a.id=ps.assessmentId
      WHERE a.disclosureId=d.id AND ps.createdBy=@userId)
    OR EXISTS(SELECT 1 FROM dbo.patent_assessment_recommendations par
      JOIN dbo.assessments a ON a.id=par.assessmentId
      WHERE a.disclosureId=d.id AND par.createdBy=@userId)
)`;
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
 * IP office roles receive global metrics and legacy assets. Other users receive
 * metrics for disclosures linked to them through authorship or workflow activity.
 *
 * Portfolio breakdown merges native assets (dbo.asset_register) with
 * migrated/legacy assets (dbo.legacy_ip_assets) so historical and new data
 * appear together. category is normalised to upper-case so both tables line up.
 */
router.get("/", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const userId = req.user.id;
    const isFullDashboard = req.user.roles.some((role) => fullDashboardRoles.includes(role));

    let statsResult;
    let breakdownResult;
    if (isFullDashboard) {
        // --- Global stats --------------------------------------------------
        statsResult = await (0, query_1.query)(`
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

        // --- Portfolio breakdown ------------------------------------------
        // Merge native and legacy assets so the office dashboard includes all records.
        breakdownResult = await (0, query_1.query)(`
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
    }
    else {
        statsResult = await (0, query_1.query)(`${involvedDisclosuresCte}
      , involved_assets AS (
        SELECT ar.assetType,ar.status FROM dbo.asset_register ar
        JOIN involved_disclosures d ON d.id=ar.disclosureId
      )
      SELECT
        (SELECT COUNT(*) FROM involved_assets) AS totalIpAssets,
        (SELECT COUNT(*) FROM involved_assets WHERE status='ACTIVE') AS activeIpAssets,
        (SELECT COUNT(*) FROM involved_assets WHERE assetType='LICENCE' AND status='ACTIVE') AS activeLicences,
        (SELECT COUNT(*) FROM dbo.patent_grants pg
          JOIN dbo.patent_cases pc ON pc.id=pg.patentCaseId
          JOIN involved_disclosures d ON d.id=pc.disclosureId) AS grantedPatents,
        (SELECT COUNT(*) FROM involved_disclosures WHERE status IN ('DRAFT','SUBMITTED')) AS pendingDisclosures,
        (SELECT COUNT(*) FROM involved_disclosures) AS totalDisclosures,
        0 AS activeResearchers,
        0 AS commercialisations`,
        (request) => request.input("userId", pool_1.sql.Int, userId));

        breakdownResult = await (0, query_1.query)(`${involvedDisclosuresCte}
      SELECT UPPER(ar.assetType) AS category,COUNT(*) AS count,
        SUM(CASE WHEN ar.status='ACTIVE' THEN 1 ELSE 0 END) AS activeCount
      FROM dbo.asset_register ar
      JOIN involved_disclosures d ON d.id=ar.disclosureId
      GROUP BY UPPER(ar.assetType)
      ORDER BY count DESC,category`,
        (request) => request.input("userId", pool_1.sql.Int, userId));
    }
    const stats = statsResult.recordset[0];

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
        dashboardScope: isFullDashboard ? "full" : "personal",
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