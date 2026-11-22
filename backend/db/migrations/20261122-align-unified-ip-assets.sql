SET XACT_ABORT ON;

IF DB_NAME() NOT IN ('arc_ip_portal_reworked', 'arc_ip_correction_test_0649f6d2ed93')
  THROW 50000, 'Unexpected destination database.', 1;

BEGIN TRY
  BEGIN TRANSACTION;

  IF OBJECT_ID('dbo.legacy_asset_enrichment', 'U') IS NOT NULL
    THROW 50000, 'Legacy asset enrichment already exists; do not repeat this migration.', 1;

  CREATE TABLE dbo.legacy_asset_enrichment (
    ipRecordId UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_legacy_asset_enrichment PRIMARY KEY,
    disclosureId INT NULL,
    assessmentId INT NULL,
    instituteName NVARCHAR(250) NULL,
    disclosureTitle NVARCHAR(250) NULL,
    protectionMechanismName NVARCHAR(150) NULL,
    jurisdictionName NVARCHAR(150) NULL,
    assetNumber NVARCHAR(100) NULL,
    filedAt DATE NULL,
    grantedAt DATE NULL,
    expiryDate DATE NULL,
    confidentialityLevel NVARCHAR(100) NULL,
    migrationSource NVARCHAR(100) NULL,
    assessmentStatus NVARCHAR(30) NULL,
    assignmentStatus NVARCHAR(30) NULL,
    commercialisationStatus NVARCHAR(30) NULL,
    createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_legacy_asset_enrichment_created DEFAULT SYSUTCDATETIME(),
    updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_legacy_asset_enrichment_updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_legacy_asset_enrichment_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id),
    CONSTRAINT FK_legacy_asset_enrichment_assessment FOREIGN KEY(assessmentId) REFERENCES dbo.assessments(id)
  );

  INSERT dbo.legacy_asset_enrichment(
    ipRecordId,instituteName,disclosureTitle,protectionMechanismName,jurisdictionName,
    assetNumber,filedAt,grantedAt,expiryDate,confidentialityLevel,migrationSource,
    assessmentStatus,assignmentStatus,commercialisationStatus
  )
  SELECT
    r.ip_record_id,
    COALESCE(i.institute_name, CASE
      WHEN r.description LIKE '%Applicant: ARC%' THEN 'ARC Central Office'
      ELSE NULL END),
    r.title,
    CASE r.record_type
      WHEN 'PBR' THEN 'Plant Breeders Rights'
      WHEN 'PATENT' THEN 'Patent'
      WHEN 'TRADEMARK' THEN 'Trademark'
      WHEN 'DESIGN' THEN 'Registered Design'
      WHEN 'COPYRIGHT' THEN 'Copyright'
      WHEN 'TRADE_SECRET' THEN 'Trade Secret'
      WHEN 'LICENCE' THEN 'Licence'
      ELSE r.record_type
    END,
    COALESCE(pt.jurisdiction,l.territory,c.target_market),
    COALESCE(p.application_number,pt.patent_number,t.trademark_number,l.licence_number,r.reference_number),
    COALESCE(p.filing_date,pt.filing_date,l.start_date,c.launch_date),
    COALESCE(p.grant_date,pt.grant_date,t.registration_date),
    COALESCE(p.expiry_date,pt.expiry_date,t.expiry_date,l.end_date),
    r.confidentiality_level,
    r.migration_source,
    NULL,
    NULL,
    c.status
  FROM [arc_ip_legacy_import_20261121_0259].dbo.ip_records r
  LEFT JOIN [arc_ip_legacy_import_20261121_0259].dbo.institutes i ON i.institute_id=r.institute_id
  OUTER APPLY (SELECT TOP 1 * FROM [arc_ip_legacy_import_20261121_0259].dbo.pbr_records p WHERE p.ip_record_id=r.ip_record_id ORDER BY p.grant_date DESC,p.filing_date DESC) p
  OUTER APPLY (SELECT TOP 1 * FROM [arc_ip_legacy_import_20261121_0259].dbo.patent_records pt WHERE pt.ip_record_id=r.ip_record_id ORDER BY pt.grant_date DESC,pt.filing_date DESC) pt
  OUTER APPLY (SELECT TOP 1 * FROM [arc_ip_legacy_import_20261121_0259].dbo.trademark_records t WHERE t.ip_record_id=r.ip_record_id ORDER BY t.registration_date DESC) t
  OUTER APPLY (SELECT TOP 1 * FROM [arc_ip_legacy_import_20261121_0259].dbo.licence_records l WHERE l.ip_record_id=r.ip_record_id ORDER BY l.end_date DESC,l.start_date DESC) l
  OUTER APPLY (SELECT TOP 1 * FROM [arc_ip_legacy_import_20261121_0259].dbo.commercialisation_records c WHERE c.ip_record_id=r.ip_record_id ORDER BY c.launch_date DESC) c

  DECLARE @fallbackUserId INT;
  SELECT TOP 1 @fallbackUserId=u.id
  FROM dbo.users u
  JOIN dbo.UserRoles ur ON ur.userId=u.id
  JOIN dbo.Roles role ON role.id=ur.roleId
  WHERE u.isActive=1 AND role.name IN ('ADMIN','MANAGER_IP','SENIOR_MANAGER')
  ORDER BY CASE role.name WHEN 'ADMIN' THEN 1 WHEN 'MANAGER_IP' THEN 2 ELSE 3 END,u.id;
  IF @fallbackUserId IS NULL
    SELECT TOP 1 @fallbackUserId=id FROM dbo.users WHERE isActive=1 ORDER BY id;
  IF @fallbackUserId IS NULL
    THROW 50000, 'No active portal user is available for legacy disclosure import.', 1;

  DECLARE disclosure_cursor CURSOR LOCAL FAST_FORWARD FOR
  SELECT sd.disclosure_id,sd.ip_record_id,r.title,sd.novelty_description,
         sd.commercialisation_potential,sd.recommendation,sd.review_status,sd.disclosure_date,
         COALESCE(sd.campus,inst.institute_name),sd.senior_research_manager,
         sd.research_project_name,sd.research_project_code,sd.broad_project_description,
         sd.ip_summary,sd.prior_art_description,sd.purpose_of_invention,
         sd.detailed_description,sd.examples,sd.market_size_zar,sd.target_companies,
         sd.remaining_work,sd.prior_disclosure_details,sd.planned_publication_details,
         sd.public_use_details,sd.related_developments,sd.other_supporters,
         sd.background_agreements,sd.drawings_description,sd.signed_at,sd.signature_place,
         sd.created_at,sd.updated_at
  FROM [arc_ip_legacy_import_20261121_0259].dbo.disclosures sd
  JOIN [arc_ip_legacy_import_20261121_0259].dbo.ip_records r ON r.ip_record_id=sd.ip_record_id
  LEFT JOIN [arc_ip_legacy_import_20261121_0259].dbo.institutes inst ON inst.institute_id=r.institute_id;

  DECLARE @disclosureLegacyId UNIQUEIDENTIFIER,@ipRecordId UNIQUEIDENTIFIER,@title NVARCHAR(250),
          @novelty NVARCHAR(MAX),@commercial NVARCHAR(MAX),@recommendation NVARCHAR(MAX),
          @reviewStatus NVARCHAR(100),@disclosureDate DATE,@campusName NVARCHAR(250),
          @managerName NVARCHAR(250),@projectName NVARCHAR(250),@projectCode NVARCHAR(100),
          @broadDescription NVARCHAR(MAX),@ipSummary NVARCHAR(MAX),@priorArt NVARCHAR(MAX),
          @purpose NVARCHAR(MAX),@detailed NVARCHAR(MAX),@examples NVARCHAR(MAX),
          @marketSize DECIMAL(18,2),@targetCompanies NVARCHAR(MAX),@remainingWork NVARCHAR(MAX),
          @priorDisclosure NVARCHAR(MAX),@plannedPublication NVARCHAR(MAX),@publicUse NVARCHAR(MAX),
          @relatedDevelopments NVARCHAR(MAX),@otherSupporters NVARCHAR(MAX),@agreements NVARCHAR(MAX),
          @drawings NVARCHAR(MAX),@signedAt DATETIME2,@signaturePlace NVARCHAR(250),
          @legacyCreated DATETIME2,@legacyUpdated DATETIME2,@newDisclosureId INT,
          @technicalJson NVARCHAR(MAX);

  OPEN disclosure_cursor;
  FETCH NEXT FROM disclosure_cursor INTO @disclosureLegacyId,@ipRecordId,@title,@novelty,@commercial,
    @recommendation,@reviewStatus,@disclosureDate,@campusName,@managerName,@projectName,@projectCode,
    @broadDescription,@ipSummary,@priorArt,@purpose,@detailed,@examples,@marketSize,@targetCompanies,
    @remainingWork,@priorDisclosure,@plannedPublication,@publicUse,@relatedDevelopments,@otherSupporters,
    @agreements,@drawings,@signedAt,@signaturePlace,@legacyCreated,@legacyUpdated;

  WHILE @@FETCH_STATUS=0
  BEGIN
    SET @technicalJson = (
      SELECT @priorArt AS priorArtDescription,@purpose AS purposeOfInvention,@detailed AS inventionDescription,
             @examples AS examples,@drawings AS drawingsDiagrams,@marketSize AS marketSizeZar,
             @targetCompanies AS potentialUsers,@remainingWork AS furtherWork,@priorDisclosure AS priorDisclosure,
             @plannedPublication AS plannedDisclosure,@publicUse AS publicUseOrSale,
             @relatedDevelopments AS relatedDevelopments,@otherSupporters AS otherResearchSupport,
             @agreements AS relevantAgreements
      FOR JSON PATH,WITHOUT_ARRAY_WRAPPER
    );

    INSERT dbo.disclosures(
      title,abstract,description,disclosureDate,campusName,seniorResearchManagerName,
      projectName,projectCode,broadDescription,summaryNewIP,technicalDetailsJson,
      declarationPlace,declarationConfirmed,status,createdBy,submittedAt,createdAt,updatedAt
    )
    VALUES(
      COALESCE(@title,'Legacy disclosure'),COALESCE(@ipSummary,@novelty,@commercial,''),
      COALESCE(@broadDescription,@novelty,@commercial),@disclosureDate,@campusName,@managerName,
      @projectName,@projectCode,@broadDescription,@ipSummary,@technicalJson,
      @signaturePlace,CASE WHEN @signedAt IS NULL THEN 0 ELSE 1 END,
      CASE WHEN @reviewStatus='Approved' THEN 'APPROVED'
           WHEN @reviewStatus='Rejected' THEN 'REJECTED'
           WHEN @reviewStatus IN ('Submitted','Under Review') THEN 'SUBMITTED'
           ELSE 'DRAFT' END,
      @fallbackUserId,CASE WHEN @signedAt IS NULL THEN NULL ELSE @signedAt END,
      COALESCE(@legacyCreated,SYSUTCDATETIME()),COALESCE(@legacyUpdated,SYSUTCDATETIME())
    );
    SET @newDisclosureId=SCOPE_IDENTITY();

    UPDATE dbo.legacy_asset_enrichment
    SET disclosureId=@newDisclosureId,disclosureTitle=COALESCE(@title,disclosureTitle),
        updatedAt=SYSUTCDATETIME()
    WHERE ipRecordId=@ipRecordId;

    FETCH NEXT FROM disclosure_cursor INTO @disclosureLegacyId,@ipRecordId,@title,@novelty,@commercial,
      @recommendation,@reviewStatus,@disclosureDate,@campusName,@managerName,@projectName,@projectCode,
      @broadDescription,@ipSummary,@priorArt,@purpose,@detailed,@examples,@marketSize,@targetCompanies,
      @remainingWork,@priorDisclosure,@plannedPublication,@publicUse,@relatedDevelopments,@otherSupporters,
      @agreements,@drawings,@signedAt,@signaturePlace,@legacyCreated,@legacyUpdated;
  END;
  CLOSE disclosure_cursor;
  DEALLOCATE disclosure_cursor;

  DECLARE person_cursor CURSOR LOCAL FAST_FORWARD FOR
  SELECT rp.ip_record_id,rp.person_id,rp.role_type,rp.contribution_percentage,rp.nationality,rp.campus_company,
         p.first_name,p.last_name,p.email,p.institute_id
  FROM [arc_ip_legacy_import_20261121_0259].dbo.ip_record_persons rp
  JOIN [arc_ip_legacy_import_20261121_0259].dbo.persons p ON p.person_id=rp.person_id
  JOIN dbo.legacy_asset_enrichment e ON e.ipRecordId=rp.ip_record_id
  WHERE e.disclosureId IS NOT NULL;

  DECLARE @personIpRecordId UNIQUEIDENTIFIER,@personLegacyId UNIQUEIDENTIFIER,@roleType NVARCHAR(100),
          @contribution DECIMAL(5,2),@nationality NVARCHAR(100),@campusCompany NVARCHAR(250),
          @firstName NVARCHAR(100),@lastName NVARCHAR(100),@email NVARCHAR(320),
          @personInstituteId UNIQUEIDENTIFIER,@personUserId INT,@mappedDisclosureId INT;

  OPEN person_cursor;
  FETCH NEXT FROM person_cursor INTO @personIpRecordId,@personLegacyId,@roleType,@contribution,@nationality,
    @campusCompany,@firstName,@lastName,@email,@personInstituteId;

  WHILE @@FETCH_STATUS=0
  BEGIN
    SELECT @mappedDisclosureId=disclosureId FROM dbo.legacy_asset_enrichment WHERE ipRecordId=@personIpRecordId;
    SELECT TOP 1 @personUserId=u.id FROM dbo.users u WHERE LOWER(u.email)=LOWER(@email) AND u.isActive=1;

    IF NOT EXISTS(
      SELECT 1 FROM dbo.disclosure_inventors i
      WHERE i.disclosureId=@mappedDisclosureId
        AND (i.userId=@personUserId OR (@personUserId IS NULL AND i.fullName=LTRIM(RTRIM(COALESCE(@firstName,'')+' '+COALESCE(@lastName,'')))))
    )
      INSERT dbo.disclosure_inventors(
        disclosureId,userId,fullName,campusCompany,nationality,contribution
      )
      VALUES(
        @mappedDisclosureId,@personUserId,
        LTRIM(RTRIM(COALESCE(@firstName,'')+' '+COALESCE(@lastName,''))),
        @campusCompany,@nationality,COALESCE(@contribution,0)
      );

    FETCH NEXT FROM person_cursor INTO @personIpRecordId,@personLegacyId,@roleType,@contribution,@nationality,
      @campusCompany,@firstName,@lastName,@email,@personInstituteId;
  END;
  CLOSE person_cursor;
  DEALLOCATE person_cursor;

  COMMIT TRANSACTION;
  SELECT COUNT(*) AS enrichedCount FROM dbo.legacy_asset_enrichment;
END TRY
BEGIN CATCH
  IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
