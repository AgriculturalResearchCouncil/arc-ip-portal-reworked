SET XACT_ABORT ON;
BEGIN TRANSACTION;

DECLARE @demoUserId INT = (SELECT id FROM dbo.users WHERE arcSubject='DEMO-ARC-IP-WORKFLOW');
DECLARE @demoDisclosureId INT = (SELECT id FROM dbo.disclosures WHERE createdBy=@demoUserId AND title='DEMO ONLY - Drought-tolerant test crop');

IF @demoUserId IS NOT NULL
BEGIN
  DELETE FROM dbo.audit_events WHERE userId=@demoUserId AND action='demo.seed';
  DELETE FROM dbo.notifications WHERE recipientId=@demoUserId AND title='DEMO ONLY - Patent granted';

  DELETE actionDecision
    FROM dbo.patent_office_action_decisions actionDecision
    JOIN dbo.patent_office_actions officeAction ON officeAction.id=actionDecision.officeActionId
    JOIN dbo.patent_cases patentCase ON patentCase.id=officeAction.patentCaseId
    WHERE patentCase.disclosureId=@demoDisclosureId;
  DELETE specificationVersion
    FROM dbo.patent_specification_versions specificationVersion
    JOIN dbo.patent_cases patentCase ON patentCase.id=specificationVersion.patentCaseId
    WHERE patentCase.disclosureId=@demoDisclosureId;
  DELETE FROM dbo.patent_grants WHERE patentCaseId IN (SELECT id FROM dbo.patent_cases WHERE disclosureId=@demoDisclosureId);
  DELETE FROM dbo.patent_renewals WHERE patentCaseId IN (SELECT id FROM dbo.patent_cases WHERE disclosureId=@demoDisclosureId);
  DELETE FROM dbo.patent_office_actions WHERE patentCaseId IN (SELECT id FROM dbo.patent_cases WHERE disclosureId=@demoDisclosureId);
  DELETE FROM dbo.patent_case_countries WHERE patentCaseId IN (SELECT id FROM dbo.patent_cases WHERE disclosureId=@demoDisclosureId);
  DELETE FROM dbo.asset_register WHERE disclosureId=@demoDisclosureId;
  DELETE FROM dbo.documents WHERE patentCaseId IN (SELECT id FROM dbo.patent_cases WHERE disclosureId=@demoDisclosureId);
  DELETE FROM dbo.patent_cases WHERE disclosureId=@demoDisclosureId AND caseType='NATIONAL';
  DELETE FROM dbo.patent_cases WHERE disclosureId=@demoDisclosureId AND caseType='PCT';
  DELETE FROM dbo.patent_cases WHERE disclosureId=@demoDisclosureId AND caseType='PROVISIONAL';

  DELETE FROM dbo.patent_strategies WHERE createdBy=@demoUserId AND strategyJson LIKE N'%"demo":true%';
  DELETE FROM dbo.patent_assessments WHERE priorArtJson LIKE N'%"demo":true%';
  DELETE FROM dbo.pbr_country_selections WHERE pbrId IN (SELECT id FROM dbo.pbrs WHERE disclosureId=@demoDisclosureId);
  DELETE FROM dbo.pbr_strategies WHERE pbrId IN (SELECT id FROM dbo.pbrs WHERE disclosureId=@demoDisclosureId);
  DELETE FROM dbo.pbr_assessments WHERE pbrId IN (SELECT id FROM dbo.pbrs WHERE disclosureId=@demoDisclosureId);
  DELETE FROM dbo.pbr_applications WHERE pbrId IN (SELECT id FROM dbo.pbrs WHERE disclosureId=@demoDisclosureId);
  DELETE FROM dbo.pbrs WHERE disclosureId=@demoDisclosureId;
  DELETE FROM dbo.assessment_comments WHERE assessmentId IN (SELECT id FROM dbo.assessments WHERE disclosureId=@demoDisclosureId);
  DELETE FROM dbo.assessments WHERE disclosureId=@demoDisclosureId;
  DELETE FROM dbo.disclosure_external_parties WHERE disclosureId=@demoDisclosureId;
  DELETE FROM dbo.disclosure_inventors WHERE disclosureId=@demoDisclosureId;
  DELETE FROM dbo.disclosures WHERE id=@demoDisclosureId;

  DELETE FROM dbo.UserRoles WHERE userId=@demoUserId;
  DELETE FROM dbo.users WHERE id=@demoUserId;
  DELETE FROM dbo.Jurisdictions WHERE code='DZZ' AND name='DEMO ONLY - Sample Jurisdiction';
  DELETE FROM dbo.countries WHERE code='ZZ' AND name='DEMO ONLY - Sample Country';
  DELETE FROM dbo.Campuses WHERE code='DEMO-ARC-IP' AND name='DEMO ONLY - ARC Campus';
END;

COMMIT TRANSACTION;
