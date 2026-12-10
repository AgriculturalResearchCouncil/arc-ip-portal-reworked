PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  arcSubject TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  displayName TEXT NOT NULL,
  firstName TEXT,
  lastName TEXT,
  department TEXT,
  title TEXT,
  isActive INTEGER NOT NULL DEFAULT 1 CHECK(isActive IN (0,1)),
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS Roles (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS UserRoles (
  userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  roleId INTEGER NOT NULL REFERENCES Roles(id),
  assignedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  assignedBy INTEGER REFERENCES users(id),
  PRIMARY KEY(userId,roleId)
);
CREATE TABLE IF NOT EXISTS Campuses (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  province TEXT,
  isActive INTEGER NOT NULL DEFAULT 1 CHECK(isActive IN (0,1))
);
CREATE TABLE IF NOT EXISTS ProtectionMechanisms (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  isActive INTEGER NOT NULL DEFAULT 1 CHECK(isActive IN (0,1))
);
CREATE TABLE IF NOT EXISTS countries (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  isoCode TEXT,
  name TEXT NOT NULL,
  region TEXT,
  isActive INTEGER NOT NULL DEFAULT 1 CHECK(isActive IN (0,1))
);
CREATE TABLE IF NOT EXISTS Jurisdictions (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  countryId INTEGER REFERENCES countries(id),
  isActive INTEGER NOT NULL DEFAULT 1 CHECK(isActive IN (0,1))
);
CREATE TABLE IF NOT EXISTS disclosures (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  abstract TEXT NOT NULL DEFAULT '',
  description TEXT,
  disclosureDate TEXT,
  campusId INTEGER REFERENCES Campuses(id),
  seniorResearchManagerId INTEGER REFERENCES users(id),
  projectName TEXT,
  projectCode TEXT,
  broadDescription TEXT,
  summaryNewIP TEXT,
  campusName TEXT,
  seniorResearchManagerName TEXT,
  declarationDate TEXT,
  declarationPlace TEXT,
  declarationConfirmed INTEGER NOT NULL DEFAULT 0 CHECK(declarationConfirmed IN (0,1)),
  technicalDetailsJson TEXT CHECK(technicalDetailsJson IS NULL OR json_valid(technicalDetailsJson)),
  requestedProtectionMechanismId INTEGER REFERENCES ProtectionMechanisms(id),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','CLOSED')),
  createdBy INTEGER NOT NULL REFERENCES users(id),
  submittedAt TEXT,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS ip_officer_assignment_settings (
  userId INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  isAvailable INTEGER NOT NULL DEFAULT 1 CHECK(isAvailable IN (0,1)),
  capacity REAL NOT NULL DEFAULT 1 CHECK(capacity > 0),
  maxActiveWorkload REAL CHECK(maxActiveWorkload IS NULL OR maxActiveWorkload > 0),
  updatedBy INTEGER REFERENCES users(id),
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS disclosure_officer_assignments (
  disclosureId INTEGER PRIMARY KEY REFERENCES disclosures(id),
  officerId INTEGER NOT NULL REFERENCES users(id),
  assignmentMethod TEXT NOT NULL CHECK(assignmentMethod IN ('AUTOMATIC','MANUAL','MANUAL_REASSIGNMENT')),
  assignedBy INTEGER REFERENCES users(id),
  assignedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reassignmentReason TEXT,
  algorithmVersion TEXT,
  workloadSnapshotJson TEXT CHECK(workloadSnapshotJson IS NULL OR json_valid(workloadSnapshotJson))
);
CREATE TABLE IF NOT EXISTS disclosure_assignment_history (
  id INTEGER PRIMARY KEY,
  disclosureId INTEGER NOT NULL REFERENCES disclosures(id),
  previousOfficerId INTEGER REFERENCES users(id),
  newOfficerId INTEGER NOT NULL REFERENCES users(id),
  assignmentMethod TEXT NOT NULL CHECK(assignmentMethod IN ('AUTOMATIC','MANUAL','MANUAL_REASSIGNMENT')),
  assignedBy INTEGER REFERENCES users(id),
  assignedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reassignmentReason TEXT,
  algorithmVersion TEXT,
  workloadSnapshotJson TEXT CHECK(workloadSnapshotJson IS NULL OR json_valid(workloadSnapshotJson))
);
CREATE INDEX IF NOT EXISTS IX_disclosure_assignment_history_disclosure
  ON disclosure_assignment_history(disclosureId,assignedAt DESC,id DESC);
CREATE TABLE IF NOT EXISTS disclosure_inventors (
  id INTEGER PRIMARY KEY,
  disclosureId INTEGER NOT NULL REFERENCES disclosures(id) ON DELETE CASCADE,
  userId INTEGER REFERENCES users(id),
  fullName TEXT NOT NULL,
  campusCompany TEXT,
  idPassport TEXT,
  nationality TEXT,
  signatureData BLOB NOT NULL,
  signatureContentType TEXT NOT NULL DEFAULT 'image/png',
  contribution REAL NOT NULL CHECK(contribution BETWEEN 0 AND 100),
  signedAt TEXT NOT NULL,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS disclosure_external_parties (
  id INTEGER PRIMARY KEY,
  disclosureId INTEGER NOT NULL REFERENCES disclosures(id) ON DELETE CASCADE,
  fullName TEXT NOT NULL,
  company TEXT,
  capacity TEXT,
  idPassport TEXT,
  nationality TEXT,
  contribution REAL NOT NULL DEFAULT 0 CHECK(contribution BETWEEN 0 AND 100),
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS assessments (
  id INTEGER PRIMARY KEY,
  disclosureId INTEGER NOT NULL REFERENCES disclosures(id),
  assessorId INTEGER NOT NULL REFERENCES users(id),
  protectionMechanismId INTEGER REFERENCES ProtectionMechanisms(id),
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  seniorSignedBy INTEGER REFERENCES users(id),
  seniorSignedAt TEXT,
  decision TEXT,
  decisionComments TEXT,
  submittedAt TEXT,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS disclosure_screenings (
  disclosureId INTEGER PRIMARY KEY REFERENCES disclosures(id),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','COMPLETE')),
  selectedProtectionMechanismId INTEGER REFERENCES ProtectionMechanisms(id),
  comments TEXT,
  protectionMechanismChangeReason TEXT,
  screenedBy INTEGER REFERENCES users(id),
  screenedAt TEXT,
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS assessment_comments (
  id INTEGER PRIMARY KEY,
  assessmentId INTEGER NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  windowKey TEXT NOT NULL,
  comment TEXT NOT NULL,
  commentedBy INTEGER NOT NULL REFERENCES users(id),
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS pbrs (
  id INTEGER PRIMARY KEY,
  disclosureId INTEGER NOT NULL REFERENCES disclosures(id),
  assessmentId INTEGER REFERENCES assessments(id),
  createdBy INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'DRAFT',
  closedBy INTEGER REFERENCES users(id),
  closedAt TEXT,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS pbr_assessments (
  id INTEGER PRIMARY KEY,
  pbrId INTEGER NOT NULL REFERENCES pbrs(id) ON DELETE CASCADE,
  assessmentId INTEGER UNIQUE REFERENCES assessments(id),
  assessorId INTEGER NOT NULL REFERENCES users(id),
  selectionMask INTEGER NOT NULL CHECK(selectionMask BETWEEN 0 AND 15),
  comments TEXT,
  varietyOverview TEXT,
  innovationNovelty TEXT,
  commercialPotential TEXT,
  strategicAlignment TEXT,
  ownershipConfirmation TEXT,
  collaboratorRights TEXT,
  fundingAgreements TEXT,
  conclusion TEXT,
  isClarity INTEGER CHECK(isClarity IN (0,1)),
  isUniformity INTEGER CHECK(isUniformity IN (0,1)),
  isStability INTEGER CHECK(isStability IN (0,1)),
  isNovelty INTEGER CHECK(isNovelty IN (0,1)),
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS pbr_strategies (
  id INTEGER PRIMARY KEY,
  pbrId INTEGER NOT NULL REFERENCES pbrs(id) ON DELETE CASCADE,
  strategy TEXT NOT NULL,
  strategyJson TEXT CHECK(strategyJson IS NULL OR json_valid(strategyJson)),
  selected INTEGER NOT NULL DEFAULT 1 CHECK(selected IN (0,1)),
  rationale TEXT,
  createdBy INTEGER REFERENCES users(id),
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS pbr_country_selections (
  id INTEGER PRIMARY KEY,
  pbrId INTEGER NOT NULL REFERENCES pbrs(id) ON DELETE CASCADE,
  countryId INTEGER NOT NULL REFERENCES countries(id),
  selectedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(pbrId,countryId)
);
CREATE TABLE IF NOT EXISTS pbr_applications (
  id INTEGER PRIMARY KEY,
  pbrId INTEGER NOT NULL REFERENCES pbrs(id),
  jurisdictionId INTEGER REFERENCES Jurisdictions(id),
  applicationNumber TEXT,
  filedAt TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  formDataJson TEXT CHECK(formDataJson IS NULL OR json_valid(formDataJson)),
  submittedBy INTEGER REFERENCES users(id),
  submittedAt TEXT,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS patent_assessments (
  id INTEGER PRIMARY KEY,
  assessmentId INTEGER NOT NULL UNIQUE REFERENCES assessments(id) ON DELETE CASCADE,
  priorArtJson TEXT CHECK(priorArtJson IS NULL OR json_valid(priorArtJson)),
  freedomToOperateAssessment TEXT,
  freedomToOperateComments TEXT,
  searchReportDocumentId INTEGER REFERENCES documents(id),
  searchReportVisibleToDiscloser INTEGER NOT NULL DEFAULT 0 CHECK(searchReportVisibleToDiscloser IN (0,1)),
  searchReportComments TEXT,
  searchReportUploadedBy INTEGER REFERENCES users(id),
  searchReportUploadedAt TEXT,
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS patent_assessment_recommendations (
  id INTEGER PRIMARY KEY,
  assessmentId INTEGER NOT NULL REFERENCES assessments(id),
  recommendation TEXT NOT NULL CHECK(recommendation IN ('PROCEED','MORE_INFORMATION_REQUIRED','REJECT')),
  comments TEXT NOT NULL,
  informationRequired TEXT,
  lawFirmName TEXT,
  attorneyName TEXT,
  attorneyEmail TEXT,
  attorneyTelephone TEXT,
  createdBy INTEGER NOT NULL REFERENCES users(id),
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS IX_patent_assessment_recommendations_assessment
  ON patent_assessment_recommendations(assessmentId,createdAt,id);
CREATE TABLE IF NOT EXISTS patent_strategies (
  id INTEGER PRIMARY KEY,
  assessmentId INTEGER NOT NULL REFERENCES assessments(id),
  strategyJson TEXT NOT NULL CHECK(json_valid(strategyJson)),
  createdBy INTEGER NOT NULL REFERENCES users(id),
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS patent_cases (
  id INTEGER PRIMARY KEY,
  parentCaseId INTEGER REFERENCES patent_cases(id),
  disclosureId INTEGER NOT NULL REFERENCES disclosures(id),
  assessmentId INTEGER REFERENCES assessments(id),
  pbrApplicationId INTEGER REFERENCES pbr_applications(id),
  strategyId INTEGER REFERENCES patent_strategies(id),
  attorneyUserId INTEGER REFERENCES users(id),
  reviewDecision TEXT,
  reviewComments TEXT,
  reviewedBy INTEGER REFERENCES users(id),
  reviewedAt TEXT,
  title TEXT NOT NULL,
  caseType TEXT NOT NULL CHECK(caseType IN ('PROVISIONAL','PCT','NATIONAL')),
  phase TEXT NOT NULL CHECK(phase IN ('PROVISIONAL','PCT','NATIONAL')),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','FILED','OFFICE_ACTION','GRANTED','CLOSED')),
  applicationNumber TEXT,
  filingDate TEXT,
  priorityDate TEXT,
  jurisdictionId INTEGER REFERENCES Jurisdictions(id),
  createdBy INTEGER NOT NULL REFERENCES users(id),
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS patent_case_countries (
  id INTEGER PRIMARY KEY,
  patentCaseId INTEGER NOT NULL REFERENCES patent_cases(id) ON DELETE CASCADE,
  countryId INTEGER NOT NULL REFERENCES countries(id),
  UNIQUE(patentCaseId,countryId)
);
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY,
  disclosureId INTEGER REFERENCES disclosures(id),
  assessmentId INTEGER REFERENCES assessments(id),
  patentCaseId INTEGER REFERENCES patent_cases(id),
  uploadedBy INTEGER NOT NULL REFERENCES users(id),
  fileName TEXT NOT NULL,
  description TEXT CHECK(description IS NULL OR length(description) <= 2000),
  mimeType TEXT NOT NULL,
  fileSize INTEGER NOT NULL CHECK(fileSize BETWEEN 1 AND 52428800),
  fileData BLOB,
  storagePath TEXT,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((disclosureId IS NOT NULL)+(assessmentId IS NOT NULL)+(patentCaseId IS NOT NULL)=1),
  CHECK((fileData IS NOT NULL AND storagePath IS NULL) OR (fileData IS NULL AND storagePath IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS patent_office_actions (
  id INTEGER PRIMARY KEY,
  patentCaseId INTEGER NOT NULL REFERENCES patent_cases(id) ON DELETE CASCADE,
  dueDate TEXT NOT NULL,
  description TEXT NOT NULL,
  response TEXT,
  respondedAt TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN',
  documentId INTEGER REFERENCES documents(id) ON DELETE SET NULL,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS patent_specification_versions (
  id INTEGER PRIMARY KEY,
  patentCaseId INTEGER NOT NULL REFERENCES patent_cases(id),
  versionNumber INTEGER NOT NULL,
  documentId INTEGER NOT NULL REFERENCES documents(id),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','INTERNAL_REVIEW','RESEARCHER_REVIEW','REVISIONS_REQUIRED','APPROVED','FILED')),
  preparedBy INTEGER NOT NULL REFERENCES users(id),
  receivedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  internalReviewBy INTEGER REFERENCES users(id),
  internalReviewedAt TEXT,
  researcherReviewRequestedAt TEXT,
  researcherDecision TEXT CHECK(researcherDecision IS NULL OR researcherDecision IN ('APPROVED','REVISIONS_REQUIRED')),
  researcherComments TEXT,
  approvedBy INTEGER REFERENCES users(id),
  approvedAt TEXT,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(patentCaseId,versionNumber)
);
CREATE TABLE IF NOT EXISTS patent_office_action_decisions (
  id INTEGER PRIMARY KEY,
  officeActionId INTEGER NOT NULL REFERENCES patent_office_actions(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK(decision IN ('PROCEED','ABANDON','ACCEPTANCE')),
  comments TEXT,
  responseInstructions TEXT,
  decidedBy INTEGER NOT NULL REFERENCES users(id),
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS patent_grants (
  id INTEGER PRIMARY KEY,
  patentCaseId INTEGER NOT NULL UNIQUE REFERENCES patent_cases(id) ON DELETE CASCADE,
  grantNumber TEXT,
  grantedAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS patent_renewals (
  id INTEGER PRIMARY KEY,
  patentCaseId INTEGER NOT NULL REFERENCES patent_cases(id) ON DELETE CASCADE,
  renewalYear INTEGER NOT NULL,
  paidAt TEXT,
  fee REAL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  instructedAt TEXT,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(patentCaseId,renewalYear)
);
CREATE TABLE IF NOT EXISTS asset_register (
  id INTEGER PRIMARY KEY,
  disclosureId INTEGER NOT NULL REFERENCES disclosures(id),
  pbrApplicationId INTEGER REFERENCES pbr_applications(id),
  patentCaseId INTEGER REFERENCES patent_cases(id),
  jurisdictionId INTEGER REFERENCES Jurisdictions(id),
  protectionMechanismId INTEGER REFERENCES ProtectionMechanisms(id),
  assetType TEXT NOT NULL CHECK(assetType IN ('PBR','PATENT','OTHER')),
  assetName TEXT NOT NULL,
  assetNumber TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  filedAt TEXT,
  grantedAt TEXT,
  expiryDate TEXT,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((assetType='PBR' AND pbrApplicationId IS NOT NULL AND patentCaseId IS NULL) OR
        (assetType='PATENT' AND patentCaseId IS NOT NULL AND pbrApplicationId IS NULL) OR
        (assetType='OTHER' AND pbrApplicationId IS NULL AND patentCaseId IS NULL))
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  recipientId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  resourceType TEXT,
  resourceId INTEGER,
  isRead INTEGER NOT NULL DEFAULT 0 CHECK(isRead IN (0,1)),
  readAt TEXT,
  archivedAt TEXT,
  restoredAt TEXT,
  eventKey TEXT,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS UX_notifications_recipient_event
  ON notifications(recipientId,eventKey) WHERE eventKey IS NOT NULL;
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY,
  userId INTEGER NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  resourceType TEXT NOT NULL,
  resourceId INTEGER,
  detailsJson TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(detailsJson)),
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO Roles(name) VALUES
  ('USER'),('MANAGER_IP'),('IP_OFFICER'),('SENIOR_MANAGER'),('PATENT_ATTORNEY'),('ADMIN');
INSERT OR IGNORE INTO ProtectionMechanisms(code,name,description) VALUES
  ('PATENT','Patent','Protection for inventions and technical processes'),
  ('PBR','Plant Breeders Rights','Protection for new plant varieties'),
  ('TRADEMARK','Trademark','Protection for distinctive names and marks'),
  ('COPYRIGHT','Copyright','Protection for original works'),
  ('REGISTERED_DESIGN','Registered Design','Protection for product designs');
