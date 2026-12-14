"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.provisionIdentity = provisionIdentity;
const errors_1 = require("../errors");
const pool_1 = require("../db/pool");
const config_1 = require("../config");
const allowedRoles = new Set(["USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN", "SUPER_ADMIN"]);
async function assignRole(transaction, userId, role, assignedBy) {
    const result = await new pool_1.sql.Request(transaction).input("role", pool_1.sql.NVarChar(30), role)
        .query("SELECT id FROM dbo.Roles WITH (UPDLOCK,HOLDLOCK) WHERE name=@role");
    if (!result.recordset[0])
        throw new Error(`Missing seeded role: ${role}`);
    await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, userId).input("roleId", pool_1.sql.Int, result.recordset[0].id)
        .input("assignedBy", pool_1.sql.Int, assignedBy)
        .query("IF NOT EXISTS(SELECT 1 FROM dbo.UserRoles WITH (UPDLOCK,HOLDLOCK) WHERE userId=@userId AND roleId=@roleId) INSERT dbo.UserRoles(userId,roleId,assignedBy) VALUES(@userId,@roleId,@assignedBy)");
}
async function provisionIdentity(identity) {
    const pool = await (0, pool_1.getPool)();
    const transaction = new pool_1.sql.Transaction(pool);
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        await new pool_1.sql.Request(transaction).input("lockName", pool_1.sql.NVarChar, "arc-lnr-user-provisioning").query("DECLARE @lockResult int; EXEC @lockResult = sys.sp_getapplock @Resource=@lockName, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @lockResult < 0 THROW 51000, 'Could not acquire provisioning lock', 1;");
        const current = await new pool_1.sql.Request(transaction).input("subject", pool_1.sql.NVarChar(255), identity.subject).input("email", pool_1.sql.NVarChar(320), identity.email)
            .query("SELECT id,arcSubject,email,displayName,firstName,lastName,department,title,isActive FROM dbo.users WITH (UPDLOCK,HOLDLOCK) WHERE arcSubject=@subject OR email=@email");
        if (current.recordset.some((row) => row.arcSubject !== identity.subject)) {
            throw new errors_1.HttpError(403, "ARC identity conflicts with an existing user account", "identity_conflict");
        }
        let user = current.recordset[0];
        if (user && !user.isActive)
            throw new errors_1.HttpError(403, "User account is disabled", "user_disabled");
        if (user) {
            if (user.email !== identity.email || user.displayName !== identity.name || user.firstName !== identity.firstName ||
                user.lastName !== identity.lastName || user.department !== identity.department || user.title !== identity.title) {
                const updated = await new pool_1.sql.Request(transaction)
                    .input("subject", pool_1.sql.NVarChar(255), identity.subject)
                    .input("email", pool_1.sql.NVarChar(320), identity.email)
                    .input("displayName", pool_1.sql.NVarChar(200), identity.name)
                    .input("firstName", pool_1.sql.NVarChar(100), identity.firstName ?? null)
                    .input("lastName", pool_1.sql.NVarChar(100), identity.lastName ?? null)
                    .input("department", pool_1.sql.NVarChar(150), identity.department ?? null)
                    .input("title", pool_1.sql.NVarChar(150), identity.title ?? null)
                    .query("UPDATE dbo.users SET email=@email,displayName=@displayName,firstName=@firstName,lastName=@lastName,department=@department,title=@title,updatedAt=SYSUTCDATETIME() OUTPUT inserted.id,inserted.arcSubject,inserted.email,inserted.displayName,inserted.firstName,inserted.lastName,inserted.department,inserted.title,inserted.isActive WHERE arcSubject=@subject");
                user = updated.recordset[0];
                await new pool_1.sql.Request(transaction)
                    .input("userId", pool_1.sql.Int, user.id)
                    .input("details", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify({ email: identity.email }))
                    .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,'auth.identity.sync','user',@userId,@details)");
            }
        }
        else {
            const inserted = await new pool_1.sql.Request(transaction)
                .input("subject", pool_1.sql.NVarChar(255), identity.subject)
                .input("email", pool_1.sql.NVarChar(320), identity.email)
                .input("displayName", pool_1.sql.NVarChar(200), identity.name)
                .input("firstName", pool_1.sql.NVarChar(100), identity.firstName ?? null)
                .input("lastName", pool_1.sql.NVarChar(100), identity.lastName ?? null)
                .input("department", pool_1.sql.NVarChar(150), identity.department ?? null)
                .input("title", pool_1.sql.NVarChar(150), identity.title ?? null)
                .query("INSERT dbo.users(arcSubject,email,displayName,firstName,lastName,department,title,isActive) OUTPUT inserted.id,inserted.arcSubject,inserted.email,inserted.displayName,inserted.firstName,inserted.lastName,inserted.department,inserted.title,inserted.isActive VALUES(@subject,@email,@displayName,@firstName,@lastName,@department,@title,1)");
            user = inserted.recordset[0];
            await assignRole(transaction, user.id, "USER", null);
            await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, user.id)
                .input("details", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify({ roles: ["USER"] }))
                .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,'auth.identity.provision','user',@userId,@details)");
        }
        const currentRoles = await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, user.id)
            .query("SELECT r.name FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=@userId");
        if (!currentRoles.recordset.length) {
            await assignRole(transaction, user.id, "USER", null);
        }
        if (user.email.trim().toLowerCase() === config_1.config.BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase()) {
            await assignRole(transaction, user.id, "ADMIN", null);
        }
        const adminCount = await new pool_1.sql.Request(transaction).query("SELECT COUNT(DISTINCT u.id) AS count FROM dbo.users u JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId WHERE r.name='ADMIN' AND u.isActive=1");
        if (adminCount.recordset[0].count === 0) {
            await assignRole(transaction, user.id, "ADMIN", null);
            await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, user.id)
                .input("details", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify({ role: "ADMIN", reason: "first_authenticated_user" }))
                .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,'auth.bootstrap.admin','user',@userId,@details)");
        }
        const rolesResult = await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, user.id)
            .query("SELECT r.name FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=@userId ORDER BY r.name");
        const roles = rolesResult.recordset.map((row) => row.name).filter((role) => allowedRoles.has(role));
        await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, user.id)
            .input("subject", pool_1.sql.NVarChar(255), identity.subject)
            .query("UPDATE dbo.disclosure_inventors SET userId=@userId WHERE userId IS NULL AND arcUsername=@subject");
        await transaction.commit();
        return {
            ...identity, email: user.email, name: user.displayName,
            firstName: user.firstName, lastName: user.lastName, department: user.department, title: user.title,
            id: user.id, roles, isActive: user.isActive
        };
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
}
