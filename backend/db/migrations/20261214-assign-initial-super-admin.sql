SET XACT_ABORT ON;
BEGIN TRANSACTION;

DECLARE @userId INT = (SELECT id FROM dbo.users WITH (UPDLOCK,HOLDLOCK)
  WHERE LOWER(LTRIM(RTRIM(email))) = 'ncubez@arc.agric.za' AND isActive = 1);
IF @userId IS NULL
  THROW 51000, 'The active initial super administrator account was not found. The user must sign in before this migration is run.', 1;

IF EXISTS (SELECT 1 FROM dbo.audit_events WITH (UPDLOCK,HOLDLOCK)
  WHERE action = 'auth.bootstrap.super_admin' AND resourceType = 'user' AND resourceId = @userId)
  THROW 51001, 'The initial super administrator migration has already been applied.', 1;

IF (SELECT COUNT(*) FROM dbo.Roles WHERE name IN ('ADMIN', 'SUPER_ADMIN')) <> 2
  THROW 51002, 'ADMIN and SUPER_ADMIN roles must be deployed before this migration.', 1;

INSERT dbo.UserRoles(userId, roleId)
SELECT @userId, r.id FROM dbo.Roles r
WHERE r.name IN ('ADMIN', 'SUPER_ADMIN')
  AND NOT EXISTS (SELECT 1 FROM dbo.UserRoles ur WITH (UPDLOCK,HOLDLOCK)
    WHERE ur.userId = @userId AND ur.roleId = r.id);

INSERT dbo.audit_events(userId, action, resourceType, resourceId, detailsJson)
VALUES (@userId, 'auth.bootstrap.super_admin', 'user', @userId,
  '{"roles":["ADMIN","SUPER_ADMIN"],"reason":"initial_super_admin_migration"}');

COMMIT TRANSACTION;
