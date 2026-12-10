SET XACT_ABORT ON;

IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE name='IP_OFFICER')
  INSERT dbo.Roles(name) VALUES('IP_OFFICER');
GO

IF OBJECT_ID('dbo.ip_officer_assignment_settings','U') IS NULL
CREATE TABLE dbo.ip_officer_assignment_settings (
  userId INT NOT NULL CONSTRAINT PK_ip_officer_assignment_settings PRIMARY KEY,
  isAvailable BIT NOT NULL CONSTRAINT DF_ip_officer_assignment_settings_available DEFAULT 1,
  capacity DECIMAL(9,3) NOT NULL CONSTRAINT DF_ip_officer_assignment_settings_capacity DEFAULT 1,
  maxActiveWorkload DECIMAL(9,3) NULL,
  updatedBy INT NULL,
  updatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_ip_officer_assignment_settings_updated DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_ip_officer_assignment_settings_user FOREIGN KEY(userId) REFERENCES dbo.users(id) ON DELETE CASCADE,
  CONSTRAINT FK_ip_officer_assignment_settings_updated_by FOREIGN KEY(updatedBy) REFERENCES dbo.users(id),
  CONSTRAINT CK_ip_officer_assignment_settings_capacity CHECK(capacity > 0),
  CONSTRAINT CK_ip_officer_assignment_settings_max_workload CHECK(maxActiveWorkload IS NULL OR maxActiveWorkload > 0)
);
GO

IF OBJECT_ID('dbo.disclosure_officer_assignments','U') IS NULL
CREATE TABLE dbo.disclosure_officer_assignments (
  disclosureId INT NOT NULL CONSTRAINT PK_disclosure_officer_assignments PRIMARY KEY,
  officerId INT NOT NULL,
  assignmentMethod NVARCHAR(30) NOT NULL,
  assignedBy INT NULL,
  assignedAt DATETIME2(3) NOT NULL CONSTRAINT DF_disclosure_officer_assignments_assigned DEFAULT SYSUTCDATETIME(),
  reassignmentReason NVARCHAR(2000) NULL,
  algorithmVersion NVARCHAR(50) NULL,
  workloadSnapshotJson NVARCHAR(MAX) NULL,
  CONSTRAINT FK_disclosure_officer_assignments_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id),
  CONSTRAINT FK_disclosure_officer_assignments_officer FOREIGN KEY(officerId) REFERENCES dbo.users(id),
  CONSTRAINT FK_disclosure_officer_assignments_assigner FOREIGN KEY(assignedBy) REFERENCES dbo.users(id),
  CONSTRAINT CK_disclosure_officer_assignments_method CHECK(assignmentMethod IN ('AUTOMATIC','MANUAL','MANUAL_REASSIGNMENT')),
  CONSTRAINT CK_disclosure_officer_assignments_snapshot CHECK(workloadSnapshotJson IS NULL OR ISJSON(workloadSnapshotJson)=1)
);
GO

IF OBJECT_ID('dbo.disclosure_assignment_history','U') IS NULL
CREATE TABLE dbo.disclosure_assignment_history (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_disclosure_assignment_history PRIMARY KEY,
  disclosureId INT NOT NULL,
  previousOfficerId INT NULL,
  newOfficerId INT NOT NULL,
  assignmentMethod NVARCHAR(30) NOT NULL,
  assignedBy INT NULL,
  assignedAt DATETIME2(3) NOT NULL CONSTRAINT DF_disclosure_assignment_history_assigned DEFAULT SYSUTCDATETIME(),
  reassignmentReason NVARCHAR(2000) NULL,
  algorithmVersion NVARCHAR(50) NULL,
  workloadSnapshotJson NVARCHAR(MAX) NULL,
  CONSTRAINT FK_disclosure_assignment_history_disclosure FOREIGN KEY(disclosureId) REFERENCES dbo.disclosures(id),
  CONSTRAINT FK_disclosure_assignment_history_previous_officer FOREIGN KEY(previousOfficerId) REFERENCES dbo.users(id),
  CONSTRAINT FK_disclosure_assignment_history_new_officer FOREIGN KEY(newOfficerId) REFERENCES dbo.users(id),
  CONSTRAINT FK_disclosure_assignment_history_assigner FOREIGN KEY(assignedBy) REFERENCES dbo.users(id),
  CONSTRAINT CK_disclosure_assignment_history_method CHECK(assignmentMethod IN ('AUTOMATIC','MANUAL','MANUAL_REASSIGNMENT')),
  CONSTRAINT CK_disclosure_assignment_history_snapshot CHECK(workloadSnapshotJson IS NULL OR ISJSON(workloadSnapshotJson)=1)
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.disclosure_assignment_history') AND name='IX_disclosure_assignment_history_disclosure')
  CREATE INDEX IX_disclosure_assignment_history_disclosure ON dbo.disclosure_assignment_history(disclosureId,assignedAt DESC,id DESC);
GO

IF COL_LENGTH('dbo.notifications','eventKey') IS NULL
  ALTER TABLE dbo.notifications ADD eventKey NVARCHAR(250) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.notifications') AND name='UX_notifications_recipient_event')
  CREATE UNIQUE INDEX UX_notifications_recipient_event ON dbo.notifications(recipientId,eventKey) WHERE eventKey IS NOT NULL;
GO
