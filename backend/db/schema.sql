IF OBJECT_ID('dbo.users','U') IS NULL
CREATE TABLE dbo.users (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_users PRIMARY KEY,
  arcSubject NVARCHAR(255) NOT NULL CONSTRAINT UQ_users_arcSubject UNIQUE,
  email NVARCHAR(320) NOT NULL CONSTRAINT UQ_users_email UNIQUE,
  displayName NVARCHAR(200) NOT NULL,
  firstName NVARCHAR(100) NULL,
  lastName NVARCHAR(100) NULL,
  department NVARCHAR(150) NULL,
  title NVARCHAR(150) NULL,
  isActive BIT NOT NULL CONSTRAINT DF_users_active DEFAULT 1,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_users_created DEFAULT SYSUTCDATETIME(),
  updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_users_updated DEFAULT SYSUTCDATETIME()
);
GO

IF COL_LENGTH('dbo.users','phone') IS NULL
  ALTER TABLE dbo.users ADD phone NVARCHAR(100) NULL;
GO

IF OBJECT_ID('dbo.Roles','U') IS NULL
CREATE TABLE dbo.Roles (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Roles PRIMARY KEY,
  name NVARCHAR(30) NOT NULL CONSTRAINT UQ_Roles_name UNIQUE
);
GO

IF OBJECT_ID('dbo.UserRoles','U') IS NULL
CREATE TABLE dbo.UserRoles (
  userId INT NOT NULL,
  roleId INT NOT NULL,
  assignedAt DATETIME2(3) NOT NULL CONSTRAINT DF_UserRoles_assigned DEFAULT SYSUTCDATETIME(),
  assignedBy INT NULL,
  CONSTRAINT PK_UserRoles PRIMARY KEY(userId,roleId),
  CONSTRAINT FK_UserRoles_user FOREIGN KEY(userId) REFERENCES dbo.users(id) ON DELETE CASCADE,
  CONSTRAINT FK_UserRoles_role FOREIGN KEY(roleId) REFERENCES dbo.Roles(id),
  CONSTRAINT FK_UserRoles_assigner FOREIGN KEY(assignedBy) REFERENCES dbo.users(id)
);
GO

MERGE dbo.Roles AS target
USING (VALUES ('USER'),('MANAGER_IP'),('IP_OFFICER'),('SENIOR_MANAGER'),('PATENT_ATTORNEY'),('ADMIN'),('SUPER_ADMIN')) AS source(name)
ON target.name=source.name
WHEN NOT MATCHED THEN INSERT(name) VALUES(source.name);
GO

IF COL_LENGTH('dbo.users','role') IS NOT NULL
BEGIN
  EXEC(N'INSERT dbo.UserRoles(userId,roleId)
    SELECT u.id,r.id FROM dbo.users u JOIN dbo.Roles r ON r.name=u.role
    WHERE NOT EXISTS(SELECT 1 FROM dbo.UserRoles ur WHERE ur.userId=u.id AND ur.roleId=r.id)');
  DECLARE @dropUserRoleConstraints NVARCHAR(MAX) = N'';
  SELECT @dropUserRoleConstraints = @dropUserRoleConstraints +
    N'ALTER TABLE dbo.users DROP CONSTRAINT ' + QUOTENAME(name) + N';'
  FROM sys.objects
  WHERE parent_object_id=OBJECT_ID('dbo.users') AND type IN ('C','D')
    AND name IN ('CK_users_role','DF_users_role');
  IF @dropUserRoleConstraints <> N'' EXEC(@dropUserRoleConstraints);
  ALTER TABLE dbo.users DROP COLUMN role;
END;
GO

IF OBJECT_ID('dbo.Campuses','U') IS NULL
CREATE TABLE dbo.Campuses (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_campuses PRIMARY KEY,
  code NVARCHAR(30) NOT NULL CONSTRAINT UQ_campuses_code UNIQUE,
  name NVARCHAR(150) NOT NULL,
  province NVARCHAR(100) NULL,
  isActive BIT NOT NULL CONSTRAINT DF_campuses_active DEFAULT 1
);
GO

IF OBJECT_ID('dbo.ProtectionMechanisms','U') IS NULL
CREATE TABLE dbo.ProtectionMechanisms (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_protection_mechanisms PRIMARY KEY,
  code NVARCHAR(30) NOT NULL CONSTRAINT UQ_protection_mechanisms_code UNIQUE,
  name NVARCHAR(150) NOT NULL,
  description NVARCHAR(500) NULL,
  isActive BIT NOT NULL CONSTRAINT DF_protection_mechanisms_active DEFAULT 1
);
GO

IF OBJECT_ID('dbo.countries','U') IS NULL
CREATE TABLE dbo.countries (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_countries PRIMARY KEY,
  code CHAR(2) NOT NULL CONSTRAINT UQ_countries_code UNIQUE,
  isoCode CHAR(2) NULL,
  name NVARCHAR(100) NOT NULL,
  region NVARCHAR(100) NULL,
  isActive BIT NOT NULL CONSTRAINT DF_countries_active DEFAULT 1
);
GO

IF OBJECT_ID('dbo.Jurisdictions','U') IS NULL
CREATE TABLE dbo.Jurisdictions (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_jurisdictions PRIMARY KEY,
  code NVARCHAR(10) NOT NULL CONSTRAINT UQ_jurisdictions_code UNIQUE,
  name NVARCHAR(150) NOT NULL,
  countryId INT NULL,
  isActive BIT NOT NULL CONSTRAINT DF_jurisdictions_active DEFAULT 1,
  CONSTRAINT FK_jurisdictions_country FOREIGN KEY(countryId) REFERENCES dbo.countries(id)
);
GO

IF OBJECT_ID('dbo.disclosures','U') IS NULL
CREATE TABLE dbo.disclosures (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_disclosures PRIMARY KEY,
  title NVARCHAR(250) NOT NULL,
  abstract NVARCHAR(MAX) NOT NULL,
  description NVARCHAR(MAX) NULL,
  disclosureDate DATE NULL,
  campusId INT NULL,
  seniorResearchManagerId INT NULL,
  projectName NVARCHAR(250) NULL,
  projectCode NVARCHAR(100) NULL,
  broadDescription NVARCHAR(MAX) NULL,
  summaryNewIP NVARCHAR(MAX) NULL,
  campusName NVARCHAR(250) NULL,
  seniorResearchManagerName NVARCHAR(250) NULL,
  declarationDate DATE NULL,
  declarationPlace NVARCHAR(250) NULL,
  declarationConfirmed BIT NOT NULL CONSTRAINT DF_disclosures_declaration_confirmed DEFAULT 0,
  technicalDetailsJson NVARCHAR(MAX) NULL,
  requestedProtectionMechanismId INT NULL,
  status NVARCHAR(30) NOT NULL CONSTRAINT DF_disclosures_status DEFAULT 'DRAFT',
  createdBy INT NOT NULL,
  submittedAt DATETIME2(3) NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_disclosures_created DEFAULT SYSUTCDATETIME(),
  updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_disclosures_updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_disclosures_user FOREIGN KEY(createdBy) REFERENCES dbo.users(id),
  CONSTRAINT FK_disclosures_senior_manager FOREIGN KEY(seniorResearchManagerId) REFERENCES dbo.users(id),
  CONSTRAINT FK_disclosures_campus FOREIGN KEY(campusId) REFERENCES dbo.Campuses(id),
  CONSTRAINT FK_disclosures_requested_mechanism FOREIGN KEY(requestedProtectionMechanismId) REFERENCES dbo.ProtectionMechanisms(id),
  CONSTRAINT CK_disclosures_status CHECK(status IN ('DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','CLOSED'))
);
GO

IF COL_LENGTH('dbo.disclosures','campusName') IS NULL
  ALTER TABLE dbo.disclosures ADD campusName NVARCHAR(250) NULL;
GO
IF COL_LENGTH('dbo.disclosures','seniorResearchManagerName') IS NULL
  ALTER TABLE dbo.disclosures ADD seniorResearchManagerName NVARCHAR(250) NULL;
GO
IF COL_LENGTH('dbo.disclosures','declarationDate') IS NULL
  ALTER TABLE dbo.disclosures ADD declarationDate DATE NULL;
GO
IF COL_LENGTH('dbo.disclosures','declarationPlace') IS NULL
  ALTER TABLE dbo.disclosures ADD declarationPlace NVARCHAR(250) NULL;
GO
IF COL_LENGTH('dbo.disclosures','declarationConfirmed') IS NULL
  ALTER TABLE dbo.disclosures ADD declarationConfirmed BIT NOT NULL CONSTRAINT DF_disclosures_declaration_confirmed_migration DEFAULT 0;
GO
IF COL_LENGTH('dbo.disclosures','technicalDetailsJson') IS NULL
  ALTER TABLE dbo.disclosures ADD technicalDetailsJson NVARCHAR(MAX) NULL;
GO
IF COL_LENGTH('dbo.disclosures','requestedProtectionMechanismId') IS NULL
  ALTER TABLE dbo.disclosures ADD requestedProtectionMechanismId INT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE parent_object_id=OBJECT_ID('dbo.disclosures') AND name='FK_disclosures_requested_mechanism')
  ALTER TABLE dbo.disclosures ADD CONSTRAINT FK_disclosures_requested_mechanism FOREIGN KEY(requestedProtectionMechanismId) REFERENCES dbo.ProtectionMechanisms(id);
