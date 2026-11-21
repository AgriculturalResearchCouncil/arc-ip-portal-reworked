import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../asyncHandler";
import { requireAdmin } from "../auth/optionalAdmin";
import { query } from "../db/query";
import { auditMutation } from "../audit";
import { HttpError } from "../errors";
import { parseBody, idSchema } from "../validation";
import { getPool, sql } from "../db/pool";
import type { UserRole } from "../types";
import { arcAuthClient } from "../auth/arcAuthClient";

const router = Router();
const roleSchema = z.enum(["USER", "MANAGER_IP", "SENIOR_MANAGER", "PATENT_ATTORNEY", "ADMIN"]);
const rolesSchema = z.array(roleSchema).min(1).max(5).refine((roles) => new Set(roles).size === roles.length, "Roles must be unique");
const userProjection = `u.id,u.email,u.displayName,u.isActive,u.createdAt,u.updatedAt,u.firstName,u.lastName,u.department,u.title,
  COALESCE(roleSet.roles,'') AS roleNames`;
const userJoins = `FROM dbo.users u OUTER APPLY (
  SELECT STRING_AGG(r.name,',') AS roles FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=u.id
) roleSet`;

function normalizeUser(row: Record<string, unknown>) {
  const { roleNames, ...user } = row;
  return { ...user, roles: typeof roleNames === "string" && roleNames ? roleNames.split(",") : [] };
}

async function assignRole(transaction: sql.Transaction, userId: number, role: UserRole, assignedBy: number): Promise<void> {
  const roleRow = await new sql.Request(transaction).input("name", sql.NVarChar(30), role)
    .query<{ id: number }>("SELECT id FROM dbo.Roles WHERE name=@name");
  if (!roleRow.recordset[0]) throw new HttpError(500, "Role seed data is missing", "configuration_error");
  await new sql.Request(transaction).input("userId", sql.Int, userId).input("roleId", sql.Int, roleRow.recordset[0].id)
    .input("assignedBy", sql.Int, assignedBy)
    .query("IF NOT EXISTS(SELECT 1 FROM dbo.UserRoles WHERE userId=@userId AND roleId=@roleId) INSERT dbo.UserRoles(userId,roleId,assignedBy) VALUES(@userId,@roleId,@assignedBy)");
}

async function userRoles(userId: number): Promise<string[]> {
  const result = await query<{ name: string }>(
    "SELECT r.name FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=@userId ORDER BY r.name",
    (request) => request.input("userId", sql.Int, userId));
  return result.recordset.map((row) => row.name);
}

router.get("/me", asyncHandler(async (req, res) => {
  res.json({
    id: req.user!.id, email: req.user!.email, displayName: req.user!.name,
    firstName: req.user!.firstName ?? null, lastName: req.user!.lastName ?? null,
    department: req.user!.department ?? null, title: req.user!.title ?? null, roles: req.user!.roles
  });
}));

router.get("/directory/search", asyncHandler(async (req, res) => {
  const search = parseBody(z.string().trim().min(2).max(100), req.query.search);
  const authorization = req.header("authorization");
  if (!authorization) throw new HttpError(401, "Bearer token required", "unauthorized");
  res.json(await arcAuthClient.searchUsers(search, authorization));
}));

router.get("/", requireAdmin, asyncHandler(async (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
  const result = await query(`SELECT ${userProjection} ${userJoins}
    WHERE @search='' OR u.email LIKE @pattern OR u.displayName LIKE @pattern ORDER BY u.displayName`,
  (request) => request.input("search", sql.NVarChar(100), search).input("pattern", sql.NVarChar(102), `%${search}%`));
  res.json(result.recordset.map((row) => normalizeUser(row as Record<string, unknown>)));
}));

