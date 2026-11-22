"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const middleware_1 = require("../auth/middleware");
const asyncHandler_1 = require("../asyncHandler");
const pool_1 = require("../db/pool");
const query_1 = require("../db/query");
const errors_1 = require("../errors");
const validation_1 = require("../validation");
const assignment_1 = require("../workflow/assignment");
const router = (0, express_1.Router)();
router.use((0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"));
router.get("/", (0, asyncHandler_1.asyncHandler)(async (_req, res) => {
    const result = await (0, query_1.query)(`SELECT a.disclosureId,d.title,d.status,a.managerId,m.displayName AS managerName,
    a.assignedAt,a.acceptedAt,a.cycleStartedAt,a.nextReminderAt,a.escalatedAt
    FROM dbo.disclosure_assignments a JOIN dbo.disclosures d ON d.id=a.disclosureId
    LEFT JOIN dbo.users m ON m.id=a.managerId ORDER BY a.acceptedAt, a.cycleStartedAt`);
    const managers = await (0, query_1.query)(`SELECT DISTINCT u.id,u.displayName,u.email FROM dbo.users u
    JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
    WHERE u.isActive=1 AND r.name='MANAGER_IP' ORDER BY u.displayName`);
    res.json({ assignments: result.recordset, managers: managers.recordset });
}));
router.put("/:id", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const { managerId } = (0, validation_1.parseBody)(zod_1.z.object({ managerId: validation_1.idSchema }), req.body);
    const tx = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await tx.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const current = await new pool_1.sql.Request(tx).input("id", pool_1.sql.Int, id).query(`
      SELECT a.managerId FROM dbo.disclosure_assignments a WITH (UPDLOCK,HOLDLOCK)
      WHERE a.disclosureId=@id`);
        if (!current.recordset[0])
            throw new errors_1.HttpError(404, "Assignment not found", "not_found");
        if (current.recordset[0].managerId === managerId)
            throw new errors_1.HttpError(409, "This manager is already assigned", "workflow_conflict");
        const manager = await new pool_1.sql.Request(tx).input("manager", pool_1.sql.Int, managerId).query(`
      SELECT u.id FROM dbo.users u JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
      WHERE u.id=@manager AND u.isActive=1 AND r.name='MANAGER_IP'`);
        if (!manager.recordset[0])
            throw new errors_1.HttpError(422, "Select an active IP manager", "validation_error");
        const now = new Date();
        await new pool_1.sql.Request(tx).input("id", pool_1.sql.Int, id).input("manager", pool_1.sql.Int, managerId)
            .input("actor", pool_1.sql.Int, req.user.id).input("now", pool_1.sql.DateTime2, now)
            .input("reminder", pool_1.sql.DateTime2, (0, assignment_1.addBusinessDays)(now, 2)).input("escalate", pool_1.sql.DateTime2, (0, assignment_1.addBusinessDays)(now, 5))
            .query(`UPDATE dbo.disclosure_assignments SET managerId=@manager,assignedBy=@actor,assignedAt=@now,
        acceptedAt=NULL,cycleStartedAt=@now,nextReminderAt=@reminder,escalateAt=@escalate,escalatedAt=NULL WHERE disclosureId=@id`);
        await (0, assignment_1.assignmentNotification)(tx, [managerId], "Disclosure assigned", `Disclosure ${id} is assigned to you for acceptance.`, id);
        await new pool_1.sql.Request(tx).input("actor", pool_1.sql.Int, req.user.id).input("id", pool_1.sql.Int, id)
            .input("details", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify({ managerId }))
            .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@actor,'disclosure.assignment.update','disclosure',@id,@details)");
        await tx.commit();
    }
    catch (error) {
        await tx.rollback();
        throw error;
    }
    res.json({ assigned: true });
}));
router.post("/:id/accept", (0, middleware_1.requireRoles)("MANAGER_IP"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const tx = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await tx.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const result = await new pool_1.sql.Request(tx).input("id", pool_1.sql.Int, id).input("user", pool_1.sql.Int, req.user.id).query(`
      SELECT d.createdBy,u.displayName,u.email,u.phone FROM dbo.disclosure_assignments a WITH (UPDLOCK,HOLDLOCK)
      JOIN dbo.disclosures d ON d.id=a.disclosureId
      JOIN dbo.users u ON u.id=a.managerId AND u.isActive=1
      WHERE a.disclosureId=@id AND a.managerId=@user AND a.acceptedAt IS NULL
        AND EXISTS (SELECT 1 FROM dbo.UserRoles ur JOIN dbo.Roles r ON r.id=ur.roleId
          WHERE ur.userId=u.id AND r.name='MANAGER_IP')`);
        if (!result.recordset[0])
            throw new errors_1.HttpError(409, "This disclosure is not awaiting your acceptance", "workflow_conflict");
        await new pool_1.sql.Request(tx).input("id", pool_1.sql.Int, id).query("UPDATE dbo.disclosure_assignments SET acceptedAt=SYSUTCDATETIME() WHERE disclosureId=@id");
        await (0, assignment_1.assignmentNotification)(tx, [result.recordset[0].createdBy], "Disclosure assignment accepted", `An IP manager accepted disclosure ${id}.\nManager: ${result.recordset[0].displayName}\nEmail: ${result.recordset[0].email}\nPhone: ${result.recordset[0].phone?.trim() || "Not available"}`, id);
        await new pool_1.sql.Request(tx).input("actor", pool_1.sql.Int, req.user.id).input("id", pool_1.sql.Int, id)
            .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId) VALUES(@actor,'disclosure.assignment.accept','disclosure',@id)");
        await tx.commit();
    }
    catch (error) {
        await tx.rollback();
        throw error;
    }
    res.json({ accepted: true });
}));
exports.default = router;