GO

IF OBJECT_ID('dbo.disclosure_inventors','U') IS NULL
CREATE TABLE dbo.disclosure_inventors (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_disclosure_inventors PRIMARY KEY,
  disclosureId INT NOT NULL,
  userId INT NULL,
  arcUsername NVARCHAR(255) COLLATE Latin1_General_100_CI_AS NULL,
  fullName NVARCHAR(200) NULL,
  campusCompany NVARCHAR(250) NULL,
  idPassport NVARCHAR(100) NULL,
  nationality NVARCHAR(100) NULL,
  signatureData VARBINARY(MAX) NULL,
  signatureContentType NVARCHAR(100) NULL,
  signatureDate DATE NULL,
  signaturePlace NVARCHAR(250) NULL,
  contribution DECIMAL(5,2) NOT NULL,
  signedAt DATETIME2(3) NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_disclosure_inventors_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_disclosure_inventors_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id) ON DELETE CASCADE,
  CONSTRAINT FK_disclosure_inventors_user FOREIGN KEY(userId) REFERENCES dbo.users(id),
  CONSTRAINT CK_disclosure_inventors_contribution CHECK(contribution BETWEEN 0 AND 100)
);
GO
IF COL_LENGTH('dbo.disclosure_inventors','arcUsername') IS NULL
  ALTER TABLE dbo.disclosure_inventors ADD arcUsername NVARCHAR(255) COLLATE Latin1_General_100_CI_AS NULL;
GO
IF COL_LENGTH('dbo.disclosure_inventors','idPassport') IS NULL
  ALTER TABLE dbo.disclosure_inventors ADD idPassport NVARCHAR(100) NULL;
GO
IF COL_LENGTH('dbo.disclosure_inventors','signatureDate') IS NULL
  ALTER TABLE dbo.disclosure_inventors ADD signatureDate DATE NULL;
GO
IF COL_LENGTH('dbo.disclosure_inventors','signaturePlace') IS NULL
  ALTER TABLE dbo.disclosure_inventors ADD signaturePlace NVARCHAR(250) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.disclosure_inventors') AND name='UX_disclosure_inventors_arcUsername')
  CREATE UNIQUE INDEX UX_disclosure_inventors_arcUsername ON dbo.disclosure_inventors(disclosureId,arcUsername) WHERE arcUsername IS NOT NULL;
GO

IF OBJECT_ID('dbo.disclosure_assignments','U') IS NULL
CREATE TABLE dbo.disclosure_assignments (
  disclosureId INT NOT NULL CONSTRAINT PK_disclosure_assignments PRIMARY KEY,
  managerId INT NULL,
  assignedBy INT NULL,
  assignedAt DATETIME2(3) NULL,
  acceptedAt DATETIME2(3) NULL,
  cycleStartedAt DATETIME2(3) NOT NULL,
  nextReminderAt DATETIME2(3) NOT NULL,
  escalateAt DATETIME2(3) NOT NULL,
  escalatedAt DATETIME2(3) NULL,
  CONSTRAINT FK_assignment_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id),
  CONSTRAINT FK_assignment_manager FOREIGN KEY(managerId) REFERENCES dbo.users(id),
  CONSTRAINT FK_assignment_assigner FOREIGN KEY(assignedBy) REFERENCES dbo.users(id)
);
GO

