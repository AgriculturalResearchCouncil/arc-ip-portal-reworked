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

IF OBJECT_ID('dbo.legacy_ip_assets','U') IS NOT NULL
EXEC(N'
CREATE OR ALTER VIEW dbo.vw_UnifiedAssetRegister AS
SELECT
  ''legacy:'' + LOWER(CONVERT(VARCHAR(36), r.ip_record_id)) AS recordId,
  ''LEGACY'' AS source,
  LOWER(CONVERT(VARCHAR(36), r.ip_record_id)) AS sourceRecordId,
  r.record_type AS recordType,
  r.title,
  r.status,
  e.instituteName AS instituteName,
  e.disclosureTitle,
  e.protectionMechanismName,
  e.jurisdictionName,
  e.assetNumber,
  e.filedAt,
  e.grantedAt,
  e.expiryDate,
  r.confidentiality_level AS confidentialityLevel,
  r.migration_source AS migrationSource,
  e.assessmentStatus,
  e.assignmentStatus,
  e.commercialisationStatus,
  r.created_at AS createdAt,
  r.updated_at AS updatedAt
FROM dbo.legacy_ip_assets r
LEFT JOIN dbo.legacy_asset_enrichment e ON e.ipRecordId=r.ip_record_id
UNION ALL
SELECT
  ''native:'' + CONVERT(VARCHAR(20), ar.id) AS recordId,
  ''NATIVE'' AS source,
  CONVERT(VARCHAR(20), ar.id) AS sourceRecordId,
  ar.assetType AS recordType,
  ar.assetName AS title,
  ar.status,
  d.campusName AS instituteName,
  d.title AS disclosureTitle,
  pm.name AS protectionMechanismName,
  j.name AS jurisdictionName,
  ar.assetNumber,
  ar.filedAt,
  ar.grantedAt,
  ar.expiryDate,
  NULL AS confidentialityLevel,
  ''Portal workflow'' AS migrationSource,
  COALESCE(a.status,''NOT_RECORDED'') AS assessmentStatus,
  NULL AS assignmentStatus,
  NULL AS commercialisationStatus,
  ar.createdAt,
  ar.updatedAt
FROM dbo.asset_register ar
JOIN dbo.disclosures d ON d.id=ar.disclosureId
LEFT JOIN dbo.ProtectionMechanisms pm ON pm.id=ar.protectionMechanismId
LEFT JOIN dbo.Jurisdictions j ON j.id=ar.jurisdictionId
OUTER APPLY (SELECT TOP 1 status FROM dbo.assessments WHERE disclosureId=d.id ORDER BY createdAt DESC) a;
');
GO