const createUser = (defaultRole: UserRole) => asyncHandler(async (req, res) => {
  const body = parseBody(z.object({
    arcSubject: z.string().trim().min(1).max(255),
    email: z.string().email().max(320),
    displayName: z.string().trim().min(1).max(200),
    firstName: z.string().max(100).nullable().optional(),
    lastName: z.string().max(100).nullable().optional(),
    department: z.string().max(150).nullable().optional(),
    title: z.string().max(150).nullable().optional(),
    role: roleSchema.optional(),
    roles: rolesSchema.optional()
  }), req.body);
  const assignedRoles: UserRole[] = body.roles ?? [body.role ?? defaultRole];
  if (defaultRole === "PATENT_ATTORNEY" && !assignedRoles.includes("PATENT_ATTORNEY")) assignedRoles.push("PATENT_ATTORNEY");
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  let userId: number;
  try {
    const inserted = await new sql.Request(transaction)
      .input("subject", sql.NVarChar(255), body.arcSubject)
      .input("email", sql.NVarChar(320), body.email.toLowerCase())
      .input("name", sql.NVarChar(200), body.displayName)
      .input("firstName", sql.NVarChar(100), body.firstName ?? null)
      .input("lastName", sql.NVarChar(100), body.lastName ?? null)
      .input("department", sql.NVarChar(150), body.department ?? null)
      .input("title", sql.NVarChar(150), body.title ?? null)
      .query<{ id: number }>(
        "INSERT dbo.users(arcSubject,email,displayName,firstName,lastName,department,title) OUTPUT inserted.id VALUES(@subject,@email,@name,@firstName,@lastName,@department,@title)"
      );
    userId = inserted.recordset[0].id;
    for (const role of assignedRoles) await assignRole(transaction, userId, role, req.user!.id);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  await auditMutation(req.user!, "user.create", "user", userId, { roles: assignedRoles });
  const result = await query(`SELECT ${userProjection} ${userJoins} WHERE u.id=@id`,
    (request) => request.input("id", sql.Int, userId));
  res.status(201).json({ user: normalizeUser(result.recordset[0] as Record<string, unknown>) });
});

router.post("/", requireAdmin, createUser("USER"));
router.post("/external-attorney", requireAdmin, createUser("PATENT_ATTORNEY"));

router.get("/external-attorney", requireAdmin, asyncHandler(async (_req, res) => {
  const result = await query(`SELECT ${userProjection} ${userJoins}
    WHERE EXISTS(SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=u.id AND r.name='PATENT_ATTORNEY')
    ORDER BY u.displayName`);
  res.json(result.recordset.map((row) => normalizeUser(row as Record<string, unknown>)));
}));

router.get("/:id", requireAdmin, asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const result = await query(`SELECT ${userProjection} ${userJoins} WHERE u.id=@id`,
    (request) => request.input("id", sql.Int, id));
  if (!result.recordset[0]) throw new HttpError(404, "User not found", "not_found");
  res.json({ user: normalizeUser(result.recordset[0] as Record<string, unknown>) });
}));

router.get("/:id/roles", requireAdmin, asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const roles = await userRoles(id);
  if (!roles.length) {
    const user = await query("SELECT 1 FROM dbo.users WHERE id=@id", (request) => request.input("id", sql.Int, id));
    if (!user.recordset[0]) throw new HttpError(404, "User not found", "not_found");
  }
  res.json({ userId: id, roles });
}));

router.put("/:id/roles", requireAdmin, asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const { roles } = parseBody(z.object({ roles: rolesSchema }), req.body);
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const target = await new sql.Request(transaction).input("id", sql.Int, id)
      .query("SELECT id FROM dbo.users WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
    if (!target.recordset[0]) throw new HttpError(404, "User not found", "not_found");
    const adminRole = await new sql.Request(transaction).query<{ id: number }>("SELECT id FROM dbo.Roles WHERE name='ADMIN'");
    const hasAdminRole = roles.includes("ADMIN");
    if (!hasAdminRole && adminRole.recordset[0]) {
      const current = await new sql.Request(transaction).input("id", sql.Int, id).input("roleId", sql.Int, adminRole.recordset[0].id)
        .query("SELECT 1 FROM dbo.UserRoles WHERE userId=@id AND roleId=@roleId");
      if (current.recordset[0]) {
        const admins = await new sql.Request(transaction).input("roleId", sql.Int, adminRole.recordset[0].id)
          .query<{ count: number }>("SELECT COUNT(*) AS count FROM dbo.UserRoles ur JOIN dbo.users u ON u.id=ur.userId WHERE ur.roleId=@roleId AND u.isActive=1");
        if (admins.recordset[0].count <= 1) throw new HttpError(409, "At least one active administrator must remain", "workflow_conflict");
      }
    }
    await new sql.Request(transaction).input("id", sql.Int, id).query("DELETE dbo.UserRoles WHERE userId=@id");
    for (const role of roles) await assignRole(transaction, id, role, req.user!.id);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  await auditMutation(req.user!, "user.roles.replace", "user", id, { roles });
  res.json({ userId: id, roles });
}));