IF OBJECT_ID('dbo.disclosure_external_parties','U') IS NULL
CREATE TABLE dbo.disclosure_external_parties (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_disclosure_external_parties PRIMARY KEY,
  disclosureId INT NOT NULL,
  fullName NVARCHAR(200) NOT NULL,
  company NVARCHAR(250) NULL,
  capacity NVARCHAR(150) NULL,
  idPassport NVARCHAR(100) NULL,
  nationality NVARCHAR(100) NULL,
  contribution DECIMAL(5,2) NOT NULL CONSTRAINT DF_disclosure_external_parties_contribution DEFAULT 0,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_disclosure_external_parties_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_disclosure_external_parties_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id) ON DELETE CASCADE,
  CONSTRAINT CK_disclosure_external_parties_contribution CHECK(contribution BETWEEN 0 AND 100)
);
GO
IF COL_LENGTH('dbo.disclosure_external_parties','idPassport') IS NULL
  ALTER TABLE dbo.disclosure_external_parties ADD idPassport NVARCHAR(100) NULL;
GO
IF COL_LENGTH('dbo.disclosure_external_parties','nationality') IS NULL
  ALTER TABLE dbo.disclosure_external_parties ADD nationality NVARCHAR(100) NULL;
GO
IF COL_LENGTH('dbo.disclosure_external_parties','contribution') IS NULL
  ALTER TABLE dbo.disclosure_external_parties ADD contribution DECIMAL(5,2) NOT NULL CONSTRAINT DF_disclosure_external_parties_contribution_migration DEFAULT 0;
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id=OBJECT_ID('dbo.disclosure_external_parties') AND name='CK_disclosure_external_parties_contribution')
  ALTER TABLE dbo.disclosure_external_parties ADD CONSTRAINT CK_disclosure_external_parties_contribution CHECK(contribution BETWEEN 0 AND 100);
GO

IF OBJECT_ID('dbo.assessments','U') IS NULL
CREATE TABLE dbo.assessments (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_assessments PRIMARY KEY,
  disclosureId INT NOT NULL,
  assessorId INT NOT NULL,
  protectionMechanismId INT NULL,
  status NVARCHAR(30) NOT NULL CONSTRAINT DF_assessments_status DEFAULT 'IN_PROGRESS',
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_assessments_created DEFAULT SYSUTCDATETIME(),
  updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_assessments_updated DEFAULT SYSUTCDATETIME(),
  seniorSignedBy INT NULL,
  seniorSignedAt DATETIME2(3) NULL,
  decision NVARCHAR(40) NULL,
  decisionComments NVARCHAR(MAX) NULL,
  submittedAt DATETIME2(3) NULL,
  CONSTRAINT FK_assessments_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id) ON DELETE CASCADE,
  CONSTRAINT FK_assessments_assessor FOREIGN KEY(assessorId) REFERENCES dbo.users(id),
  CONSTRAINT FK_assessments_senior FOREIGN KEY(seniorSignedBy) REFERENCES dbo.users(id)
);
GO

IF OBJECT_ID('dbo.disclosure_screenings','U') IS NULL
CREATE TABLE dbo.disclosure_screenings (
  disclosureId INT NOT NULL CONSTRAINT PK_disclosure_screenings PRIMARY KEY,
  status NVARCHAR(20) NOT NULL CONSTRAINT DF_disclosure_screenings_status DEFAULT 'PENDING',
  selectedProtectionMechanismId INT NULL,
  comments NVARCHAR(4000) NULL,
  protectionMechanismChangeReason NVARCHAR(2000) NULL,
  screenedBy INT NULL,
  screenedAt DATETIME2(3) NULL,
  updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_disclosure_screenings_updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_disclosure_screening_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id),
  CONSTRAINT FK_disclosure_screening_mechanism FOREIGN KEY(selectedProtectionMechanismId) REFERENCES dbo.ProtectionMechanisms(id),
  CONSTRAINT FK_disclosure_screening_user FOREIGN KEY(screenedBy) REFERENCES dbo.users(id),
  CONSTRAINT CK_disclosure_screening_status CHECK(status IN ('PENDING','COMPLETE'))
);
GO

IF COL_LENGTH('dbo.assessments','protectionMechanismId') IS NULL
  ALTER TABLE dbo.assessments ADD protectionMechanismId INT NULL;
GO
IF NOT EXISTS(SELECT 1 FROM sys.foreign_keys WHERE parent_object_id=OBJECT_ID('dbo.assessments') AND name='FK_assessments_protection_mechanism')
  ALTER TABLE dbo.assessments ADD CONSTRAINT FK_assessments_protection_mechanism
    FOREIGN KEY(protectionMechanismId) REFERENCES dbo.ProtectionMechanisms(id);
GO

IF OBJECT_ID('dbo.disclosure_section_reviews','U') IS NULL
CREATE TABLE dbo.disclosure_section_reviews (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_disclosure_section_reviews PRIMARY KEY,
  assessmentId INT NOT NULL,
  sectionKey NVARCHAR(40) NOT NULL,
  status NVARCHAR(30) NOT NULL CONSTRAINT DF_disclosure_section_review_status DEFAULT 'PENDING',
  comments NVARCHAR(4000) NULL,
  reviewedBy INT NULL,
  updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_disclosure_section_review_updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_disclosure_section_review_assessment FOREIGN KEY(assessmentId) REFERENCES dbo.assessments(id),
  CONSTRAINT FK_disclosure_section_review_user FOREIGN KEY(reviewedBy) REFERENCES dbo.users(id),
  CONSTRAINT UQ_disclosure_section_review UNIQUE(assessmentId,sectionKey),
  CONSTRAINT CK_disclosure_section_review_key CHECK(sectionKey IN
    ('PROJECT','INVENTORS','EXTERNAL_PARTIES','TECHNICAL','DISCLOSURE_USE','DECLARATION')),
  CONSTRAINT CK_disclosure_section_review_status CHECK(status IN
    ('PENDING','APPROVED','CORRECTION_REQUESTED','CORRECTED')),
  CONSTRAINT CK_disclosure_section_review_comments CHECK(status<>'CORRECTION_REQUESTED' OR
    (comments IS NOT NULL AND LEN(LTRIM(RTRIM(comments)))>0))
);
GO

