SET XACT_ABORT ON;

IF DB_NAME() NOT IN ('arc_ip_portal_reworked', 'arc_ip_correction_test_0649f6d2ed93')
  THROW 50000, 'Unexpected destination database.', 1;

BEGIN TRY
  BEGIN TRANSACTION;

  IF OBJECT_ID('dbo.legacy_ip_assets', 'U') IS NOT NULL
     OR OBJECT_ID('dbo.legacy_asset_replacement_archive', 'U') IS NOT NULL
     OR OBJECT_ID('dbo.legacy_asset_import', 'U') IS NOT NULL
    THROW 50000, 'Legacy import tables already exist; do not repeat this migration.', 1;

  DECLARE @sourceJson NVARCHAR(MAX);
  SELECT @sourceJson = (
    SELECT * FROM [arc_ip_legacy_import_20261121_0259].dbo.ip_records WITH (TABLOCKX, HOLDLOCK)
    ORDER BY ip_record_id FOR JSON PATH, INCLUDE_NULL_VALUES
  );
  IF CONVERT(VARCHAR(64), HASHBYTES('SHA2_256', @sourceJson), 2) <> @sourceFingerprint
    THROW 50000, 'Staged asset data changed since verification.', 1;
  IF (SELECT COUNT_BIG(*) FROM [arc_ip_legacy_import_20261121_0259].dbo.ip_records) <> 922
    THROW 50000, 'Staged asset count is not 922.', 1;

  DECLARE @assetCount BIGINT;
  SELECT @assetCount = COUNT_BIG(*) FROM dbo.asset_register WITH (TABLOCKX, HOLDLOCK);
  IF @assetCount <> 2
     OR NOT EXISTS (SELECT 1 FROM dbo.asset_register WHERE id=@assetId1)
     OR NOT EXISTS (SELECT 1 FROM dbo.asset_register WHERE id=@assetId2)
     OR @assetId1=@assetId2
    THROW 50000, 'Existing asset records differ from the approved replacement.', 1;

  SELECT * INTO dbo.legacy_ip_assets
  FROM [arc_ip_legacy_import_20261121_0259].dbo.ip_records;
  ALTER TABLE dbo.legacy_ip_assets ADD CONSTRAINT PK_legacy_ip_assets PRIMARY KEY (ip_record_id);

  DECLARE @importJson NVARCHAR(MAX);
  SELECT @importJson = (SELECT * FROM dbo.legacy_ip_assets ORDER BY ip_record_id FOR JSON PATH, INCLUDE_NULL_VALUES);
  IF (SELECT COUNT_BIG(*) FROM dbo.legacy_ip_assets) <> 922
     OR CONVERT(VARCHAR(64), HASHBYTES('SHA2_256', @importJson), 2) <> @sourceFingerprint
    THROW 50000, 'Imported assets do not match the staged records.', 1;

  SELECT * INTO dbo.legacy_asset_replacement_archive FROM dbo.asset_register;
  DELETE FROM dbo.asset_register WHERE id IN (@assetId1, @assetId2);
  IF @@ROWCOUNT <> 2 OR EXISTS (SELECT 1 FROM dbo.asset_register)
    THROW 50000, 'Existing asset replacement did not match the approved scope.', 1;

  CREATE TABLE dbo.legacy_asset_import (
    id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_legacy_asset_import PRIMARY KEY,
    sourceDatabase NVARCHAR(128) NOT NULL,
    sourceFileSha256 CHAR(64) NOT NULL,
    sourceAssetsSha256 CHAR(64) NOT NULL,
    importedCount INT NOT NULL,
    archivedCount INT NOT NULL,
    importedAt DATETIME2(3) NOT NULL CONSTRAINT DF_legacy_asset_import_time DEFAULT SYSUTCDATETIME()
  );
  INSERT dbo.legacy_asset_import(sourceDatabase,sourceFileSha256,sourceAssetsSha256,importedCount,archivedCount)
  VALUES('arc_ip_legacy_import_20261121_0259',@sourceFileHash,@sourceFingerprint,922,2);

  COMMIT TRANSACTION;
  SELECT 922 AS importedCount, 2 AS archivedCount;
END TRY
BEGIN CATCH
  IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
