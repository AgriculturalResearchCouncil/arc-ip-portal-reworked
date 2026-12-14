"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const asyncHandler_1 = require("../asyncHandler");
const query_1 = require("../db/query");
const pool_1 = require("../db/pool");
const validation_1 = require("../validation");
const zod_1 = require("zod");
const recordAccess_1 = require("../recordAccess");
const router = (0, express_1.Router)();
const managerRoles = ["ADMIN", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY"];
function isPrivileged(user) {
    return (0, recordAccess_1.canReadAllRecords)(user) || user.roles.some((role) => managerRoles.includes(role));
}
const searchQuery = zod_1.z.string().trim().min(1).max(100).refine((value) => value.length >= 2 || /^\d$/.test(value), "Enter at least two characters, or a numeric record ID");
async function findSearchResults(q, limit, user) {
    const canReadAllDisclosures = !user.roles.includes("USER") || user.roles.length > 1;
    const privileged = isPrivileged(user);
    const canReadAssessments = (0, recordAccess_1.canReadAllRecords)(user);
    const pattern = `%${q.replace(/[\\%_\[]/g, "\\$&")}%`;
    const result = await (0, query_1.query)(`WITH accessible_disclosures AS (
       SELECT d.id,d.createdBy FROM dbo.disclosures d
       WHERE @canReadAllDisclosures=1 OR d.createdBy=@userId OR EXISTS(
         SELECT 1 FROM dbo.disclosure_inventors i WHERE i.disclosureId=d.id AND i.userId=@userId
       )
     ),
     people AS (
       SELECT d.id AS disclosureId,u.id,u.displayName AS label,u.email AS sublabel,
         u.firstName,u.lastName,u.department,u.title,u.arcSubject
       FROM accessible_disclosures d JOIN dbo.users u ON u.id=d.createdBy
       UNION
       SELECT i.disclosureId,COALESCE(i.userId,-i.id),COALESCE(u.displayName,i.fullName),
         COALESCE(u.email,i.campusCompany),u.firstName,u.lastName,
         COALESCE(u.department,i.campusCompany),u.title,u.arcSubject
       FROM dbo.disclosure_inventors i
       JOIN accessible_disclosures d ON d.id=i.disclosureId
       LEFT JOIN dbo.users u ON u.id=i.userId
     ),
     matched_people AS (
       SELECT * FROM people WHERE label LIKE @pattern ESCAPE '\\' OR sublabel LIKE @pattern ESCAPE '\\'
         OR firstName LIKE @pattern ESCAPE '\\' OR lastName LIKE @pattern ESCAPE '\\'
         OR department LIKE @pattern ESCAPE '\\' OR title LIKE @pattern ESCAPE '\\' OR arcSubject LIKE @pattern ESCAPE '\\'
     )
     SELECT TOP (@limit) results.kind,results.id,results.label,results.sublabel,results.meta,results.parentId
     FROM (
       SELECT 'disclosure' AS kind,d.id,d.title AS label,
         COALESCE(d.projectCode,d.projectName,d.status) AS sublabel,d.status AS meta,
         CAST(NULL AS INT) AS parentId,d.updatedAt AS updatedAt
       FROM dbo.disclosures d
       JOIN accessible_disclosures access ON access.id=d.id
       WHERE d.title LIKE @pattern ESCAPE '\\' OR d.projectName LIKE @pattern ESCAPE '\\'
         OR d.projectCode LIKE @pattern ESCAPE '\\' OR d.abstract LIKE @pattern ESCAPE '\\'
         OR d.summaryNewIP LIKE @pattern ESCAPE '\\' OR d.description LIKE @pattern ESCAPE '\\'
         OR d.broadDescription LIKE @pattern ESCAPE '\\' OR d.technicalDetailsJson LIKE @pattern ESCAPE '\\'
         OR d.campusName LIKE @pattern ESCAPE '\\' OR d.seniorResearchManagerName LIKE @pattern ESCAPE '\\'
         OR d.declarationPlace LIKE @pattern ESCAPE '\\' OR d.status LIKE @pattern ESCAPE '\\'
         OR CONVERT(NVARCHAR(10),d.disclosureDate,23) LIKE @pattern ESCAPE '\\'
         OR CONVERT(NVARCHAR(10),d.declarationDate,23) LIKE @pattern ESCAPE '\\'
         OR CONVERT(NVARCHAR(20),d.id)=@q
         OR EXISTS(SELECT 1 FROM matched_people person WHERE person.disclosureId=d.id)
         OR EXISTS(SELECT 1 FROM dbo.disclosure_external_parties ep WHERE ep.disclosureId=d.id
           AND (ep.fullName LIKE @pattern ESCAPE '\\' OR ep.company LIKE @pattern ESCAPE '\\' OR ep.capacity LIKE @pattern ESCAPE '\\'))
       UNION ALL
       SELECT 'patent' AS kind,c.id,c.title AS label,
         COALESCE(c.applicationNumber,c.phase) AS sublabel,c.status AS meta,c.disclosureId AS parentId,c.updatedAt AS updatedAt
       FROM dbo.patent_cases c
       JOIN dbo.disclosures d ON d.id=c.disclosureId
       LEFT JOIN dbo.Jurisdictions j ON j.id=c.jurisdictionId
       WHERE @privileged=1 AND (c.title LIKE @pattern ESCAPE '\\' OR c.applicationNumber LIKE @pattern ESCAPE '\\'
         OR d.title LIKE @pattern ESCAPE '\\' OR c.phase LIKE @pattern ESCAPE '\\' OR c.caseType LIKE @pattern ESCAPE '\\'
         OR c.status LIKE @pattern ESCAPE '\\' OR c.reviewDecision LIKE @pattern ESCAPE '\\'
         OR c.reviewComments LIKE @pattern ESCAPE '\\' OR j.name LIKE @pattern ESCAPE '\\' OR j.code LIKE @pattern ESCAPE '\\'
         OR CONVERT(NVARCHAR(10),c.filingDate,23) LIKE @pattern ESCAPE '\\'
         OR CONVERT(NVARCHAR(10),c.priorityDate,23) LIKE @pattern ESCAPE '\\'
         OR CONVERT(NVARCHAR(20),c.id)=@q
         OR EXISTS(SELECT 1 FROM matched_people person WHERE person.disclosureId=c.disclosureId)
         OR EXISTS(SELECT 1 FROM dbo.users actor WHERE actor.id IN (c.createdBy,c.attorneyUserId,c.reviewedBy)
           AND (actor.displayName LIKE @pattern ESCAPE '\\' OR actor.email LIKE @pattern ESCAPE '\\' OR actor.arcSubject LIKE @pattern ESCAPE '\\'))
         OR EXISTS(SELECT 1 FROM dbo.patent_grants g WHERE g.patentCaseId=c.id AND g.grantNumber LIKE @pattern ESCAPE '\\')
         OR EXISTS(SELECT 1 FROM dbo.patent_office_actions oa WHERE oa.patentCaseId=c.id
           AND (oa.description LIKE @pattern ESCAPE '\\' OR oa.response LIKE @pattern ESCAPE '\\' OR oa.status LIKE @pattern ESCAPE '\\'
             OR CONVERT(NVARCHAR(10),oa.dueDate,23) LIKE @pattern ESCAPE '\\'
             OR EXISTS(SELECT 1 FROM dbo.patent_office_action_decisions decision WHERE decision.officeActionId=oa.id
               AND (decision.decision LIKE @pattern ESCAPE '\\' OR decision.comments LIKE @pattern ESCAPE '\\'
                 OR decision.responseInstructions LIKE @pattern ESCAPE '\\'))))
         OR EXISTS(SELECT 1 FROM dbo.patent_renewals renewal WHERE renewal.patentCaseId=c.id
           AND (renewal.status LIKE @pattern ESCAPE '\\' OR CONVERT(NVARCHAR(10),renewal.renewalYear)=@q))
         OR EXISTS(SELECT 1 FROM dbo.patent_case_countries pc JOIN dbo.countries country ON country.id=pc.countryId
           WHERE pc.patentCaseId=c.id AND (country.name LIKE @pattern ESCAPE '\\' OR country.code LIKE @pattern ESCAPE '\\'))
         OR EXISTS(SELECT 1 FROM dbo.asset_register asset WHERE asset.patentCaseId=c.id
           AND (asset.assetName LIKE @pattern ESCAPE '\\' OR asset.assetNumber LIKE @pattern ESCAPE '\\'
             OR asset.status LIKE @pattern ESCAPE '\\' OR CONVERT(NVARCHAR(10),asset.expiryDate,23) LIKE @pattern ESCAPE '\\')))
       UNION ALL
       -- ------------------------------------------------------------------
       -- Specification versions as their own hit kind (new).
       -- Gate on @privileged because specification drafts are internal.
       -- The label surfaces the version number and the meta surfaces the
       -- status so a search for "APPROVED" or "v2" finds the right rows.
       -- ------------------------------------------------------------------
       SELECT 'patent_specification' AS kind,v.id,
         CONCAT('Specification v',v.versionNumber) AS label,
         c.title AS sublabel,v.status AS meta,c.id AS parentId,v.createdAt AS updatedAt
       FROM dbo.patent_specification_versions v
       JOIN dbo.patent_cases c ON c.id=v.patentCaseId
       WHERE @privileged=1
         AND (CONVERT(NVARCHAR(20),v.versionNumber) LIKE @pattern ESCAPE '\\'
              OR v.status LIKE @pattern ESCAPE '\\'
              OR c.title LIKE @pattern ESCAPE '\\'
              OR CONVERT(NVARCHAR(20),c.id)=@q)
       UNION ALL
       SELECT 'pbr' AS kind,a.id,COALESCE(a.applicationNumber,d.title) AS label,
         d.title AS sublabel,a.status AS meta,d.id AS parentId,a.createdAt AS updatedAt
       FROM dbo.pbr_applications a
       JOIN dbo.pbrs p ON p.id=a.pbrId
       JOIN dbo.disclosures d ON d.id=p.disclosureId
       LEFT JOIN dbo.Jurisdictions j ON j.id=a.jurisdictionId
       WHERE (@privileged=1 OR d.createdBy=@userId)
         AND (a.applicationNumber LIKE @pattern ESCAPE '\\' OR a.status LIKE @pattern ESCAPE '\\'
           OR d.title LIKE @pattern ESCAPE '\\' OR a.formDataJson LIKE @pattern ESCAPE '\\'
           OR j.name LIKE @pattern ESCAPE '\\' OR j.code LIKE @pattern ESCAPE '\\'
           OR CONVERT(NVARCHAR(10),a.filedAt,23) LIKE @pattern ESCAPE '\\'
           OR CONVERT(NVARCHAR(20),a.id)=@q
           OR EXISTS(SELECT 1 FROM matched_people person WHERE person.disclosureId=d.id)
           OR (@privileged=1 AND (
             EXISTS(SELECT 1 FROM dbo.pbr_assessments pa WHERE pa.pbrId=p.id AND (
               pa.varietyOverview LIKE @pattern ESCAPE '\\' OR pa.innovationNovelty LIKE @pattern ESCAPE '\\'
               OR pa.commercialPotential LIKE @pattern ESCAPE '\\' OR pa.strategicAlignment LIKE @pattern ESCAPE '\\'
               OR pa.ownershipConfirmation LIKE @pattern ESCAPE '\\' OR pa.collaboratorRights LIKE @pattern ESCAPE '\\'
               OR pa.fundingAgreements LIKE @pattern ESCAPE '\\' OR pa.comments LIKE @pattern ESCAPE '\\'
               OR pa.conclusion LIKE @pattern ESCAPE '\\'))
             OR EXISTS(SELECT 1 FROM dbo.pbr_strategies ps WHERE ps.pbrId=p.id
               AND (ps.strategy LIKE @pattern ESCAPE '\\' OR ps.rationale LIKE @pattern ESCAPE '\\' OR ps.strategyJson LIKE @pattern ESCAPE '\\'))
             OR EXISTS(SELECT 1 FROM dbo.pbr_country_selections cs JOIN dbo.countries country ON country.id=cs.countryId
               WHERE cs.pbrId=p.id AND (country.name LIKE @pattern ESCAPE '\\' OR country.code LIKE @pattern ESCAPE '\\')))))
       UNION ALL
       SELECT 'assessment' AS kind,a.id,d.title AS label,
         pm.name AS sublabel,a.status AS meta,d.id AS parentId,a.updatedAt AS updatedAt
       FROM dbo.assessments a
       JOIN dbo.disclosures d ON d.id=a.disclosureId
       LEFT JOIN dbo.ProtectionMechanisms pm ON pm.id=a.protectionMechanismId
       WHERE @canReadAssessments=1 AND (d.title LIKE @pattern ESCAPE '\\' OR a.status LIKE @pattern ESCAPE '\\'
         OR a.decision LIKE @pattern ESCAPE '\\' OR a.decisionComments LIKE @pattern ESCAPE '\\'
         OR pm.name LIKE @pattern ESCAPE '\\' OR pm.code LIKE @pattern ESCAPE '\\'
         OR CONVERT(NVARCHAR(20),a.id)=@q
         OR EXISTS(SELECT 1 FROM matched_people person WHERE person.disclosureId=d.id)
         OR EXISTS(SELECT 1 FROM dbo.users actor WHERE actor.id IN (a.assessorId,a.seniorSignedBy)
           AND (actor.displayName LIKE @pattern ESCAPE '\\' OR actor.email LIKE @pattern ESCAPE '\\' OR actor.arcSubject LIKE @pattern ESCAPE '\\'))
         OR EXISTS(SELECT 1 FROM dbo.assessment_comments ac WHERE ac.assessmentId=a.id
           AND (ac.comment LIKE @pattern ESCAPE '\\' OR ac.windowKey LIKE @pattern ESCAPE '\\'))
         OR EXISTS(SELECT 1 FROM dbo.patent_assessments pa WHERE pa.assessmentId=a.id AND pa.priorArtJson LIKE @pattern ESCAPE '\\')
         OR EXISTS(SELECT 1 FROM dbo.patent_strategies ps WHERE ps.assessmentId=a.id AND ps.strategyJson LIKE @pattern ESCAPE '\\'))
       UNION ALL
       SELECT 'person' AS kind,person.id,person.label,person.sublabel,d.title AS meta,d.id AS parentId,d.updatedAt AS updatedAt
       FROM matched_people person JOIN dbo.disclosures d ON d.id=person.disclosureId
       UNION ALL
       SELECT 'document' AS kind,doc.id,doc.fileName AS label,
         CASE WHEN access.id IS NOT NULL THEN d.title ELSE NULL END AS sublabel,
         doc.mimeType AS meta,CAST(NULL AS INT) AS parentId,doc.createdAt AS updatedAt
       FROM dbo.documents doc
       LEFT JOIN dbo.assessments assessment ON assessment.id=doc.assessmentId
       LEFT JOIN dbo.disclosures d ON d.id=COALESCE(doc.disclosureId,assessment.disclosureId,
         (SELECT pc.disclosureId FROM dbo.patent_cases pc WHERE pc.id=doc.patentCaseId))
       LEFT JOIN accessible_disclosures access ON access.id=d.id
       WHERE (doc.fileName LIKE @pattern ESCAPE '\\' OR doc.description LIKE @pattern ESCAPE '\\' OR doc.mimeType LIKE @pattern ESCAPE '\\'
         OR CONVERT(NVARCHAR(20),doc.id)=@q
         OR EXISTS(SELECT 1 FROM matched_people person WHERE person.disclosureId=d.id)
         OR EXISTS(SELECT 1 FROM dbo.users uploader WHERE uploader.id=doc.uploadedBy
           AND (uploader.displayName LIKE @pattern ESCAPE '\\' OR uploader.email LIKE @pattern ESCAPE '\\'
             OR uploader.arcSubject LIKE @pattern ESCAPE '\\')))
         AND (doc.uploadedBy=@userId OR @privileged=1 OR EXISTS(
         SELECT 1 FROM dbo.disclosures disclosure
         WHERE disclosure.id=COALESCE(doc.disclosureId,assessment.disclosureId,
           (SELECT pc.disclosureId FROM dbo.patent_cases pc WHERE pc.id=doc.patentCaseId))
           AND (disclosure.createdBy=@userId OR EXISTS(
             SELECT 1 FROM dbo.disclosure_inventors inventor
             WHERE inventor.disclosureId=disclosure.id AND inventor.userId=@userId
           ))
       ))
     ) results
     ORDER BY results.updatedAt DESC,results.kind,results.id DESC`, (request) => request.input("limit", pool_1.sql.Int, limit)
        .input("q", pool_1.sql.NVarChar(100), q)
        .input("pattern", pool_1.sql.NVarChar(202), pattern)
        .input("userId", pool_1.sql.Int, user.id)
        .input("canReadAllDisclosures", pool_1.sql.Bit, canReadAllDisclosures)
        .input("privileged", pool_1.sql.Bit, privileged)
        .input("canReadAssessments", pool_1.sql.Bit, canReadAssessments));
    return result.recordset;
}
router.get("/", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const { q, limit } = (0, validation_1.parseBody)(zod_1.z.object({
        q: searchQuery,
        limit: zod_1.z.coerce.number().int().min(1).max(50).default(10)
    }), req.query);
    res.json({ results: await findSearchResults(q, limit, req.user) });
}));
router.get("/graph", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const { q } = (0, validation_1.parseBody)(zod_1.z.object({ q: searchQuery }), req.query);
    const user = req.user;
    const hits = await findSearchResults(q, 101, user);
    const privileged = isPrivileged(user);
    const canReadAssessments = (0, recordAccess_1.canReadAllRecords)(user);
    const canReadAllDisclosures = !user.roles.includes("USER") || user.roles.length > 1;
    const related = await (0, query_1.query)(`
    WITH hit AS (
      SELECT kind,id,parentId FROM OPENJSON(@hits)
      WITH (kind NVARCHAR(30) '$.kind',id INT '$.id',parentId INT '$.parentId')
    ), roots AS (
      SELECT CASE WHEN kind='disclosure' THEN id ELSE parentId END AS id FROM hit
      UNION
      SELECT COALESCE(doc.disclosureId,a.disclosureId,pc.disclosureId)
      FROM hit JOIN dbo.documents doc ON hit.kind='document' AND doc.id=hit.id
      LEFT JOIN dbo.assessments a ON a.id=doc.assessmentId
      LEFT JOIN dbo.patent_cases pc ON pc.id=doc.patentCaseId
    ), accessible AS (
      SELECT d.id,d.title,d.createdBy FROM dbo.disclosures d JOIN roots r ON r.id=d.id
      WHERE @canReadAll=1 OR d.createdBy=@userId OR EXISTS(
        SELECT 1 FROM dbo.disclosure_inventors i WHERE i.disclosureId=d.id AND i.userId=@userId)
    )
    SELECT TOP (501) links.disclosureId,links.disclosureTitle,links.kind,links.id,links.label,links.relation,links.parentKind,links.parentId
    FROM (
      SELECT d.id AS disclosureId,d.title AS disclosureTitle,'person' AS kind,u.id,u.displayName AS label,
        'Created by' AS relation,'disclosure' AS parentKind,d.id AS parentId
      FROM accessible d JOIN dbo.users u ON u.id=d.createdBy
      UNION ALL
      SELECT d.id,d.title,'person',COALESCE(i.userId,-i.id),COALESCE(u.displayName,i.fullName),
        'Inventor','disclosure',d.id
      FROM accessible d JOIN dbo.disclosure_inventors i ON i.disclosureId=d.id
      LEFT JOIN dbo.users u ON u.id=i.userId
      WHERE COALESCE(u.displayName,i.fullName) IS NOT NULL
      UNION ALL
      SELECT d.id,d.title,'externalParty',ep.id,ep.fullName,'External party','disclosure',d.id
      FROM accessible d JOIN dbo.disclosure_external_parties ep ON ep.disclosureId=d.id
      UNION ALL
      SELECT d.id,d.title,'assessment',a.id,CONCAT('Assessment #',a.id,' - ',a.status),'Assessment','disclosure',d.id
      FROM accessible d JOIN dbo.assessments a ON a.disclosureId=d.id WHERE @canReadAssessments=1
      UNION ALL
      SELECT d.id,d.title,'person',u.id,u.displayName,'Assessor','assessment',a.id
      FROM accessible d JOIN dbo.assessments a ON a.disclosureId=d.id JOIN dbo.users u ON u.id=a.assessorId
      WHERE @canReadAssessments=1
      UNION ALL
      SELECT d.id,d.title,'person',u.id,u.displayName,'Senior sign-off','assessment',a.id
      FROM accessible d JOIN dbo.assessments a ON a.disclosureId=d.id JOIN dbo.users u ON u.id=a.seniorSignedBy
      WHERE @canReadAssessments=1
      UNION ALL
      SELECT d.id,d.title,'pbr',a.id,COALESCE(a.applicationNumber,CONCAT('PBR application #',a.id)),
        'PBR application','disclosure',d.id
      FROM accessible d JOIN dbo.pbrs p ON p.disclosureId=d.id JOIN dbo.pbr_applications a ON a.pbrId=p.id
      WHERE @privileged=1 OR d.createdBy=@userId
      UNION ALL
      SELECT d.id,d.title,'person',u.id,u.displayName,'PBR submitter','pbr',a.id
      FROM accessible d JOIN dbo.pbrs p ON p.disclosureId=d.id JOIN dbo.pbr_applications a ON a.pbrId=p.id
      JOIN dbo.users u ON u.id=a.submittedBy WHERE @privileged=1 OR d.createdBy=@userId
      UNION ALL
      SELECT d.id,d.title,'patent',pc.id,pc.title,'Patent case','disclosure',d.id
      FROM accessible d JOIN dbo.patent_cases pc ON pc.disclosureId=d.id WHERE @privileged=1
      UNION ALL
      SELECT d.id,d.title,'patent',pc.id,pc.title,'Child patent case','patent',pc.parentCaseId
      FROM accessible d JOIN dbo.patent_cases pc ON pc.disclosureId=d.id
      JOIN dbo.patent_cases parent ON parent.id=pc.parentCaseId AND parent.disclosureId=d.id
      WHERE @privileged=1
      UNION ALL
      SELECT d.id,d.title,'person',u.id,u.displayName,'Patent attorney','patent',pc.id
      FROM accessible d JOIN dbo.patent_cases pc ON pc.disclosureId=d.id
      JOIN dbo.users u ON u.id=pc.attorneyUserId WHERE @privileged=1
      UNION ALL
      SELECT d.id,d.title,'asset',ar.id,ar.assetName,'Asset',
        CASE WHEN ar.patentCaseId IS NOT NULL THEN 'patent' WHEN ar.pbrApplicationId IS NOT NULL THEN 'pbr' ELSE 'disclosure' END,
        COALESCE(ar.patentCaseId,ar.pbrApplicationId,d.id)
      FROM accessible d JOIN dbo.asset_register ar ON ar.disclosureId=d.id
      WHERE @privileged=1
      UNION ALL
      SELECT d.id,d.title,'document',doc.id,doc.fileName,'Document','disclosure',d.id
      FROM accessible d JOIN dbo.documents doc ON d.id=COALESCE(doc.disclosureId,
        (SELECT a.disclosureId FROM dbo.assessments a WHERE a.id=doc.assessmentId),
        (SELECT pc.disclosureId FROM dbo.patent_cases pc WHERE pc.id=doc.patentCaseId))
      UNION ALL
      SELECT d.id,d.title,'person',u.id,u.displayName,'Uploaded by','document',doc.id
      FROM accessible d JOIN dbo.documents doc ON d.id=COALESCE(doc.disclosureId,
        (SELECT a.disclosureId FROM dbo.assessments a WHERE a.id=doc.assessmentId),
        (SELECT pc.disclosureId FROM dbo.patent_cases pc WHERE pc.id=doc.patentCaseId))
      JOIN dbo.users u ON u.id=doc.uploadedBy
    ) links ORDER BY links.disclosureId,links.kind,links.id`, (request) => request
        .input("hits", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify(hits.slice(0, 100)))
        .input("userId", pool_1.sql.Int, user.id)
        .input("privileged", pool_1.sql.Bit, privileged)
        .input("canReadAll", pool_1.sql.Bit, canReadAllDisclosures)
        .input("canReadAssessments", pool_1.sql.Bit, canReadAssessments));
    const nodes = new Map();
    const edges = [];
    let truncated = hits.length > 100 || related.recordset.length > 500;
    const addNode = (kind, id, label, parentId, matched) => {
        const key = `${kind}:${id}`;
        const existing = nodes.get(key);
        if (existing) {
            existing.matched ||= matched;
            return true;
        }
        if (nodes.size >= 100) {
            truncated = true;
            return false;
        }
        nodes.set(key, { key, kind, id, label, parentId, matched });
        return true;
    };
    for (const hit of hits.slice(0, 100))
        addNode(hit.kind, hit.id, hit.label, hit.parentId, true);
    for (const row of related.recordset.slice(0, 500)) {
        if (!addNode("disclosure", row.disclosureId, row.disclosureTitle, null, false))
            continue;
        addNode(row.kind, row.id, row.label, row.disclosureId, false);
    }
    for (const row of related.recordset.slice(0, 500)) {
        const root = `disclosure:${row.disclosureId}`;
        const parent = `${row.parentKind}:${row.parentId}`;
        const target = `${row.kind}:${row.id}`;
        if (!nodes.has(root) || !nodes.has(target))
            continue;
        const source = nodes.has(parent) ? parent : root;
        if (!edges.some((edge) => edge.source === source && edge.target === target && edge.label === row.relation)) {
            edges.push({ source, target, label: row.relation });
        }
    }
    res.json({ nodes: [...nodes.values()], edges, truncated });
}));
exports.default = router;