IF OBJECT_ID('dbo.disclosure_section_review_events','U') IS NULL
CREATE TABLE dbo.disclosure_section_review_events (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_disclosure_section_review_events PRIMARY KEY,
  reviewId INT NOT NULL,
  status NVARCHAR(30) NOT NULL,
  comments NVARCHAR(4000) NULL,
  actorId INT NOT NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_disclosure_section_review_event_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_disclosure_section_review_event_review FOREIGN KEY(reviewId) REFERENCES dbo.disclosure_section_reviews(id),
  CONSTRAINT FK_disclosure_section_review_event_user FOREIGN KEY(actorId) REFERENCES dbo.users(id),
  CONSTRAINT CK_disclosure_section_review_event_status CHECK(status IN
    ('PENDING','APPROVED','CORRECTION_REQUESTED','CORRECTED')),
  CONSTRAINT CK_disclosure_section_review_event_comments CHECK(status<>'CORRECTION_REQUESTED' OR
    (comments IS NOT NULL AND LEN(LTRIM(RTRIM(comments)))>0))
);
GO

IF OBJECT_ID('dbo.assessment_comments','U') IS NULL
CREATE TABLE dbo.assessment_comments (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_assessment_comments PRIMARY KEY,
  assessmentId INT NOT NULL,
  windowKey NVARCHAR(80) NOT NULL,
  comment NVARCHAR(MAX) NOT NULL,
  commentedBy INT NOT NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_assessment_comments_created DEFAULT SYSUTCDATETIME(),
  updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_assessment_comments_updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_assessment_comments_assessment FOREIGN KEY(assessmentId) REFERENCES dbo.assessments(id) ON DELETE CASCADE,
  CONSTRAINT FK_assessment_comments_user FOREIGN KEY(commentedBy) REFERENCES dbo.users(id)
);
GO

IF OBJECT_ID('dbo.pbrs','U') IS NULL
CREATE TABLE dbo.pbrs (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_pbrs PRIMARY KEY,
  disclosureId INT NOT NULL,
  assessmentId INT NULL,
  createdBy INT NOT NULL,
  status NVARCHAR(30) NOT NULL CONSTRAINT DF_pbrs_status DEFAULT 'DRAFT',
  closedBy INT NULL,
  closedAt DATETIME2(3) NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_pbrs_created DEFAULT SYSUTCDATETIME(),
  updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_pbrs_updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_pbrs_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id),
  CONSTRAINT FK_pbrs_assessment FOREIGN KEY(assessmentId) REFERENCES dbo.assessments(id),
  CONSTRAINT FK_pbrs_creator FOREIGN KEY(createdBy) REFERENCES dbo.users(id),
  CONSTRAINT FK_pbrs_closer FOREIGN KEY(closedBy) REFERENCES dbo.users(id),
  CONSTRAINT CK_pbrs_status CHECK(status IN ('DRAFT','ASSESSED','CLOSED','APPLICATION_CREATED'))
);
GO

IF OBJECT_ID('dbo.pbr_assessments','U') IS NULL
CREATE TABLE dbo.pbr_assessments (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_pbr_assessments PRIMARY KEY,
  pbrId INT NOT NULL,
  assessmentId INT NULL,
  assessorId INT NOT NULL,
  selectionMask TINYINT NOT NULL,
  comments NVARCHAR(MAX) NULL,
  varietyOverview NVARCHAR(4000) NULL,
  innovationNovelty NVARCHAR(3000) NULL,
  commercialPotential NVARCHAR(3000) NULL,
  strategicAlignment NVARCHAR(3000) NULL,
  ownershipConfirmation NVARCHAR(1500) NULL,
  collaboratorRights NVARCHAR(1500) NULL,
  fundingAgreements NVARCHAR(1500) NULL,
  conclusion NVARCHAR(40) NULL,
  isClarity BIT NULL,
  isUniformity BIT NULL,
  isStability BIT NULL,
  isNovelty BIT NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_pbr_assessments_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_pbr_assessments_pbr FOREIGN KEY(pbrId) REFERENCES dbo.pbrs(id) ON DELETE CASCADE,
  CONSTRAINT FK_pbr_assessments_assessment FOREIGN KEY(assessmentId) REFERENCES dbo.assessments(id),
  CONSTRAINT FK_pbr_assessments_user FOREIGN KEY(assessorId) REFERENCES dbo.users(id),
  CONSTRAINT CK_pbr_assessments_mask CHECK(selectionMask BETWEEN 0 AND 15)
);
GO

IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.pbr_assessments') AND name='UX_pbr_assessment_assessment')
  CREATE UNIQUE INDEX UX_pbr_assessment_assessment ON dbo.pbr_assessments(assessmentId) WHERE assessmentId IS NOT NULL;
GO

IF OBJECT_ID('dbo.pbr_strategies','U') IS NULL
CREATE TABLE dbo.pbr_strategies (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_pbr_strategies PRIMARY KEY,
  pbrId INT NOT NULL,
  strategy NVARCHAR(40) NOT NULL,
  strategyJson NVARCHAR(MAX) NULL,
  selected BIT NOT NULL CONSTRAINT DF_pbr_strategies_selected DEFAULT 1,
  rationale NVARCHAR(MAX) NULL,
  createdBy INT NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_pbr_strategies_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_pbr_strategies_pbr FOREIGN KEY(pbrId) REFERENCES dbo.pbrs(id) ON DELETE CASCADE,
  CONSTRAINT FK_pbr_strategies_user FOREIGN KEY(createdBy) REFERENCES dbo.users(id)
);
GO

