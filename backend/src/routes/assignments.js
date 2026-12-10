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
const config_1 = require("../config");
const router = (0, express_1.Router)();
router.use((0, middleware_1.requireRoles)("MANAGER_IP", "SENIOR_MANAGER", "ADMIN"));
router.get("/", (0, asyncHandler_1.asyncHandler)(async (_req, res) => {
    const result = await (0, query_1.query)(`SELECT a.disclosureId,d.title,d.status,a.managerId,m.displayName AS managerName,
    a.assignedAt,a.acceptedAt,a.cycleStartedAt,a.nextReminderAt,a.escalatedAt,
    oa.officerId,o.displayName AS officerName,oa.assignmentMethod AS officerAssignmentMethod,oa.assignedAt AS officerAssignedAt
    FROM dbo.disclosure_assignments a JOIN dbo.disclosures d ON d.id=a.disclosureId
    LEFT JOIN dbo.users m ON m.id=a.managerId
    LEFT JOIN dbo.disclosure_officer_assignments oa ON oa.disclosureId=d.id
    LEFT JOIN dbo.users o ON o.id=oa.officerId ORDER BY a.acceptedAt, a.cycleStartedAt`);
    const managers = await (0, query_1.query)(`SELECT DISTINCT u.id,u.displayName,u.email FROM dbo.users u
    JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
    WHERE u.isActive=1 AND r.name='MANAGER_IP' ORDER BY u.displayName`);
    const officers = await (0, query_1.query)(`SELECT u.id,u.displayName,s.capacity,s.maxActiveWorkload,
    COALESCE(s.isAvailable,1) AS isAvailable,COALESCE(w.activeWorkload,0) AS activeWorkload,
    CAST(COALESCE(w.activeWorkload,0) AS FLOAT)/COALESCE(s.capacity,1) AS normalizedWorkload
    FROM dbo.users u JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
    LEFT JOIN dbo.ip_officer_assignment_settings s ON s.userId=u.id
    OUTER APPLY (SELECT COUNT(*) AS activeWorkload FROM dbo.disclosure_officer_assignments oa
      JOIN dbo.disclosures d ON d.id=oa.disclosureId
      WHERE oa.officerId=u.id AND d.status IN ('SUBMITTED','UNDER_REVIEW','APPROVED')) w
    WHERE u.isActive=1 AND r.name='IP_OFFICER' ORDER BY u.displayName`);
    res.json({ assignments: result.recordset, managers: managers.recordset, officers: officers.recordset,
        automaticAssignmentEnabled: config_1.config.AUTO_DISCLOSURE_ASSIGNMENT_ENABLED });
}));
router.get("/:id/history", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const result = await (0, query_1.query)(`SELECT h.id,h.previousOfficerId,previous.displayName AS previousOfficerName,
    h.newOfficerId,newOfficer.displayName AS newOfficerName,h.assignmentMethod,h.assignedBy,actor.displayName AS assignedByName,
    h.assignedAt,h.reassignmentReason,h.algorithmVersion,h.workloadSnapshotJson
    FROM dbo.disclosure_assignment_history h
    LEFT JOIN dbo.users previous ON previous.id=h.previousOfficerId
    JOIN dbo.users newOfficer ON newOfficer.id=h.newOfficerId
    LEFT JOIN dbo.users actor ON actor.id=h.assignedBy
    WHERE h.disclosureId=@id ORDER BY h.assignedAt DESC,h.id DESC`, (request) => request.input("id", pool_1.sql.Int, id));
    const managerHistory = await (0, query_1.query)(`SELECT a.id,a.action,a.createdAt AS occurredAt,
    a.userId AS actorId,actor.displayName AS actorName,
    target.managerId,manager.displayName AS managerName
    FROM dbo.audit_events a
    LEFT JOIN dbo.users actor ON actor.id=a.userId
    CROSS APPLY (SELECT CASE WHEN a.action='disclosure.assignment.accept' THEN a.userId
      ELSE TRY_CONVERT(INT,JSON_VALUE(CASE WHEN ISJSON(a.detailsJson)=1 THEN a.detailsJson ELSE '{}' END,'$.managerId'))
      END AS managerId) target
    LEFT JOIN dbo.users manager ON manager.id=target.managerId
    WHERE a.resourceType='disclosure' AND a.resourceId=@id
      AND a.action IN ('disclosure.assignment.update','disclosure.assignment.accept')
    ORDER BY a.createdAt DESC,a.id DESC`, (request) => request.input("id", pool_1.sql.Int, id));
    res.json({ history: result.recordset, managerHistory: managerHistory.recordset });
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
router.put("/:id/officer", (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const body = (0, validation_1.parseBody)(zod_1.z.object({
        officerId: validation_1.idSchema,
        reason: zod_1.z.string().trim().max(2000).optional()
    }), req.body);
    const tx = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await tx.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const disclosure = await new pool_1.sql.Request(tx).input("id", pool_1.sql.Int, id)
            .query("SELECT id FROM dbo.disclosures WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
        if (!disclosure.recordset[0])
            throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
        const previous = await new pool_1.sql.Request(tx).input("id", pool_1.sql.Int, id)
            .query("SELECT officerId FROM dbo.disclosure_officer_assignments WITH (UPDLOCK,HOLDLOCK) WHERE disclosureId=@id");
        const assignment = await (0, assignment_1.assignDisclosureOfficer)(tx, id, req.user.id, body.officerId, body.reason);
        if (assignment.changed) {
            const managers = await (0, assignment_1.roleRecipients)(tx, "MANAGER_IP");
            const recipients = [body.officerId, ...managers, previous.recordset[0]?.officerId].filter(Boolean);
            const title = previous.recordset[0] ? "Disclosure officer reassigned" : "Disclosure officer manually assigned";
            await (0, assignment_1.assignmentNotification)(tx, recipients, title,
                `Disclosure #${id} ${previous.recordset[0] ? "has been reassigned" : "has been manually assigned"} to an IP officer. Please review the disclosure in the portal.`,
                id, `DISCLOSURE_OFFICER_ASSIGNMENT:${assignment.historyId}`);
        }
        await new pool_1.sql.Request(tx).input("actor", pool_1.sql.Int, req.user.id).input("id", pool_1.sql.Int, id)
            .input("details", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify({
                officerId: body.officerId, method: assignment.assignment?.assignmentMethod, reason: body.reason ?? null
            }))
            .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@actor,'disclosure.officer.assignment','disclosure',@id,@details)");
        await tx.commit();
        res.json({ assigned: assignment.changed, assignment: assignment.assignment });
    }
    catch (error) {
        await tx.rollback();
        throw error;
    }
}));
router.post("/:id/accept", (0, middleware_1.requireRoles)("MANAGER_IP"), (0, asyncHandler_1.asyncHandler)(async (req, res) => {
    const id = (0, validation_1.parseBody)(validation_1.idSchema, req.params.id);
    const tx = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await tx.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    let officerAssignment;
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
        if (config_1.config.AUTO_DISCLOSURE_ASSIGNMENT_ENABLED) {
            officerAssignment = await (0, assignment_1.assignDisclosureOfficer)(tx, id, req.user.id, null, null);
            if (officerAssignment.changed) {
                const managers = await (0, assignment_1.roleRecipients)(tx, "MANAGER_IP");
                await (0, assignment_1.assignmentNotification)(tx, [officerAssignment.assignment.officerId, ...managers],
                    "Disclosure officer assigned",
                    `Disclosure #${id} has been automatically assigned to an IP officer after manager review. Please review it in the portal.`,
                    id, `DISCLOSURE_OFFICER_ASSIGNMENT:${officerAssignment.historyId}`);
            }
            else if (!officerAssignment.assignment) {
                const disclosureCycle = await new pool_1.sql.Request(tx).input("id", pool_1.sql.Int, id)
                    .query("SELECT cycleStartedAt FROM dbo.disclosure_assignments WHERE disclosureId=@id");
                const eventKey = `DISCLOSURE_OFFICER_ASSIGNMENT_FAILED:${id}:${new Date(disclosureCycle.recordset[0].cycleStartedAt).toISOString()}`;
                const managers = await (0, assignment_1.roleRecipients)(tx, "MANAGER_IP");
                await (0, assignment_1.assignmentNotification)(tx, managers, "Disclosure officer assignment failed",
                    `No active IP officer has availability and capacity for disclosure #${id}. Please assign an officer manually.`,
                    id, eventKey);
            }
        }
        await new pool_1.sql.Request(tx).input("actor", pool_1.sql.Int, req.user.id).input("id", pool_1.sql.Int, id)
            .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId) VALUES(@actor,'disclosure.assignment.accept','disclosure',@id)");
        await tx.commit();
    }
    catch (error) {
        await tx.rollback();
        throw error;
    }
    res.json({ accepted: true, officerAssignment: officerAssignment?.assignment ?? null });
}));
exports.default = router;
