"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const asyncHandler_1 = require("../asyncHandler");
const middleware_1 = require("../auth/middleware");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const validation_1 = require("../validation");
const errors_1 = require("../errors");
const router = (0, express_1.Router)();
const eventDetails = `
  SELECT a.id,a.userId,u.displayName AS userName,u.email,a.action,a.resourceType,a.resourceId,
    a.detailsJson,a.createdAt,linkedDisclosure.id AS disclosureId,linkedDisclosure.title AS disclosureName,
    COALESCE(directDisclosure.title,assessmentDisclosure.title,caseRecord.title,renewalCase.title,
      pbrDisclosure.title,strategyDisclosure.title,documentRecord.fileName,targetUser.displayName,notification.title) AS resourceName
  FROM audit_page a
  JOIN dbo.users u ON u.id=a.userId
  LEFT JOIN dbo.disclosures directDisclosure ON a.resourceType='disclosure' AND directDisclosure.id=a.resourceId
  LEFT JOIN dbo.assessments assessment ON a.resourceType IN ('assessment','pbr_assessment') AND assessment.id=a.resourceId
  LEFT JOIN dbo.disclosures assessmentDisclosure ON assessmentDisclosure.id=assessment.disclosureId
  LEFT JOIN dbo.patent_cases caseRecord ON a.resourceType='patent_case' AND caseRecord.id=a.resourceId
  LEFT JOIN dbo.patent_renewals renewal ON a.resourceType='patent_renewal' AND renewal.id=a.resourceId
  LEFT JOIN dbo.patent_cases renewalCase ON renewalCase.id=renewal.patentCaseId
  LEFT JOIN dbo.patent_strategies patentStrategy ON a.resourceType='patent_strategy' AND patentStrategy.id=a.resourceId
  LEFT JOIN dbo.assessments strategyAssessment ON strategyAssessment.id=patentStrategy.assessmentId
  LEFT JOIN dbo.disclosures strategyDisclosure ON strategyDisclosure.id=strategyAssessment.disclosureId
  LEFT JOIN dbo.pbr_strategies pbrStrategy ON a.resourceType='pbr_strategy' AND pbrStrategy.id=a.resourceId
  LEFT JOIN dbo.pbr_applications pbrApplication ON a.resourceType='pbr_application' AND pbrApplication.id=a.resourceId
  LEFT JOIN dbo.pbrs pbr ON pbr.id=CASE WHEN a.resourceType='pbr' THEN a.resourceId
    ELSE COALESCE(pbrStrategy.pbrId,pbrApplication.pbrId) END
  LEFT JOIN dbo.disclosures pbrDisclosure ON pbrDisclosure.id=pbr.disclosureId
  LEFT JOIN dbo.documents documentRecord ON a.resourceType='document' AND documentRecord.id=a.resourceId
  LEFT JOIN dbo.assessments documentAssessment ON documentAssessment.id=documentRecord.assessmentId
  LEFT JOIN dbo.patent_cases documentCase ON documentCase.id=documentRecord.patentCaseId
  LEFT JOIN dbo.disclosures linkedDisclosure ON linkedDisclosure.id=COALESCE(
    directDisclosure.id,assessment.disclosureId,caseRecord.disclosureId,renewalCase.disclosureId,
    pbr.disclosureId,strategyAssessment.disclosureId,documentRecord.disclosureId,
    documentAssessment.disclosureId,documentCase.disclosureId)
  LEFT JOIN dbo.users targetUser ON a.resourceType='user' AND targetUser.id=a.resourceId
  LEFT JOIN dbo.notifications notification ON a.resourceType='notification' AND notification.id=a.resourceId`;
router.get("/", (0, middleware_1.requireRoles)("ADMIN", "SENIOR_MANAGER"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const page = (0, validation_1.parseBody)(zod_1.z.coerce.number().int().min(1).max(1000).default(1), req.query.page);
    const pageSize = (0, validation_1.parseBody)(zod_1.z.coerce.number().int().min(1).max(100).default(50), req.query.pageSize);
    const result = await (0, query_1.query)(`WITH audit_page AS (
      SELECT * FROM dbo.audit_events ORDER BY createdAt DESC,id DESC
      OFFSET @offset ROWS FETCH NEXT @fetchSize ROWS ONLY
    ) ${eventDetails}
    ORDER BY a.createdAt DESC,a.id DESC`, (request) => request.input("offset", pool_1.sql.Int, (page - 1) * pageSize).input("fetchSize", pool_1.sql.Int, pageSize + 1));
    res.json({ events: result.recordset.slice(0, pageSize), page, pageSize, hasMore: page < 1000 && result.recordset.length > pageSize });
}));
router.get("/:id", (0, middleware_1.requireRoles)("ADMIN", "SENIOR_MANAGER"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`WITH audit_page AS (SELECT * FROM dbo.audit_events WHERE id=@id)
    ${eventDetails}`, (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "Audit event not found", "not_found");
    res.json({ event: result.recordset[0] });
}));
exports.default = router;