IF OBJECT_ID('dbo.pbr_country_selections','U') IS NULL
CREATE TABLE dbo.pbr_country_selections (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_pbr_country_selections PRIMARY KEY,
  pbrId INT NOT NULL,
  countryId INT NOT NULL,
  selectedAt DATETIME2(3) NOT NULL CONSTRAINT DF_pbr_country_selected DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_pbr_country_pbr FOREIGN KEY(pbrId) REFERENCES dbo.pbrs(id) ON DELETE CASCADE,
  CONSTRAINT FK_pbr_country_country FOREIGN KEY(countryId) REFERENCES dbo.countries(id),
  CONSTRAINT UQ_pbr_country UNIQUE(pbrId,countryId)
);
GO

IF OBJECT_ID('dbo.pbr_applications','U') IS NULL
CREATE TABLE dbo.pbr_applications (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_pbr_applications PRIMARY KEY,
  pbrId INT NOT NULL,
  jurisdictionId INT NULL,
  applicationNumber NVARCHAR(100) NULL,
  filedAt DATETIME2(3) NULL,
  status NVARCHAR(30) NOT NULL CONSTRAINT DF_pbr_applications_status DEFAULT 'DRAFT',
  formDataJson NVARCHAR(MAX) NULL,
  submittedBy INT NULL,
  submittedAt DATETIME2(3) NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_pbr_applications_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_pbr_applications_pbr FOREIGN KEY(pbrId) REFERENCES dbo.pbrs(id),
  CONSTRAINT FK_pbr_applications_jurisdiction FOREIGN KEY(jurisdictionId) REFERENCES dbo.Jurisdictions(id),
  CONSTRAINT FK_pbr_applications_user FOREIGN KEY(submittedBy) REFERENCES dbo.users(id)
);
GO

IF COL_LENGTH('dbo.pbr_applications','jurisdictionId') IS NULL
  ALTER TABLE dbo.pbr_applications ADD jurisdictionId INT NULL;
GO
IF NOT EXISTS(SELECT 1 FROM sys.foreign_keys WHERE parent_object_id=OBJECT_ID('dbo.pbr_applications') AND name='FK_pbr_applications_jurisdiction')
  ALTER TABLE dbo.pbr_applications ADD CONSTRAINT FK_pbr_applications_jurisdiction FOREIGN KEY(jurisdictionId) REFERENCES dbo.Jurisdictions(id);
GO

IF OBJECT_ID('dbo.patent_assessments','U') IS NULL
CREATE TABLE dbo.patent_assessments (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patent_assessments PRIMARY KEY,
  assessmentId INT NOT NULL CONSTRAINT UQ_patent_assessments_assessment UNIQUE,
  priorArtJson NVARCHAR(MAX) NULL,
  updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_patent_assessments_updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_patent_assessments_assessment FOREIGN KEY(assessmentId) REFERENCES dbo.assessments(id) ON DELETE CASCADE
);
GO

IF COL_LENGTH('dbo.patent_assessments','freedomToOperateAssessment') IS NULL
  ALTER TABLE dbo.patent_assessments ADD freedomToOperateAssessment NVARCHAR(MAX) NULL;
GO
IF COL_LENGTH('dbo.patent_assessments','freedomToOperateComments') IS NULL
  ALTER TABLE dbo.patent_assessments ADD freedomToOperateComments NVARCHAR(MAX) NULL;
GO
IF COL_LENGTH('dbo.patent_assessments','searchReportDocumentId') IS NULL
  ALTER TABLE dbo.patent_assessments ADD searchReportDocumentId INT NULL;
GO
IF COL_LENGTH('dbo.patent_assessments','searchReportVisibleToDiscloser') IS NULL
  ALTER TABLE dbo.patent_assessments ADD searchReportVisibleToDiscloser BIT NOT NULL
    CONSTRAINT DF_patent_assessments_search_report_visible DEFAULT 0;
GO
IF COL_LENGTH('dbo.patent_assessments','searchReportComments') IS NULL
  ALTER TABLE dbo.patent_assessments ADD searchReportComments NVARCHAR(MAX) NULL;
GO
IF COL_LENGTH('dbo.patent_assessments','searchReportUploadedBy') IS NULL
  ALTER TABLE dbo.patent_assessments ADD searchReportUploadedBy INT NULL;
GO
IF COL_LENGTH('dbo.patent_assessments','searchReportUploadedAt') IS NULL
  ALTER TABLE dbo.patent_assessments ADD searchReportUploadedAt DATETIME2(3) NULL;
GO

IF OBJECT_ID('dbo.patent_strategies','U') IS NULL
CREATE TABLE dbo.patent_strategies (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patent_strategies PRIMARY KEY,
  assessmentId INT NOT NULL,
  strategyJson NVARCHAR(MAX) NOT NULL,
  createdBy INT NOT NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_patent_strategies_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_patent_strategies_assessment FOREIGN KEY(assessmentId) REFERENCES dbo.assessments(id),
  CONSTRAINT FK_patent_strategies_user FOREIGN KEY(createdBy) REFERENCES dbo.users(id)
);
GO

IF OBJECT_ID('dbo.patent_assessment_recommendations','U') IS NULL
CREATE TABLE dbo.patent_assessment_recommendations (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patent_assessment_recommendations PRIMARY KEY,
  assessmentId INT NOT NULL,
  recommendation NVARCHAR(35) NOT NULL,
  comments NVARCHAR(MAX) NOT NULL,
  informationRequired NVARCHAR(MAX) NULL,
  lawFirmName NVARCHAR(250) NULL,
  attorneyName NVARCHAR(200) NULL,
  attorneyEmail NVARCHAR(320) NULL,
  attorneyTelephone NVARCHAR(80) NULL,
  createdBy INT NOT NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_patent_assessment_recommendations_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_patent_assessment_recommendation_assessment FOREIGN KEY(assessmentId) REFERENCES dbo.assessments(id),
  CONSTRAINT FK_patent_assessment_recommendation_user FOREIGN KEY(createdBy) REFERENCES dbo.users(id),
  CONSTRAINT CK_patent_assessment_recommendation_type CHECK(recommendation IN ('PROCEED','MORE_INFORMATION_REQUIRED','REJECT'))
);
GO
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.patent_assessment_recommendations') AND name='IX_patent_assessment_recommendations_assessment')
  CREATE INDEX IX_patent_assessment_recommendations_assessment ON dbo.patent_assessment_recommendations(assessmentId,createdAt DESC,id DESC);
