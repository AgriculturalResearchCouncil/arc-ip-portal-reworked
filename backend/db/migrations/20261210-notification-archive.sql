IF COL_LENGTH('dbo.notifications','archivedAt') IS NULL
  ALTER TABLE dbo.notifications ADD archivedAt DATETIME2(3) NULL;
GO

IF COL_LENGTH('dbo.notifications','restoredAt') IS NULL
  ALTER TABLE dbo.notifications ADD restoredAt DATETIME2(3) NULL;
GO
