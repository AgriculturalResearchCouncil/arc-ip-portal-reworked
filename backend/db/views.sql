CREATE OR ALTER VIEW dbo.vw_DisclosureSummary AS
SELECT d.id,d.title,d.status,d.createdAt,d.updatedAt,u.displayName AS creatorName,
       COALESCE(i.inventorCount,0) AS inventorCount,COALESCE(i.contributionTotal,0)+COALESCE(e.contributionTotal,0) AS contributionTotal,
       COALESCE(a.assessmentCount,0) AS assessmentCount
FROM dbo.disclosures d
JOIN dbo.users u ON u.id=d.createdBy
LEFT JOIN (SELECT disclosureId,COUNT(*) AS inventorCount,SUM(contribution) AS contributionTotal
           FROM dbo.disclosure_inventors GROUP BY disclosureId) i ON i.disclosureId=d.id
LEFT JOIN (SELECT disclosureId,SUM(contribution) AS contributionTotal
           FROM dbo.disclosure_external_parties GROUP BY disclosureId) e ON e.disclosureId=d.id
LEFT JOIN (SELECT disclosureId,COUNT(*) AS assessmentCount
           FROM dbo.assessments GROUP BY disclosureId) a ON a.disclosureId=d.id;
GO

CREATE OR ALTER VIEW dbo.vw_patent_case_tree AS
SELECT c.id,c.parentCaseId,c.disclosureId,c.pbrApplicationId,c.title,c.caseType,c.phase,c.status,
       c.applicationNumber,c.filingDate,c.priorityDate,c.jurisdictionId,j.code AS jurisdictionCode,
       j.name AS jurisdictionName,c.createdAt,c.updatedAt,COUNT(DISTINCT child.id) AS childCount,
       COUNT(DISTINCT oa.id) AS officeActionCount
FROM dbo.patent_cases c
LEFT JOIN dbo.patent_cases child ON child.parentCaseId=c.id
LEFT JOIN dbo.patent_office_actions oa ON oa.patentCaseId=c.id
LEFT JOIN dbo.Jurisdictions j ON j.id=c.jurisdictionId
GROUP BY c.id,c.parentCaseId,c.disclosureId,c.pbrApplicationId,c.title,c.caseType,c.phase,c.status,
         c.applicationNumber,c.filingDate,c.priorityDate,c.jurisdictionId,j.code,j.name,c.createdAt,c.updatedAt;
GO

CREATE OR ALTER VIEW dbo.vw_AssetRegister AS
SELECT ar.id,ar.assetType,ar.assetName,ar.assetNumber,ar.status,ar.filedAt,ar.grantedAt,ar.expiryDate,
       ar.disclosureId,d.title AS disclosureTitle,ar.pbrApplicationId,p.applicationNumber AS pbrApplicationNumber,
       ar.patentCaseId,pc.parentCaseId,pc.caseType AS patentCaseType,pc.phase AS patentPhase,
       pc.applicationNumber AS patentApplicationNumber,ar.jurisdictionId,j.code AS jurisdictionCode,
       j.name AS jurisdictionName,ar.protectionMechanismId,pm.code AS protectionMechanismCode,
       pm.name AS protectionMechanismName,ar.createdAt,ar.updatedAt
FROM dbo.asset_register ar
JOIN dbo.disclosures d ON d.id=ar.disclosureId
LEFT JOIN dbo.pbr_applications p ON p.id=ar.pbrApplicationId
LEFT JOIN dbo.patent_cases pc ON pc.id=ar.patentCaseId
LEFT JOIN dbo.Jurisdictions j ON j.id=ar.jurisdictionId
LEFT JOIN dbo.ProtectionMechanisms pm ON pm.id=ar.protectionMechanismId;
GO