GO

IF OBJECT_ID('dbo.patent_cases','U') IS NULL
CREATE TABLE dbo.patent_cases (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patent_cases PRIMARY KEY,
  parentCaseId INT NULL,
  disclosureId INT NOT NULL,
  assessmentId INT NULL,
  pbrApplicationId INT NULL,
  strategyId INT NULL,
  attorneyUserId INT NULL,
  reviewDecision NVARCHAR(20) NULL,
  reviewComments NVARCHAR(MAX) NULL,
  reviewedBy INT NULL,
  reviewedAt DATETIME2(3) NULL,
  title NVARCHAR(250) NOT NULL,
  caseType NVARCHAR(30) NOT NULL,
  phase NVARCHAR(30) NOT NULL,
  status NVARCHAR(30) NOT NULL CONSTRAINT DF_patent_cases_status DEFAULT 'DRAFT',
  applicationNumber NVARCHAR(100) NULL,
  filingDate DATE NULL,
  priorityDate DATE NULL,
  jurisdictionId INT NULL,
  createdBy INT NOT NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_patent_cases_created DEFAULT SYSUTCDATETIME(),
  updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_patent_cases_updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_patent_case_parent FOREIGN KEY(parentCaseId) REFERENCES dbo.patent_cases(id),
  CONSTRAINT FK_patent_case_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id),
  CONSTRAINT FK_patent_case_assessment FOREIGN KEY(assessmentId) REFERENCES dbo.assessments(id),
  CONSTRAINT FK_patent_case_pbr_application FOREIGN KEY(pbrApplicationId) REFERENCES dbo.pbr_applications(id),
  CONSTRAINT FK_patent_case_strategy FOREIGN KEY(strategyId) REFERENCES dbo.patent_strategies(id),
  CONSTRAINT FK_patent_case_attorney FOREIGN KEY(attorneyUserId) REFERENCES dbo.users(id),
  CONSTRAINT FK_patent_case_reviewer FOREIGN KEY(reviewedBy) REFERENCES dbo.users(id),
  CONSTRAINT FK_patent_case_jurisdiction FOREIGN KEY(jurisdictionId) REFERENCES dbo.Jurisdictions(id),
  CONSTRAINT FK_patent_case_user FOREIGN KEY(createdBy) REFERENCES dbo.users(id),
  CONSTRAINT CK_patent_case_type CHECK(caseType IN ('PROVISIONAL','PCT','NATIONAL')),
  CONSTRAINT CK_patent_case_phase CHECK(phase IN ('PROVISIONAL','PCT','NATIONAL')),
  CONSTRAINT CK_patent_case_status CHECK(status IN ('DRAFT','FILED','OFFICE_ACTION','GRANTED','CLOSED'))
);
GO

IF COL_LENGTH('dbo.patent_cases','assessmentId') IS NULL
  ALTER TABLE dbo.patent_cases ADD assessmentId INT NULL;
GO
IF NOT EXISTS(SELECT 1 FROM sys.foreign_keys WHERE parent_object_id=OBJECT_ID('dbo.patent_cases') AND name='FK_patent_case_assessment')
  ALTER TABLE dbo.patent_cases ADD CONSTRAINT FK_patent_case_assessment FOREIGN KEY(assessmentId) REFERENCES dbo.assessments(id);
GO

IF COL_LENGTH('dbo.patent_cases','filingDate') IS NULL
  ALTER TABLE dbo.patent_cases ADD filingDate DATE NULL;
GO
IF COL_LENGTH('dbo.patent_cases','priorityDate') IS NULL
  ALTER TABLE dbo.patent_cases ADD priorityDate DATE NULL;
GO
IF COL_LENGTH('dbo.patent_cases','jurisdictionId') IS NULL
  ALTER TABLE dbo.patent_cases ADD jurisdictionId INT NULL;
GO
IF NOT EXISTS(SELECT 1 FROM sys.foreign_keys WHERE parent_object_id=OBJECT_ID('dbo.patent_cases') AND name='FK_patent_case_jurisdiction')
  ALTER TABLE dbo.patent_cases ADD CONSTRAINT FK_patent_case_jurisdiction FOREIGN KEY(jurisdictionId) REFERENCES dbo.Jurisdictions(id);
GO

IF OBJECT_ID('dbo.patent_case_countries','U') IS NULL
CREATE TABLE dbo.patent_case_countries (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patent_case_countries PRIMARY KEY,
  patentCaseId INT NOT NULL,
  countryId INT NOT NULL,
  CONSTRAINT FK_patent_case_country_case FOREIGN KEY(patentCaseId) REFERENCES dbo.patent_cases(id) ON DELETE CASCADE,
  CONSTRAINT FK_patent_case_country_country FOREIGN KEY(countryId) REFERENCES dbo.countries(id),
  CONSTRAINT UQ_patent_case_country UNIQUE(patentCaseId,countryId)
);
GO

IF OBJECT_ID('dbo.patent_office_actions','U') IS NULL
CREATE TABLE dbo.patent_office_actions (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patent_office_actions PRIMARY KEY,
  patentCaseId INT NOT NULL,
  dueDate DATETIME2(3) NOT NULL,
  description NVARCHAR(MAX) NOT NULL,
  response NVARCHAR(MAX) NULL,
  respondedAt DATETIME2(3) NULL,
  status NVARCHAR(20) NOT NULL CONSTRAINT DF_patent_oa_status DEFAULT 'OPEN',
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_patent_oa_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_patent_oa_case FOREIGN KEY(patentCaseId) REFERENCES dbo.patent_cases(id) ON DELETE CASCADE
);
GO

IF OBJECT_ID('dbo.patent_grants','U') IS NULL
CREATE TABLE dbo.patent_grants (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patent_grants PRIMARY KEY,
  patentCaseId INT NOT NULL CONSTRAINT UQ_patent_grants_case UNIQUE,
  grantNumber NVARCHAR(100) NULL,
  grantedAt DATETIME2(3) NOT NULL,
  CONSTRAINT FK_patent_grants_case FOREIGN KEY(patentCaseId) REFERENCES dbo.patent_cases(id) ON DELETE CASCADE
);
GO

