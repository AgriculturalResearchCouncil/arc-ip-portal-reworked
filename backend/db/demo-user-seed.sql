SET XACT_ABORT ON;
BEGIN TRANSACTION;

DECLARE @lockResult INT;
EXEC @lockResult = sys.sp_getapplock @Resource='arc-ip-demo-user-seed',
  @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000;
IF @lockResult < 0 THROW 51000, 'Could not acquire demo seed lock.', 1;

DECLARE @userId INT = (SELECT id FROM dbo.users WHERE LOWER(email)=LOWER(@email) AND isActive=1);
DECLARE @demoActorId INT = (SELECT id FROM dbo.users WHERE arcSubject='DEMO-ARC-IP-WORKFLOW');
IF @userId IS NULL THROW 51001, 'The requested active user was not found.', 1;
IF @demoActorId IS NULL THROW 51002, 'Run the standard demo seed first to create the synthetic demo actor.', 1;

DECLARE @disclosureId INT = (
  SELECT id FROM dbo.disclosures
  WHERE createdBy=@userId AND projectCode='DEMO-USER-WORKFLOW' AND title='DEMO ONLY - Sample crop innovation'
);
IF @disclosureId IS NULL
BEGIN
  INSERT dbo.disclosures(title,abstract,description,projectName,projectCode,broadDescription,summaryNewIP,status,createdBy)
  VALUES('DEMO ONLY - Sample crop innovation',
    'DEMO ONLY - Synthetic drought-tolerant crop and monitoring method.',
    'DEMO ONLY - Sample workflow data; not a real disclosure.',
    'DEMO ONLY - Sample crop project','DEMO-USER-WORKFLOW',
    'DEMO ONLY - Fictional project for testing the portal.',
    'DEMO ONLY - Fictional crop innovation.','DRAFT',@userId);
  SET @disclosureId=SCOPE_IDENTITY();

  INSERT dbo.disclosure_inventors(disclosureId,userId,fullName,campusCompany,contribution)
  VALUES(@disclosureId,@demoActorId,'DEMO ONLY - Sample Inventor','DEMO ONLY - ARC Campus',100);
  INSERT dbo.disclosure_external_parties(disclosureId,fullName,company,capacity)
  VALUES(@disclosureId,'DEMO ONLY - Sample Collaborator','DEMO ONLY - Example Company','DEMO ONLY - Collaborator');

  INSERT dbo.assessments(disclosureId,assessorId,protectionMechanismId,status,decisionComments)
  VALUES(@disclosureId,@demoActorId,(SELECT id FROM dbo.ProtectionMechanisms WHERE code='PATENT'),
    'IN_PROGRESS','DEMO ONLY - Example assessment in progress.');
  DECLARE @assessmentId INT = SCOPE_IDENTITY();
  INSERT dbo.assessment_comments(assessmentId,windowKey,comment,commentedBy)
  VALUES(@assessmentId,'ASSESSMENT_SUMMARY','DEMO ONLY - Example assessment comment.',@demoActorId);

  INSERT dbo.pbrs(disclosureId,assessmentId,createdBy,status)
  VALUES(@disclosureId,@assessmentId,@demoActorId,'DRAFT');
  DECLARE @pbrId INT = SCOPE_IDENTITY();
  INSERT dbo.pbr_applications(pbrId,applicationNumber,status,formDataJson)
  VALUES(@pbrId,CONCAT('DEMO-USER-PBR-',@userId),'DRAFT',N'{"demo":true,"note":"DEMO ONLY"}');

  INSERT dbo.patent_cases(disclosureId,title,caseType,phase,status,applicationNumber,createdBy)
  VALUES(@disclosureId,'DEMO ONLY - Sample provisional patent','PROVISIONAL','PROVISIONAL',
    'DRAFT',CONCAT('DEMO-USER-PAT-',@userId),@demoActorId);
  DECLARE @patentId INT = SCOPE_IDENTITY();

  INSERT dbo.asset_register(disclosureId,patentCaseId,protectionMechanismId,assetType,assetName,assetNumber,status)
  VALUES(@disclosureId,@patentId,(SELECT id FROM dbo.ProtectionMechanisms WHERE code='PATENT'),
    'PATENT','DEMO ONLY - Sample patent asset',CONCAT('DEMO-USER-PAT-',@userId),'ACTIVE');

  DECLARE @sampleDocument VARBINARY(MAX) = CONVERT(VARBINARY(MAX), 'DEMO ONLY - Synthetic sample document. No real intellectual property.');
  INSERT dbo.documents(disclosureId,uploadedBy,fileName,mimeType,fileSize,fileData)
  VALUES(@disclosureId,@demoActorId,'DEMO-ONLY-sample.txt','text/plain',DATALENGTH(@sampleDocument),@sampleDocument);

  INSERT dbo.notifications(recipientId,title,message,resourceType,resourceId,isRead)
  VALUES(@userId,'DEMO ONLY - Sample disclosure',
    'Synthetic sample data is available in your portal.','disclosure',@disclosureId,0);
END;

SELECT @disclosureId AS disclosureId;
COMMIT TRANSACTION;
