import { Router } from "express";
import { asyncHandler } from "../asyncHandler";
import { query } from "../db/query";
import { sql } from "../db/pool";
import type { AuthenticatedUser } from "../types";
import { parseBody } from "../validation";
import { z } from "zod";

const router = Router();
const managerRoles = ["ADMIN", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY"];

function isPrivileged(user: AuthenticatedUser): boolean {
  return user.roles.some((role) => managerRoles.includes(role));
}

router.get("/", asyncHandler(async (req, res) => {
  const { q, limit } = parseBody(z.object({
    q: z.string().trim().min(1).max(100).refine(
      (value) => value.length >= 2 || /^\d$/.test(value),
      "Enter at least two characters, or a numeric record ID"
    ),
    limit: z.coerce.number().int().min(1).max(50).default(10)
  }), req.query);
  const user = req.user!;
  const canReadAllDisclosures = !user.roles.includes("USER") || user.roles.length > 1;
  const privileged = isPrivileged(user);
  const canReadAssessments = user.roles.some((role) => ["ADMIN", "MANAGER_IP", "SENIOR_MANAGER"].includes(role));
  const pattern = `%${q.replace(/[\\%_\[]/g, "\\$&")}%`;
  const result = await query(
    `WITH accessible_disclosures AS (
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
       WHERE (doc.fileName LIKE @pattern ESCAPE '\\' OR doc.mimeType LIKE @pattern ESCAPE '\\'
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
     ORDER BY results.updatedAt DESC,results.kind,results.id DESC`,
    (request) => request.input("limit", sql.Int, limit)
      .input("q", sql.NVarChar(100), q)
      .input("pattern", sql.NVarChar(202), pattern)
      .input("userId", sql.Int, user.id)
      .input("canReadAllDisclosures", sql.Bit, canReadAllDisclosures)
      .input("privileged", sql.Bit, privileged)
      .input("canReadAssessments", sql.Bit, canReadAssessments)
  );
  res.json({ results: result.recordset });
}));

export default router;