IF OBJECT_ID('dbo.patent_renewals','U') IS NULL
CREATE TABLE dbo.patent_renewals (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patent_renewals PRIMARY KEY,
  patentCaseId INT NOT NULL,
  renewalYear SMALLINT NOT NULL,
  paidAt DATETIME2(3) NULL,
  fee DECIMAL(12,2) NULL,
  status NVARCHAR(20) NOT NULL CONSTRAINT DF_patent_renewal_status DEFAULT 'PENDING',
  instructedAt DATETIME2(3) NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_patent_renewals_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_patent_renewals_case FOREIGN KEY(patentCaseId) REFERENCES dbo.patent_cases(id) ON DELETE CASCADE,
  CONSTRAINT UQ_patent_renewals UNIQUE(patentCaseId,renewalYear)
);
GO

IF OBJECT_ID('dbo.asset_register','U') IS NULL
CREATE TABLE dbo.asset_register (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_asset_register PRIMARY KEY,
  disclosureId INT NOT NULL,
  pbrApplicationId INT NULL,
  patentCaseId INT NULL,
  jurisdictionId INT NULL,
  protectionMechanismId INT NULL,
  assetType NVARCHAR(30) NOT NULL,
  assetName NVARCHAR(250) NOT NULL,
  assetNumber NVARCHAR(100) NULL,
  status NVARCHAR(30) NOT NULL CONSTRAINT DF_asset_register_status DEFAULT 'ACTIVE',
  filedAt DATE NULL,
  grantedAt DATE NULL,
  expiryDate DATE NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_asset_register_created DEFAULT SYSUTCDATETIME(),
  updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_asset_register_updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_asset_register_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id),
  CONSTRAINT FK_asset_register_pbr_application FOREIGN KEY(pbrApplicationId) REFERENCES dbo.pbr_applications(id),
  CONSTRAINT FK_asset_register_patent_case FOREIGN KEY(patentCaseId) REFERENCES dbo.patent_cases(id),
  CONSTRAINT FK_asset_register_jurisdiction FOREIGN KEY(jurisdictionId) REFERENCES dbo.Jurisdictions(id),
  CONSTRAINT FK_asset_register_mechanism FOREIGN KEY(protectionMechanismId) REFERENCES dbo.ProtectionMechanisms(id),
  CONSTRAINT CK_asset_register_type CHECK(assetType IN ('PBR','PATENT','OTHER')),
  CONSTRAINT CK_asset_register_association CHECK(
    (assetType='PBR' AND pbrApplicationId IS NOT NULL AND patentCaseId IS NULL) OR
    (assetType='PATENT' AND patentCaseId IS NOT NULL AND pbrApplicationId IS NULL) OR
    (assetType='OTHER' AND pbrApplicationId IS NULL AND patentCaseId IS NULL)
  )
);
GO

IF OBJECT_ID('dbo.documents','U') IS NULL
CREATE TABLE dbo.documents (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_documents PRIMARY KEY,
  disclosureId INT NULL,
  assessmentId INT NULL,
  patentCaseId INT NULL,
  uploadedBy INT NOT NULL,
  fileName NVARCHAR(255) NOT NULL,
  description NVARCHAR(2000) NULL,
  mimeType NVARCHAR(100) NOT NULL,
  fileSize INT NOT NULL,
  fileData VARBINARY(MAX) NULL,
  storagePath NVARCHAR(1000) NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_documents_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_documents_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id),
  CONSTRAINT FK_documents_assessment FOREIGN KEY(assessmentId) REFERENCES dbo.assessments(id),
  CONSTRAINT FK_documents_patent_case FOREIGN KEY(patentCaseId) REFERENCES dbo.patent_cases(id),
  CONSTRAINT FK_documents_user FOREIGN KEY(uploadedBy) REFERENCES dbo.users(id),
  CONSTRAINT CK_documents_parent CHECK((CASE WHEN disclosureId IS NULL THEN 0 ELSE 1 END + CASE WHEN assessmentId IS NULL THEN 0 ELSE 1 END + CASE WHEN patentCaseId IS NULL THEN 0 ELSE 1 END)=1),
  CONSTRAINT CK_documents_storage CHECK((fileData IS NOT NULL AND storagePath IS NULL) OR (fileData IS NULL AND storagePath IS NOT NULL)),
  CONSTRAINT CK_documents_size CHECK(fileSize > 0 AND fileSize <= 52428800)
);
GO

IF COL_LENGTH('dbo.documents','description') IS NULL
  ALTER TABLE dbo.documents ADD description NVARCHAR(2000) NULL;
GO

IF COL_LENGTH('dbo.patent_office_actions','documentId') IS NULL
  ALTER TABLE dbo.patent_office_actions ADD documentId INT NULL;
GO
IF NOT EXISTS(SELECT 1 FROM sys.foreign_keys WHERE parent_object_id=OBJECT_ID('dbo.patent_assessments') AND name='FK_patent_assessments_search_report_document')
  ALTER TABLE dbo.patent_assessments ADD CONSTRAINT FK_patent_assessments_search_report_document
    FOREIGN KEY(searchReportDocumentId) REFERENCES dbo.documents(id);
GO
IF NOT EXISTS(SELECT 1 FROM sys.foreign_keys WHERE parent_object_id=OBJECT_ID('dbo.patent_assessments') AND name='FK_patent_assessments_search_report_user')
  ALTER TABLE dbo.patent_assessments ADD CONSTRAINT FK_patent_assessments_search_report_user
    FOREIGN KEY(searchReportUploadedBy) REFERENCES dbo.users(id);
GO
IF NOT EXISTS(SELECT 1 FROM sys.foreign_keys WHERE parent_object_id=OBJECT_ID('dbo.patent_office_actions') AND name='FK_patent_oa_document')
  ALTER TABLE dbo.patent_office_actions ADD CONSTRAINT FK_patent_oa_document FOREIGN KEY(documentId) REFERENCES dbo.documents(id) ON DELETE SET NULL;
GO

