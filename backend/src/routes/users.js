"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const asyncHandler_1 = require("../asyncHandler");
const optionalAdmin_1 = require("../auth/optionalAdmin");
const query_1 = require("../db/query");
const audit_1 = require("../audit");
const errors_1 = require("../errors");
const validation_1 = require("../validation");
const pool_1 = require("../db/pool");
const arcAuthClient_1 = require("../auth/arcAuthClient");
const router = (0, express_1.Router)();
const roleSchema = zod_1.z.enum(["USER", "MANAGER_IP", "IP_OFFICER", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN", "SUPER_ADMIN"]);
const rolesSchema = zod_1.z.array(roleSchema).min(1).max(7)
    .refine((roles) => new Set(roles).size === roles.length, "Roles must be unique")
    .refine((roles) => !roles.includes("SUPER_ADMIN") || roles.includes("ADMIN"), "Super administrators must also have the administrator role");
const userProjection = `u.id,u.email,u.displayName,u.isActive,u.createdAt,u.updatedAt,u.firstName,u.lastName,u.department,u.title,
  COALESCE(roleSet.roles,'') AS roleNames`;
const userJoins = `FROM dbo.users u OUTER APPLY (
  SELECT STRING_AGG(r.name,',') AS roles FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=u.id
) roleSet`;
function normalizeUser(row) {
    const { roleNames, ...user } = row;
    return { ...user, roles: typeof roleNames === "string" && roleNames ? roleNames.split(",") : [] };
}
async function assignRole(transaction, userId, role, assignedBy) {
    const roleRow = await new pool_1.sql.Request(transaction).input("name", pool_1.sql.NVarChar(30), role)
        .query("SELECT id FROM dbo.Roles WHERE name=@name");
    if (!roleRow.recordset[0])
        throw new errors_1.HttpError(500, "Role seed data is missing", "configuration_error");
    await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, userId).input("roleId", pool_1.sql.Int, roleRow.recordset[0].id)
        .input("assignedBy", pool_1.sql.Int, assignedBy)
        .query("IF NOT EXISTS(SELECT 1 FROM dbo.UserRoles WHERE userId=@userId AND roleId=@roleId) INSERT dbo.UserRoles(userId,roleId,assignedBy) VALUES(@userId,@roleId,@assignedBy)");
}
async function userRoles(userId) {
    const result = await (0, query_1.query)("SELECT r.name FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=@userId ORDER BY r.name", (request) => request.input("userId", pool_1.sql.Int, userId));
    return result.recordset.map((row) => row.name);
}
function requireSuperAdminForChange(actor, wasSuperAdmin, willBeSuperAdmin) {
    if (wasSuperAdmin !== willBeSuperAdmin && !actor.roles.includes("SUPER_ADMIN"))
        throw new errors_1.HttpError(403, "Only super administrators can change the super administrator role", "super_admin_required");
}
async function ensureActiveSuperAdminRemains(transaction, removingActiveSuperAdmin) {
    if (!removingActiveSuperAdmin)
        return;
    const active = await new pool_1.sql.Request(transaction).query(`SELECT COUNT(*) AS count FROM dbo.users u WITH (UPDLOCK,HOLDLOCK)
      JOIN dbo.UserRoles ur WITH (UPDLOCK,HOLDLOCK) ON ur.userId=u.id
      JOIN dbo.Roles r ON r.id=ur.roleId WHERE r.name='SUPER_ADMIN' AND u.isActive=1`);
    if (active.recordset[0].count <= 1)
        throw new errors_1.HttpError(409, "At least one active super administrator must remain", "last_super_admin");
}
router.get("/me", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    res.json({
        id: req.user.id, email: req.user.email, displayName: req.user.name,
        firstName: req.user.firstName ?? null, lastName: req.user.lastName ?? null,
        department: req.user.department ?? null, title: req.user.title ?? null, roles: req.user.roles
    });
}));
router.get("/directory/search", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const search = (0, validation_1.parseBody)(zod_1.z.string().trim().min(2).max(100), req.query.search);
    const authorization = req.header("authorization");
    if (!authorization)
        throw new errors_1.HttpError(401, "Bearer token required", "unauthorized");
    res.json(await arcAuthClient_1.arcAuthClient.searchUsers(search, authorization));
}));
router.get("/", optionalAdmin_1.requireAdmin, (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    const result = await (0, query_1.query)(`SELECT ${userProjection} ${userJoins}
    WHERE @search='' OR u.email LIKE @pattern OR u.displayName LIKE @pattern ORDER BY u.displayName`, (request) => request.input("search", pool_1.sql.NVarChar(100), search).input("pattern", pool_1.sql.NVarChar(102), `%${search}%`));
    res.json(result.recordset.map((row) => normalizeUser(row)));
}));
const createUser = (defaultRole) => (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        arcSubject: zod_1.z.string().trim().min(1).max(255),
        email: zod_1.z.string().email().max(320),
        displayName: zod_1.z.string().trim().min(1).max(200),
        firstName: zod_1.z.string().max(100).nullable().optional(),
        lastName: zod_1.z.string().max(100).nullable().optional(),
        department: zod_1.z.string().max(150).nullable().optional(),
        title: zod_1.z.string().max(150).nullable().optional(),
        role: roleSchema.optional(),
        roles: rolesSchema.optional()
    }), req.body);
    const assignedRoles = body.roles ?? [body.role ?? defaultRole];
    if (assignedRoles.includes("SUPER_ADMIN")) {
        requireSuperAdminForChange(req.user, false, true);
        if (!assignedRoles.includes("ADMIN"))
            assignedRoles.push("ADMIN");
    }
    if (defaultRole === "PATENT_ATTORNEY" && !assignedRoles.includes("PATENT_ATTORNEY"))
        assignedRoles.push("PATENT_ATTORNEY");
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    let userId;
    try {
        const inserted = await new pool_1.sql.Request(transaction)
            .input("subject", pool_1.sql.NVarChar(255), body.arcSubject)
            .input("email", pool_1.sql.NVarChar(320), body.email.toLowerCase())
            .input("name", pool_1.sql.NVarChar(200), body.displayName)
            .input("firstName", pool_1.sql.NVarChar(100), body.firstName ?? null)
            .input("lastName", pool_1.sql.NVarChar(100), body.lastName ?? null)
            .input("department", pool_1.sql.NVarChar(150), body.department ?? null)
            .input("title", pool_1.sql.NVarChar(150), body.title ?? null)
            .query("INSERT dbo.users(arcSubject,email,displayName,firstName,lastName,department,title) OUTPUT inserted.id VALUES(@subject,@email,@name,@firstName,@lastName,@department,@title)");
        userId = inserted.recordset[0].id;
        for (const role of assignedRoles)
            await assignRole(transaction, userId, role, req.user.id);
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "user.create", "user", userId, { roles: assignedRoles });
    const result = await (0, query_1.query)(`SELECT ${userProjection} ${userJoins} WHERE u.id=@id`, (request) => request.input("id", pool_1.sql.Int, userId));
    res.status(201).json({ user: normalizeUser(result.recordset[0]) });
});
router.post("/", optionalAdmin_1.requireAdmin, createUser("USER"));
router.post("/external-attorney", optionalAdmin_1.requireAdmin, createUser("PATENT_ATTORNEY"));
router.get("/external-attorney", optionalAdmin_1.requireAdmin, (0, asyncHandler_1.asyncHandler)(async (_req, res) => {
    const result = await (0, query_1.query)(`SELECT ${userProjection} ${userJoins}
    WHERE EXISTS(SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=u.id AND r.name='PATENT_ATTORNEY')
    ORDER BY u.displayName`);
    res.json(result.recordset.map((row) => normalizeUser(row)));
}));
router.get("/:id/ip-officer-settings", optionalAdmin_1.requireAdmin, (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT u.id AS userId,COALESCE(s.isAvailable,1) AS isAvailable,
    COALESCE(s.capacity,1) AS capacity,s.maxActiveWorkload
    FROM dbo.users u
    JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
    LEFT JOIN dbo.ip_officer_assignment_settings s ON s.userId=u.id
    WHERE u.id=@id AND r.name='IP_OFFICER'`, (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "IP officer not found", "not_found");
    res.json({ settings: result.recordset[0] });
}));
router.put("/:id/ip-officer-settings", optionalAdmin_1.requireAdmin, (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        isAvailable: zod_1.z.boolean().optional(),
        capacity: zod_1.z.number().positive().max(10000).optional(),
        maxActiveWorkload: zod_1.z.number().positive().max(100000).nullable().optional()
    }).refine((value) => Object.keys(value).length > 0), req.body);
    const officer = await (0, query_1.query)(`SELECT u.id FROM dbo.users u
    JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
    WHERE u.id=@id AND r.name='IP_OFFICER'`, (request) => request.input("id", pool_1.sql.Int, id));
    if (!officer.recordset[0])
        throw new errors_1.HttpError(404, "IP officer not found", "not_found");
    await (0, query_1.query)(`IF EXISTS(SELECT 1 FROM dbo.ip_officer_assignment_settings WHERE userId=@id)
      UPDATE dbo.ip_officer_assignment_settings SET
        isAvailable=COALESCE(@available,isAvailable),capacity=COALESCE(@capacity,capacity),
        maxActiveWorkload=CASE WHEN @maxSet=1 THEN @maxWorkload ELSE maxActiveWorkload END,
        updatedBy=@actor,updatedAt=SYSUTCDATETIME() WHERE userId=@id
    ELSE
      INSERT dbo.ip_officer_assignment_settings(userId,isAvailable,capacity,maxActiveWorkload,updatedBy)
      VALUES(@id,COALESCE(@available,1),COALESCE(@capacity,1),CASE WHEN @maxSet=1 THEN @maxWorkload ELSE NULL END,@actor)`,
    (request) => request.input("id", pool_1.sql.Int, id).input("available", pool_1.sql.Bit, body.isAvailable ?? null)
        .input("capacity", pool_1.sql.Decimal(9, 3), body.capacity ?? null)
        .input("maxSet", pool_1.sql.Bit, Object.prototype.hasOwnProperty.call(body, "maxActiveWorkload"))
        .input("maxWorkload", pool_1.sql.Decimal(9, 3), body.maxActiveWorkload ?? null)
        .input("actor", pool_1.sql.Int, req.user.id));
    await (0, audit_1.auditMutation)(req.user, "user.ip_officer_settings.update", "user", id, body);
    const updated = await (0, query_1.query)(`SELECT userId,isAvailable,capacity,maxActiveWorkload
    FROM dbo.ip_officer_assignment_settings WHERE userId=@id`, (request) => request.input("id", pool_1.sql.Int, id));
    res.json({ settings: updated.recordset[0] });
}));
router.get("/:id", optionalAdmin_1.requireAdmin, (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT ${userProjection} ${userJoins} WHERE u.id=@id`, (request) => request.input("id", pool_1.sql.Int, id));
    if (!result.recordset[0])
        throw new errors_1.HttpError(404, "User not found", "not_found");
    res.json({ user: normalizeUser(result.recordset[0]) });
}));
router.get("/:id/roles", optionalAdmin_1.requireAdmin, (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const roles = await userRoles(id);
    if (!roles.length) {
        const user = await (0, query_1.query)("SELECT 1 FROM dbo.users WHERE id=@id", (request) => request.input("id", pool_1.sql.Int, id));
        if (!user.recordset[0])
            throw new errors_1.HttpError(404, "User not found", "not_found");
    }
    res.json({ userId: id, roles });
}));
router.put("/:id/roles", optionalAdmin_1.requireAdmin, (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const { roles } = (0, validation_1.parseBody)(zod_1.z.object({ roles: rolesSchema }), req.body);
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const target = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("SELECT id,isActive FROM dbo.users WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
        if (!target.recordset[0])
            throw new errors_1.HttpError(404, "User not found", "not_found");
        const currentRoles = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("SELECT r.name FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=@id");
        const wasSuperAdmin = currentRoles.recordset.some((row) => row.name === "SUPER_ADMIN");
        requireSuperAdminForChange(req.user, wasSuperAdmin, roles.includes("SUPER_ADMIN"));
        await ensureActiveSuperAdminRemains(transaction, target.recordset[0].isActive && wasSuperAdmin && !roles.includes("SUPER_ADMIN"));
        const adminRole = await new pool_1.sql.Request(transaction).query("SELECT id FROM dbo.Roles WHERE name='ADMIN'");
        const hasAdminRole = roles.includes("ADMIN");
        if (!hasAdminRole && adminRole.recordset[0]) {
            const current = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).input("roleId", pool_1.sql.Int, adminRole.recordset[0].id)
                .query("SELECT 1 FROM dbo.UserRoles WHERE userId=@id AND roleId=@roleId");
            if (current.recordset[0]) {
                const admins = await new pool_1.sql.Request(transaction).input("roleId", pool_1.sql.Int, adminRole.recordset[0].id)
                    .query("SELECT COUNT(*) AS count FROM dbo.UserRoles ur JOIN dbo.users u ON u.id=ur.userId WHERE ur.roleId=@roleId AND u.isActive=1");
                if (admins.recordset[0].count <= 1)
                    throw new errors_1.HttpError(409, "At least one active administrator must remain", "workflow_conflict");
            }
        }
        await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).query("DELETE dbo.UserRoles WHERE userId=@id");
        for (const role of roles)
            await assignRole(transaction, id, role, req.user.id);
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "user.roles.replace", "user", id, { roles });
    res.json({ userId: id, roles });
}));
router.post("/:id/roles", optionalAdmin_1.requireAdmin, (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const { role } = (0, validation_1.parseBody)(zod_1.z.object({ role: roleSchema }), req.body);
    if (role === "SUPER_ADMIN")
        requireSuperAdminForChange(req.user, false, true);
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const user = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).query("SELECT id FROM dbo.users WHERE id=@id");
        if (!user.recordset[0])
            throw new errors_1.HttpError(404, "User not found", "not_found");
        if (role === "SUPER_ADMIN")
            await assignRole(transaction, id, "ADMIN", req.user.id);
        await assignRole(transaction, id, role, req.user.id);
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    const roles = await userRoles(id);
    await (0, audit_1.auditMutation)(req.user, "user.role.assign", "user", id, { role, roles });
    res.status(201).json({ userId: id, roles });
}));
router.delete("/:id/roles/:role", optionalAdmin_1.requireAdmin, (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const role = (0, validation_1.parseBody)(roleSchema, req.params.role);
    if (role === "SUPER_ADMIN")
        requireSuperAdminForChange(req.user, true, false);
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const target = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("SELECT id,isActive FROM dbo.users WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
        const current = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query("SELECT r.name FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=@id");
        const currentRoles = current.recordset.map((row) => row.name);
        if (!target.recordset[0] || !currentRoles.length)
            throw new errors_1.HttpError(404, "User or role assignment not found", "not_found");
        if (role === "ADMIN" && currentRoles.includes("SUPER_ADMIN"))
            throw new errors_1.HttpError(409, "Super administrators must also have the administrator role", "workflow_conflict");
        await ensureActiveSuperAdminRemains(transaction, role === "SUPER_ADMIN" && target.recordset[0].isActive && currentRoles.includes("SUPER_ADMIN"));
        if (currentRoles.length === 1)
            throw new errors_1.HttpError(409, "A user must retain at least one role", "workflow_conflict");
        if (role === "ADMIN" && target.recordset[0].isActive && currentRoles.includes("ADMIN")) {
            const admins = await new pool_1.sql.Request(transaction).query(`SELECT COUNT(*) AS count FROM dbo.users u WITH (UPDLOCK,HOLDLOCK)
      JOIN dbo.UserRoles ur WITH (UPDLOCK,HOLDLOCK) ON ur.userId=u.id
      JOIN dbo.Roles r ON r.id=ur.roleId WHERE r.name='ADMIN' AND u.isActive=1`);
            if (admins.recordset[0].count <= 1)
                throw new errors_1.HttpError(409, "At least one active administrator must remain", "workflow_conflict");
        }
        const result = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).input("role", pool_1.sql.NVarChar(30), role)
            .query("DELETE ur OUTPUT deleted.userId FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=@id AND r.name=@role");
        if (!result.recordset[0])
            throw new errors_1.HttpError(404, "Role assignment not found", "not_found");
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    const roles = await userRoles(id);
    await (0, audit_1.auditMutation)(req.user, "user.role.remove", "user", id, { role });
    res.json({ userId: id, roles });
}));
router.patch("/:id", optionalAdmin_1.requireAdmin, (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({ isActive: zod_1.z.boolean().optional(), roles: rolesSchema.optional() })
        .refine((value) => Object.keys(value).length > 0), req.body);
    if (id === req.user.id && body.isActive === false)
        throw new errors_1.HttpError(403, "Administrators cannot deactivate their own account", "self_deactivation_forbidden");
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const target = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .query(`SELECT u.id,u.isActive,CAST(CASE WHEN EXISTS(
      SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
      WHERE ur.userId=u.id AND r.name='ADMIN'
    ) THEN 1 ELSE 0 END AS bit) AS isAdmin,CAST(CASE WHEN EXISTS(
      SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
      WHERE ur.userId=u.id AND r.name='SUPER_ADMIN'
    ) THEN 1 ELSE 0 END AS bit) AS isSuperAdmin
    FROM dbo.users u WITH (UPDLOCK,HOLDLOCK) WHERE u.id=@id`);
        if (!target.recordset[0])
            throw new errors_1.HttpError(404, "User not found", "not_found");
        if (body.roles)
            requireSuperAdminForChange(req.user, !!target.recordset[0].isSuperAdmin, body.roles.includes("SUPER_ADMIN"));
        if (body.isActive === false && target.recordset[0].isSuperAdmin && !req.user.roles.includes("SUPER_ADMIN"))
            throw new errors_1.HttpError(403, "Only super administrators can deactivate a super administrator", "super_admin_required");
        await ensureActiveSuperAdminRemains(transaction, target.recordset[0].isActive && target.recordset[0].isSuperAdmin
            && (body.isActive === false || (body.roles && !body.roles.includes("SUPER_ADMIN"))));
        const removesActiveAdmin = target.recordset[0].isActive && target.recordset[0].isAdmin
            && (body.isActive === false || (body.roles && !body.roles.includes("ADMIN")));
        if (removesActiveAdmin) {
            const admins = await new pool_1.sql.Request(transaction).query(`SELECT COUNT(*) AS count FROM dbo.users u WITH (UPDLOCK,HOLDLOCK)
      JOIN dbo.UserRoles ur WITH (UPDLOCK,HOLDLOCK) ON ur.userId=u.id
      JOIN dbo.Roles r ON r.id=ur.roleId WHERE r.name='ADMIN' AND u.isActive=1`);
            if (admins.recordset[0].count <= 1)
                throw new errors_1.HttpError(409, "At least one active administrator must remain", "workflow_conflict");
        }
        await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id)
            .input("isActive", pool_1.sql.Bit, body.isActive ?? null)
            .query("UPDATE dbo.users SET isActive=COALESCE(@isActive,isActive),updatedAt=SYSUTCDATETIME() WHERE id=@id");
        if (body.roles) {
            await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, id).query("DELETE dbo.UserRoles WHERE userId=@id");
            for (const role of body.roles)
                await assignRole(transaction, id, role, req.user.id);
        }
        await transaction.commit();
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
    await (0, audit_1.auditMutation)(req.user, "user.admin.update", "user", id, { ...body, fieldsSubmitted: Object.keys(body) });
    const updated = await (0, query_1.query)(`SELECT ${userProjection} ${userJoins} WHERE u.id=@id`, (request) => request.input("id", pool_1.sql.Int, id));
    res.json({ user: normalizeUser(updated.recordset[0]) });
}));
exports.default = router;