router.post("/:id/roles", requireAdmin, asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const { role } = parseBody(z.object({ role: roleSchema }), req.body);
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const user = await new sql.Request(transaction).input("id", sql.Int, id).query("SELECT id FROM dbo.users WHERE id=@id");
    if (!user.recordset[0]) throw new HttpError(404, "User not found", "not_found");
    await assignRole(transaction, id, role, req.user!.id);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  const roles = await userRoles(id);
  await auditMutation(req.user!, "user.role.assign", "user", id, { role });
  res.status(201).json({ userId: id, roles });
}));

router.delete("/:id/roles/:role", requireAdmin, asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const role = parseBody(roleSchema, req.params.role);
  const currentRoles = await userRoles(id);
  if (!currentRoles.length) throw new HttpError(404, "User or role assignment not found", "not_found");
  if (currentRoles.length === 1) throw new HttpError(409, "A user must retain at least one role", "workflow_conflict");
  if (role === "ADMIN") {
    const admins = await query<{ count: number }>(
      "SELECT COUNT(*) AS count FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId JOIN dbo.users u ON u.id=ur.userId WHERE r.name='ADMIN' AND u.isActive=1");
    if (admins.recordset[0].count <= 1) throw new HttpError(409, "At least one active administrator must remain", "workflow_conflict");
  }
  const result = await query("DELETE ur OUTPUT deleted.userId FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId WHERE ur.userId=@id AND r.name=@role",
    (request) => request.input("id", sql.Int, id).input("role", sql.NVarChar(30), role));
  if (!result.recordset[0]) throw new HttpError(404, "Role assignment not found", "not_found");
  const roles = await userRoles(id);
  await auditMutation(req.user!, "user.role.remove", "user", id, { role });
  res.json({ userId: id, roles });
}));

router.patch("/:id", requireAdmin, asyncHandler(async (req, res) => {
  const id = parseBody(idSchema, req.params.id);
  const body = parseBody(z.object({ isActive: z.boolean().optional(), roles: rolesSchema.optional() })
    .refine((value) => Object.keys(value).length > 0), req.body);
  if (body.roles) {
    const currentRoles = await userRoles(id);
    if (currentRoles.includes("ADMIN") && !body.roles.includes("ADMIN")) {
      const admins = await query<{ count: number }>(
        "SELECT COUNT(*) AS count FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId JOIN dbo.users u ON u.id=ur.userId WHERE r.name='ADMIN' AND u.isActive=1");
      if (admins.recordset[0].count <= 1) throw new HttpError(409, "At least one active administrator must remain", "workflow_conflict");
    }
  }
  const result = await query("UPDATE dbo.users SET isActive=COALESCE(@isActive,isActive),updatedAt=SYSUTCDATETIME() OUTPUT inserted.id WHERE id=@id",
    (request) => request.input("id", sql.Int, id).input("isActive", sql.Bit, body.isActive ?? null));
  if (!result.recordset[0]) throw new HttpError(404, "User not found", "not_found");
  if (body.roles) {
    const roleTransaction = new sql.Transaction(await getPool());
    await roleTransaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      await new sql.Request(roleTransaction).input("id", sql.Int, id).query("DELETE dbo.UserRoles WHERE userId=@id");
      for (const role of body.roles) await assignRole(roleTransaction, id, role, req.user!.id);
      await roleTransaction.commit();
    } catch (error) {
      await roleTransaction.rollback();
      throw error;
    }
  }
  await auditMutation(req.user!, "user.admin.update", "user", id, { ...body, fieldsSubmitted: Object.keys(body) });
  const updated = await query(`SELECT ${userProjection} ${userJoins} WHERE u.id=@id`,
    (request) => request.input("id", sql.Int, id));
  res.json({ user: normalizeUser(updated.recordset[0] as Record<string, unknown>) });
}));

export default router;