IF OBJECT_ID('dbo.patent_specification_versions','U') IS NULL
CREATE TABLE dbo.patent_specification_versions (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patent_specification_versions PRIMARY KEY,
  patentCaseId INT NOT NULL,
  versionNumber INT NOT NULL,
  documentId INT NOT NULL,
  status NVARCHAR(30) NOT NULL CONSTRAINT DF_patent_spec_versions_status DEFAULT 'DRAFT',
  preparedBy INT NOT NULL,
  receivedAt DATETIME2(3) NOT NULL CONSTRAINT DF_patent_spec_versions_received DEFAULT SYSUTCDATETIME(),
  internalReviewBy INT NULL,
  internalReviewedAt DATETIME2(3) NULL,
  researcherReviewRequestedAt DATETIME2(3) NULL,
  researcherDecision NVARCHAR(30) NULL,
  researcherComments NVARCHAR(MAX) NULL,
  approvedBy INT NULL,
  approvedAt DATETIME2(3) NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_patent_spec_versions_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_patent_spec_version_case FOREIGN KEY(patentCaseId) REFERENCES dbo.patent_cases(id),
  CONSTRAINT FK_patent_spec_version_document FOREIGN KEY(documentId) REFERENCES dbo.documents(id),
  CONSTRAINT FK_patent_spec_version_preparer FOREIGN KEY(preparedBy) REFERENCES dbo.users(id),
  CONSTRAINT FK_patent_spec_version_reviewer FOREIGN KEY(internalReviewBy) REFERENCES dbo.users(id),
  CONSTRAINT FK_patent_spec_version_approver FOREIGN KEY(approvedBy) REFERENCES dbo.users(id),
  CONSTRAINT UQ_patent_specification_version UNIQUE(patentCaseId,versionNumber),
  CONSTRAINT CK_patent_spec_version_status CHECK(status IN ('DRAFT','INTERNAL_REVIEW','RESEARCHER_REVIEW','REVISIONS_REQUIRED','APPROVED','FILED')),
  CONSTRAINT CK_patent_spec_researcher_decision CHECK(researcherDecision IS NULL OR researcherDecision IN ('APPROVED','REVISIONS_REQUIRED'))
);
GO

IF OBJECT_ID('dbo.patent_office_action_decisions','U') IS NULL
CREATE TABLE dbo.patent_office_action_decisions (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patent_office_action_decisions PRIMARY KEY,
  officeActionId INT NOT NULL,
  decision NVARCHAR(20) NOT NULL,
  comments NVARCHAR(MAX) NULL,
  responseInstructions NVARCHAR(MAX) NULL,
  decidedBy INT NOT NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_patent_oa_decisions_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_patent_oa_decision_action FOREIGN KEY(officeActionId) REFERENCES dbo.patent_office_actions(id) ON DELETE CASCADE,
  CONSTRAINT FK_patent_oa_decision_user FOREIGN KEY(decidedBy) REFERENCES dbo.users(id),
  CONSTRAINT CK_patent_oa_decision CHECK(decision IN ('PROCEED','ABANDON','ACCEPTANCE'))
);
GO

IF OBJECT_ID('dbo.notifications','U') IS NULL
CREATE TABLE dbo.notifications (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_notifications PRIMARY KEY,
  recipientId INT NOT NULL,
  title NVARCHAR(250) NOT NULL,
  message NVARCHAR(MAX) NOT NULL,
  resourceType NVARCHAR(50) NULL,
  resourceId INT NULL,
  isRead BIT NOT NULL CONSTRAINT DF_notifications_read DEFAULT 0,
  readAt DATETIME2(3) NULL,
  archivedAt DATETIME2(3) NULL,
  restoredAt DATETIME2(3) NULL,
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_notifications_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_notifications_user FOREIGN KEY(recipientId) REFERENCES dbo.users(id) ON DELETE CASCADE
);
GO

IF OBJECT_ID('dbo.notification_email_outbox','U') IS NULL
CREATE TABLE dbo.notification_email_outbox (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_notification_email_outbox PRIMARY KEY,
  notificationId INT NOT NULL CONSTRAINT UQ_notification_email_outbox_notification UNIQUE,
  status NVARCHAR(20) NOT NULL CONSTRAINT DF_notification_email_status DEFAULT 'PENDING',
  attempts INT NOT NULL CONSTRAINT DF_notification_email_attempts DEFAULT 0,
  nextAttemptAt DATETIME2(3) NOT NULL CONSTRAINT DF_notification_email_next DEFAULT SYSUTCDATETIME(),
  leaseUntil DATETIME2(3) NULL,
  leaseToken UNIQUEIDENTIFIER NULL,
  sentAt DATETIME2(3) NULL,
  lastError NVARCHAR(500) NULL,
  CONSTRAINT FK_notification_email_notification FOREIGN KEY(notificationId) REFERENCES dbo.notifications(id) ON DELETE CASCADE,
  CONSTRAINT CK_notification_email_status CHECK(status IN ('PENDING','SENDING','SENT','FAILED'))
);
GO

IF OBJECT_ID('dbo.audit_events','U') IS NULL
CREATE TABLE dbo.audit_events (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_audit_events PRIMARY KEY,
  userId INT NOT NULL,
  action NVARCHAR(100) NOT NULL,
  resourceType NVARCHAR(50) NOT NULL,
  resourceId INT NULL,
  detailsJson NVARCHAR(MAX) NOT NULL CONSTRAINT DF_audit_details DEFAULT '{}',
  createdAt DATETIME2(3) NOT NULL CONSTRAINT DF_audit_created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_audit_user FOREIGN KEY(userId) REFERENCES dbo.users(id)
);
GO

IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.disclosures') AND name='IX_disclosures_status_created')
  CREATE INDEX IX_disclosures_status_created ON dbo.disclosures(status,createdAt DESC);
GO
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.notifications') AND name='IX_notifications_recipient_created')
  CREATE INDEX IX_notifications_recipient_created ON dbo.notifications(recipientId,createdAt DESC);
GO
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.audit_events') AND name='IX_audit_events_created')
  CREATE INDEX IX_audit_events_created ON dbo.audit_events(createdAt DESC);
GO
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.pbrs') AND name='UX_pbrs_assessment')
  CREATE UNIQUE INDEX UX_pbrs_assessment ON dbo.pbrs(assessmentId) WHERE assessmentId IS NOT NULL;
GO
