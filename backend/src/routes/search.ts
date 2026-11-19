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
    q: z.string().trim().min(2).max(100),
    limit: z.coerce.number().int().min(1).max(50).default(10)
  }), req.query);
  const user = req.user!;
  const canReadAllDisclosures = !user.roles.includes("USER") || user.roles.length > 1;
  const privileged = isPrivileged(user);
  const result = await query(
    `SELECT TOP (@limit) results.kind,results.id,results.label,results.sublabel,results.meta,results.parentId
     FROM (
       SELECT 'disclosure' AS kind,d.id,d.title AS label,
         COALESCE(d.projectCode,d.projectName,d.status) AS sublabel,d.status AS meta,
         CAST(NULL AS INT) AS parentId,d.updatedAt AS updatedAt
       FROM dbo.disclosures d
       WHERE (d.title LIKE @pattern OR d.projectName LIKE @pattern OR d.projectCode LIKE @pattern
         OR d.abstract LIKE @pattern OR d.summaryNewIP LIKE @pattern)
         AND (@canReadAllDisclosures=1 OR d.createdBy=@userId OR EXISTS(
           SELECT 1 FROM dbo.disclosure_inventors i WHERE i.disclosureId=d.id AND i.userId=@userId
         ))
       UNION ALL
       SELECT 'patent' AS kind,c.id,c.title AS label,
         COALESCE(c.applicationNumber,c.phase) AS sublabel,c.status AS meta,c.disclosureId AS parentId,c.updatedAt AS updatedAt
       FROM dbo.patent_cases c
       JOIN dbo.disclosures d ON d.id=c.disclosureId
       WHERE @privileged=1 AND (c.title LIKE @pattern OR c.applicationNumber LIKE @pattern
         OR d.title LIKE @pattern OR c.phase LIKE @pattern OR c.status LIKE @pattern)
       UNION ALL
       SELECT 'pbr' AS kind,a.id,COALESCE(a.applicationNumber,d.title) AS label,
         d.title AS sublabel,a.status AS meta,d.id AS parentId,a.createdAt AS updatedAt
       FROM dbo.pbr_applications a
       JOIN dbo.pbrs p ON p.id=a.pbrId
       JOIN dbo.disclosures d ON d.id=p.disclosureId
       WHERE (@privileged=1 OR d.createdBy=@userId)
         AND (a.applicationNumber LIKE @pattern OR a.status LIKE @pattern OR d.title LIKE @pattern)
       UNION ALL
       SELECT 'person' AS kind,people.id,people.label,people.sublabel,people.meta,people.parentId,people.updatedAt
       FROM (
         SELECT COALESCE(i.userId,-i.id) AS id,COALESCE(u.displayName,i.fullName) AS label,
           COALESCE(u.email,i.campusCompany) AS sublabel,MAX(d.title) AS meta,MIN(d.id) AS parentId,
           MAX(d.updatedAt) AS updatedAt
         FROM dbo.disclosure_inventors i
         LEFT JOIN dbo.users u ON u.id=i.userId
         JOIN dbo.disclosures d ON d.id=i.disclosureId
         WHERE (COALESCE(u.displayName,i.fullName) LIKE @pattern OR u.email LIKE @pattern OR i.campusCompany LIKE @pattern)
           AND (@canReadAllDisclosures=1 OR d.createdBy=@userId OR EXISTS(
             SELECT 1 FROM dbo.disclosure_inventors accessInventor
             WHERE accessInventor.disclosureId=d.id AND accessInventor.userId=@userId
           ))
         GROUP BY COALESCE(i.userId,-i.id),COALESCE(u.displayName,i.fullName),COALESCE(u.email,i.campusCompany)
       ) people
       UNION ALL
       SELECT 'document' AS kind,doc.id,doc.fileName AS label,
         d.title AS sublabel,doc.mimeType AS meta,COALESCE(doc.patentCaseId,doc.disclosureId) AS parentId,doc.createdAt AS updatedAt
       FROM dbo.documents doc
       LEFT JOIN dbo.assessments assessment ON assessment.id=doc.assessmentId
       LEFT JOIN dbo.disclosures d ON d.id=COALESCE(doc.disclosureId,assessment.disclosureId,
         (SELECT pc.disclosureId FROM dbo.patent_cases pc WHERE pc.id=doc.patentCaseId))
       WHERE doc.fileName LIKE @pattern AND (doc.uploadedBy=@userId OR @privileged=1 OR EXISTS(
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
      .input("pattern", sql.NVarChar(202), `%${q}%`)
      .input("userId", sql.Int, user.id)
      .input("canReadAllDisclosures", sql.Bit, canReadAllDisclosures)
      .input("privileged", sql.Bit, privileged)
  );
  res.json({ results: result.recordset });
}));

export default router;
