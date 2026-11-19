SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS(SELECT 1 FROM dbo.users WHERE arcSubject='DEMO-ARC-IP-WORKFLOW')
BEGIN
  DECLARE @demoUserId INT;
  DECLARE @demoCampusId INT;
  DECLARE @demoCountryId INT;
  DECLARE @demoJurisdictionId INT;
  DECLARE @demoDisclosureId INT;
  DECLARE @demoAssessmentId INT;
  DECLARE @demoPbrId INT;
  DECLARE @demoPbrApplicationId INT;
  DECLARE @demoPatentStrategyId INT;
  DECLARE @demoProvisionalId INT;
  DECLARE @demoPctId INT;
  DECLARE @demoNationalId INT;
  DECLARE @demoDocumentId INT;
  DECLARE @demoOfficeActionId INT;
  DECLARE @demoPdf VARBINARY(MAX) =
    0x255044462D312E310A312030206F626A203C3C2F547970652F436174616C6F672F50616765732032203020523E3E0A2520454F46;

  INSERT dbo.users(arcSubject,email,displayName,firstName,lastName,department,title)
  VALUES('DEMO-ARC-IP-WORKFLOW','arc-ip-demo@example.invalid','DEMO ONLY - ARC IP Workflow',
    'Demo','Researcher','DEMO DATA','Non-authenticating sample user');
  SET @demoUserId=SCOPE_IDENTITY();

  INSERT dbo.UserRoles(userId,roleId,assignedBy)
    SELECT @demoUserId,id,@demoUserId FROM dbo.Roles
    WHERE name IN ('USER','MANAGER_IP','SENIOR_MANAGER','PATENT_ATTORNEY','ADMIN');

  INSERT dbo.Campuses(code,name,province) VALUES('DEMO-ARC-IP','DEMO ONLY - ARC Campus','DEMO DATA');
  SET @demoCampusId=SCOPE_IDENTITY();
  INSERT dbo.countries(code,isoCode,name,region) VALUES('ZZ','ZZ','DEMO ONLY - Sample Country','DEMO DATA');
  SET @demoCountryId=SCOPE_IDENTITY();
  INSERT dbo.Jurisdictions(code,name,countryId) VALUES('DZZ','DEMO ONLY - Sample Jurisdiction',@demoCountryId);
  SET @demoJurisdictionId=SCOPE_IDENTITY();

  INSERT dbo.disclosures(
    title,abstract,description,disclosureDate,campusId,seniorResearchManagerId,
    projectName,projectCode,broadDescription,summaryNewIP,campusName,seniorResearchManagerName,
    declarationDate,declarationPlace,declarationConfirmed,technicalDetailsJson,status,createdBy,submittedAt
  ) VALUES(
    'DEMO ONLY - Drought-tolerant test crop',
    'DEMO ONLY - Sample new plant variety and irrigation monitoring method.',
    'DEMO ONLY - Synthetic disclosure record; contains no real research.',
    '2026-01-15',@demoCampusId,@demoUserId,
    'DEMO ONLY - Resilient Crop Trial','DEMO-2026-01',
    'DEMO ONLY - Sample broad project description.','DEMO ONLY - Sample new IP summary.',
    'DEMO ONLY - ARC Campus','DEMO ONLY - Senior Research Manager',
    '2026-01-15','DEMO DATA',1,
    N'{"priorArtDescription":"DEMO ONLY","purposeOfInvention":"DEMO ONLY","inventionDescription":"DEMO ONLY","examples":"DEMO ONLY","drawingsDiagrams":"DEMO ONLY","marketSize":"DEMO ONLY","potentialUsers":"DEMO ONLY","furtherWork":"DEMO ONLY","priorDisclosure":"None - demo","plannedDisclosure":"None - demo","publicUseOrSale":"None - demo","relatedDevelopments":"None - demo","otherResearchSupport":"DEMO ONLY","relevantAgreements":"DEMO ONLY"}',
    'APPROVED',@demoUserId,'2026-01-16 10:00:00'
  );
  SET @demoDisclosureId=SCOPE_IDENTITY();
  INSERT dbo.disclosure_inventors(
    disclosureId,userId,fullName,campusCompany,nationality,signatureData,signatureContentType,contribution,signedAt
  ) VALUES(
    @demoDisclosureId,@demoUserId,'DEMO ONLY - Sample Inventor','DEMO ONLY - ARC Campus',
    'DEMO DATA',0x44454D4F,'image/png',100,'2026-01-15 10:00:00'
  );
  INSERT dbo.disclosure_external_parties(disclosureId,fullName,company,capacity)
  VALUES(@demoDisclosureId,'DEMO ONLY - Sample Collaborator','DEMO ONLY - Example Company','DEMO ONLY - Technical collaborator');

  INSERT dbo.assessments(
    disclosureId,assessorId,protectionMechanismId,status,seniorSignedBy,seniorSignedAt,decision,decisionComments,submittedAt
  ) VALUES(
    @demoDisclosureId,@demoUserId,(SELECT id FROM dbo.ProtectionMechanisms WHERE code='PATENT'),
    'SIGNED_OFF',@demoUserId,'2026-01-20 10:00:00','Suitable',
    'DEMO ONLY - Suitable for further assessment.','2026-01-19 10:00:00'
  );
  SET @demoAssessmentId=SCOPE_IDENTITY();
  INSERT dbo.assessment_comments(assessmentId,windowKey,comment,commentedBy)
  VALUES(@demoAssessmentId,'ASSESSMENT_SUMMARY','DEMO ONLY - Sample assessment comment.',@demoUserId);

  INSERT dbo.pbrs(disclosureId,assessmentId,createdBy,status,closedBy,closedAt)
  VALUES(@demoDisclosureId,@demoAssessmentId,@demoUserId,'APPLICATION_CREATED',@demoUserId,'2026-01-25 10:00:00');
  SET @demoPbrId=SCOPE_IDENTITY();
  INSERT dbo.pbr_assessments(
    pbrId,assessmentId,assessorId,selectionMask,varietyOverview,innovationNovelty,commercialPotential,
    strategicAlignment,ownershipConfirmation,collaboratorRights,fundingAgreements,conclusion,
    isClarity,isUniformity,isStability,isNovelty
  ) VALUES(
    @demoPbrId,@demoAssessmentId,@demoUserId,15,'DEMO ONLY - Sample variety overview.',
    'DEMO ONLY - Sample novelty narrative.','DEMO ONLY - Sample commercial potential.',
    'DEMO ONLY - Sample strategic alignment.','DEMO ONLY - Sample ownership confirmation.',
    'DEMO ONLY - Sample collaborator review.','DEMO ONLY - Sample funding agreement review.',
    'Suitable',1,1,1,1
  );
  INSERT dbo.pbr_strategies(pbrId,strategy,strategyJson,rationale,createdBy)
  VALUES(@demoPbrId,'DEMO',N'{"note":"DEMO ONLY","countries":["ZZ"]}',
    'DEMO ONLY - Sample protection strategy.',@demoUserId);
  INSERT dbo.pbr_country_selections(pbrId,countryId) VALUES(@demoPbrId,@demoCountryId);
  INSERT dbo.pbr_applications(
    pbrId,jurisdictionId,applicationNumber,filedAt,status,formDataJson,submittedBy,submittedAt
  ) VALUES(
    @demoPbrId,@demoJurisdictionId,'DEMO-PBR-0001','2026-01-26 10:00:00','SUBMITTED',
    N'{"demo":true,"note":"DEMO ONLY"}',@demoUserId,'2026-01-26 10:00:00'
  );
  SET @demoPbrApplicationId=SCOPE_IDENTITY();

  INSERT dbo.patent_assessments(assessmentId,priorArtJson)
  VALUES(@demoAssessmentId,N'{"summary":"DEMO ONLY - Synthetic prior-art summary.","recommendation":"PROCEED","demo":true}');
  INSERT dbo.patent_strategies(assessmentId,strategyJson,createdBy)
  VALUES(@demoAssessmentId,N'{"summary":"DEMO ONLY - Synthetic filing strategy.","countries":["ZZ"],"demo":true}',@demoUserId);
  SET @demoPatentStrategyId=SCOPE_IDENTITY();
  INSERT dbo.patent_cases(
    disclosureId,strategyId,attorneyUserId,reviewDecision,reviewComments,reviewedBy,reviewedAt,
    title,caseType,phase,status,applicationNumber,filingDate,priorityDate,jurisdictionId,createdBy
  ) VALUES(
    @demoDisclosureId,@demoPatentStrategyId,@demoUserId,'Approve','DEMO ONLY - Internal review approved.',
    @demoUserId,'2026-02-01 10:00:00','DEMO ONLY - Resilient Crop Provisional',
    'PROVISIONAL','PROVISIONAL','FILED','DEMO-PROV-0001','2026-02-02','2026-02-02',@demoJurisdictionId,@demoUserId
  );
  SET @demoProvisionalId=SCOPE_IDENTITY();
  INSERT dbo.patent_cases(
    parentCaseId,disclosureId,attorneyUserId,reviewDecision,reviewComments,reviewedBy,reviewedAt,
    title,caseType,phase,status,applicationNumber,filingDate,priorityDate,jurisdictionId,createdBy
  ) VALUES(
    @demoProvisionalId,@demoDisclosureId,@demoUserId,'Approve','DEMO ONLY - PCT review approved.',
    @demoUserId,'2026-03-01 10:00:00','DEMO ONLY - Resilient Crop PCT',
    'PCT','PCT','FILED','DEMO-PCT-0001','2026-03-02','2026-02-02',@demoJurisdictionId,@demoUserId
  );
  SET @demoPctId=SCOPE_IDENTITY();
  INSERT dbo.patent_cases(
    parentCaseId,disclosureId,attorneyUserId,reviewDecision,reviewComments,reviewedBy,reviewedAt,
    title,caseType,phase,status,applicationNumber,filingDate,priorityDate,jurisdictionId,createdBy
  ) VALUES(
    @demoPctId,@demoDisclosureId,@demoUserId,'Approve','DEMO ONLY - National phase review approved.',
    @demoUserId,'2026-04-01 10:00:00','DEMO ONLY - Resilient Crop National',
    'NATIONAL','NATIONAL','GRANTED','DEMO-NAT-0001','2026-04-02','2026-02-02',@demoJurisdictionId,@demoUserId
  );
  SET @demoNationalId=SCOPE_IDENTITY();
  INSERT dbo.patent_case_countries(patentCaseId,countryId) VALUES(@demoNationalId,@demoCountryId);
  INSERT dbo.documents(patentCaseId,uploadedBy,fileName,mimeType,fileSize,fileData)
  VALUES(@demoProvisionalId,@demoUserId,'DEMO-ONLY-patent-specification.pdf','application/pdf',
    DATALENGTH(@demoPdf),@demoPdf);
  SET @demoDocumentId=SCOPE_IDENTITY();
  INSERT dbo.patent_office_actions(patentCaseId,dueDate,description,response,respondedAt,status,documentId)
  VALUES(@demoProvisionalId,'2026-05-01 10:00:00','DEMO ONLY - Synthetic examiner objection.',
    'DEMO ONLY - Synthetic response summary.','2026-04-20 10:00:00','CLOSED',@demoDocumentId);
  SET @demoOfficeActionId=SCOPE_IDENTITY();
  INSERT dbo.patent_specification_versions(
    patentCaseId,versionNumber,documentId,status,preparedBy,receivedAt,internalReviewBy,
    internalReviewedAt,researcherReviewRequestedAt,researcherDecision,researcherComments,approvedBy,approvedAt
  ) VALUES(
    @demoProvisionalId,1,@demoDocumentId,'APPROVED',@demoUserId,'2026-01-28 10:00:00',@demoUserId,
    '2026-01-29 10:00:00','2026-01-30 10:00:00','APPROVED',
    'DEMO ONLY - Researcher approved the synthetic specification.',@demoUserId,'2026-01-31 10:00:00'
  );
  INSERT dbo.patent_office_action_decisions(
    officeActionId,decision,comments,responseInstructions,decidedBy
  ) VALUES(
    @demoOfficeActionId,'PROCEED','DEMO ONLY - Proceed with a response.',
    'DEMO ONLY - Send synthetic response instructions.',@demoUserId
  );
  INSERT dbo.patent_grants(patentCaseId,grantNumber,grantedAt)
  VALUES(@demoNationalId,'DEMO-GRANT-0001','2026-06-01 10:00:00');
  INSERT dbo.patent_renewals(patentCaseId,renewalYear,paidAt,fee,status,instructedAt)
  VALUES(@demoNationalId,1,'2026-06-15 10:00:00',0,'PAID','2026-06-10 10:00:00');
  INSERT dbo.asset_register(
    disclosureId,patentCaseId,jurisdictionId,protectionMechanismId,assetType,
    assetName,assetNumber,status,filedAt,grantedAt,expiryDate
  ) VALUES(
    @demoDisclosureId,@demoNationalId,@demoJurisdictionId,
    (SELECT id FROM dbo.ProtectionMechanisms WHERE code='PATENT'),
    'PATENT','DEMO ONLY - Resilient Crop National Patent','DEMO-NAT-0001','ACTIVE',
    '2026-04-02','2026-06-01','2046-02-02'
  );
  INSERT dbo.notifications(recipientId,title,message,resourceType,resourceId,isRead)
  VALUES(@demoUserId,'DEMO ONLY - Patent granted','Synthetic demo notification.','patent_case',@demoNationalId,0);
  INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson)
  VALUES(@demoUserId,'demo.seed','demo',@demoDisclosureId,N'{"demo":true}');
END;

COMMIT TRANSACTION;
