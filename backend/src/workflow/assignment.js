"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.addBusinessDays = addBusinessDays;
exports.assignmentNotification = assignmentNotification;
exports.roleRecipients = roleRecipients;
exports.assignDisclosureOfficer = assignDisclosureOfficer;
exports.eligibleOfficer = eligibleOfficer;
const config_1 = require("../config");
const pool_1 = require("../db/pool");
const errors_1 = require("../errors");
function addBusinessDays(start, count) {
    const date = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    while (count > 0) {
        date.setUTCDate(date.getUTCDate() + 1);
        if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6)
            count--;
    }
    return new Date(date.getTime() - 2 * 60 * 60 * 1000);
}
async function assignmentNotification(transaction, recipients, title, message, disclosureId, eventKey) {
    for (const recipient of [...new Set(recipients)]) {
        await new pool_1.sql.Request(transaction).input("recipient", pool_1.sql.Int, recipient).input("title", pool_1.sql.NVarChar(250), title)
            .input("message", pool_1.sql.NVarChar(pool_1.sql.MAX), message).input("id", pool_1.sql.Int, disclosureId)
            .input("email", pool_1.sql.Bit, config_1.config.SMTP_ENABLED)
            .input("eventKey", pool_1.sql.NVarChar(250), eventKey ?? null).query(`
        INSERT dbo.notifications(recipientId,title,message,resourceType,resourceId,eventKey)
        SELECT @recipient,@title,@message,'disclosure',@id,@eventKey
        WHERE @eventKey IS NULL OR NOT EXISTS(
          SELECT 1 FROM dbo.notifications WITH (UPDLOCK,HOLDLOCK)
          WHERE recipientId=@recipient AND eventKey=@eventKey);
        IF @@ROWCOUNT=0 RETURN;
        DECLARE @notificationId INT=SCOPE_IDENTITY();
        IF @email=1 INSERT dbo.notification_email_outbox(notificationId) VALUES(@notificationId);`);
    }
}
async function roleRecipients(transaction, role) {
    const result = await new pool_1.sql.Request(transaction).input("role", pool_1.sql.NVarChar(30), role).query(`
    SELECT DISTINCT u.id FROM dbo.users u JOIN dbo.UserRoles ur ON ur.userId=u.id
    JOIN dbo.Roles r ON r.id=ur.roleId WHERE u.isActive=1 AND r.name=@role`);
    return result.recordset.map((item) => item.id);
}

async function eligibleOfficer(transaction, officerId) {
    const result = await new pool_1.sql.Request(transaction).input("officer", pool_1.sql.Int, officerId).query(`
    SELECT u.id,s.maxActiveWorkload,COALESCE(activeWorkload.total,0) AS activeWorkload
    FROM dbo.users u
    JOIN dbo.UserRoles ur ON ur.userId=u.id
    JOIN dbo.Roles r ON r.id=ur.roleId
    LEFT JOIN dbo.ip_officer_assignment_settings s ON s.userId=u.id
    OUTER APPLY (
      SELECT COUNT(*) AS total
      FROM dbo.disclosure_officer_assignments a
      JOIN dbo.disclosures d ON d.id=a.disclosureId
      WHERE a.officerId=u.id AND d.status IN ('SUBMITTED','UNDER_REVIEW','APPROVED')
    ) activeWorkload
    WHERE u.id=@officer AND u.isActive=1 AND r.name='IP_OFFICER'
      AND COALESCE(s.isAvailable,1)=1`);
    return result.recordset[0] ?? null;
}

async function assignDisclosureOfficer(transaction, disclosureId, assignedBy, requestedOfficerId, reason) {
    const lock = await new pool_1.sql.Request(transaction).input("resource", pool_1.sql.NVarChar(255), "arc-ip-disclosure-officer-assignment")
        .query(`DECLARE @result INT;
      EXEC @result=sys.sp_getapplock @Resource=@resource,@LockMode='Exclusive',
        @LockOwner='Transaction',@LockTimeout=10000;
      SELECT @result AS result`);
    if (lock.recordset[0].result < 0)
        throw new errors_1.HttpError(409, "Officer assignment is busy; retry the request", "workflow_conflict");

    const current = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, disclosureId)
        .query("SELECT officerId,assignmentMethod FROM dbo.disclosure_officer_assignments WITH (UPDLOCK,HOLDLOCK) WHERE disclosureId=@id");
    if (!requestedOfficerId && current.recordset[0]) {
        return { changed: false, assignment: current.recordset[0], historyId: null };
    }
    if (requestedOfficerId && current.recordset[0]?.officerId === requestedOfficerId) {
        return { changed: false, assignment: current.recordset[0], historyId: null };
    }

    let candidates;
    let selected;
    let method;
    let workloadSnapshotJson = null;
    if (requestedOfficerId) {
        const officer = await eligibleOfficer(transaction, requestedOfficerId);
        if (!officer)
            throw new errors_1.HttpError(422, "Select an active, available IP officer", "validation_error");
        if (officer.maxActiveWorkload !== null && officer.maxActiveWorkload !== undefined
            && Number(officer.activeWorkload) + 1 > Number(officer.maxActiveWorkload))
            throw new errors_1.HttpError(409, "This IP officer has reached the configured active workload limit", "workflow_conflict");
        selected = requestedOfficerId;
        method = current.recordset[0] ? "MANUAL_REASSIGNMENT" : "MANUAL";
    }
    else {
        const workload = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, disclosureId).query(`
      SELECT u.id,COALESCE(s.capacity,1) AS capacity,s.maxActiveWorkload,
        COALESCE(activeWorkload.total,0) AS activeWorkload,automaticHistory.lastAutomaticAssignment
      FROM dbo.users u
      JOIN dbo.UserRoles ur ON ur.userId=u.id
      JOIN dbo.Roles r ON r.id=ur.roleId
      LEFT JOIN dbo.ip_officer_assignment_settings s ON s.userId=u.id
      OUTER APPLY (
        SELECT COUNT(*) AS total
        FROM dbo.disclosure_officer_assignments a
        JOIN dbo.disclosures d ON d.id=a.disclosureId
        WHERE a.officerId=u.id AND a.disclosureId<>@id
          AND d.status IN ('SUBMITTED','UNDER_REVIEW','APPROVED')
      ) activeWorkload
      OUTER APPLY (
        SELECT MAX(h.assignedAt) AS lastAutomaticAssignment
        FROM dbo.disclosure_assignment_history h
        WHERE h.newOfficerId=u.id AND h.assignmentMethod='AUTOMATIC'
      ) automaticHistory
      WHERE u.isActive=1 AND r.name='IP_OFFICER' AND COALESCE(s.isAvailable,1)=1`);
        candidates = workload.recordset.map((row) => ({
            ...row,
            activeWorkload: Number(row.activeWorkload),
            capacity: Number(row.capacity),
            normalizedWorkload: Number(row.activeWorkload) / Number(row.capacity)
        })).filter((row) => row.capacity > 0
            && (row.maxActiveWorkload === null || Number(row.activeWorkload) + 1 <= Number(row.maxActiveWorkload)));
        candidates.sort((a, b) => {
            const workloadOrder = a.normalizedWorkload - b.normalizedWorkload;
            if (workloadOrder)
                return workloadOrder;
            const aLast = a.lastAutomaticAssignment ? new Date(a.lastAutomaticAssignment).getTime() : Number.NEGATIVE_INFINITY;
            const bLast = b.lastAutomaticAssignment ? new Date(b.lastAutomaticAssignment).getTime() : Number.NEGATIVE_INFINITY;
            if (aLast !== bLast)
                return aLast - bLast;
            return a.id - b.id;
        });
        if (!candidates.length)
            return { changed: false, assignment: null, historyId: null };
        selected = candidates[0].id;
        method = "AUTOMATIC";
        workloadSnapshotJson = JSON.stringify(candidates.map(({ id, activeWorkload, capacity, maxActiveWorkload, normalizedWorkload }) => ({
            officerId: id, activeWorkload, capacity, maxActiveWorkload, normalizedWorkload
        })));
    }

    const updated = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, disclosureId)
        .input("officer", pool_1.sql.Int, selected).input("method", pool_1.sql.NVarChar(30), method)
        .input("actor", pool_1.sql.Int, method === "AUTOMATIC" ? null : assignedBy)
        .input("reason", pool_1.sql.NVarChar(2000), reason ?? null)
        .input("algorithm", pool_1.sql.NVarChar(50), method === "AUTOMATIC" ? "weighted-capacity-v1" : null)
        .input("snapshot", pool_1.sql.NVarChar(pool_1.sql.MAX), workloadSnapshotJson)
        .input("previous", pool_1.sql.Int, current.recordset[0]?.officerId ?? null)
        .query(`
      DECLARE @now DATETIME2(3)=SYSUTCDATETIME();
      INSERT dbo.disclosure_assignment_history(
        disclosureId,previousOfficerId,newOfficerId,assignmentMethod,assignedBy,assignedAt,
        reassignmentReason,algorithmVersion,workloadSnapshotJson
      ) VALUES(@id,@previous,@officer,@method,@actor,@now,@reason,@algorithm,@snapshot);
      DECLARE @historyId INT=SCOPE_IDENTITY();
      IF EXISTS(SELECT 1 FROM dbo.disclosure_officer_assignments WHERE disclosureId=@id)
        UPDATE dbo.disclosure_officer_assignments SET officerId=@officer,assignmentMethod=@method,
          assignedBy=@actor,assignedAt=@now,reassignmentReason=@reason,algorithmVersion=@algorithm,
          workloadSnapshotJson=@snapshot WHERE disclosureId=@id;
      ELSE
        INSERT dbo.disclosure_officer_assignments(
          disclosureId,officerId,assignmentMethod,assignedBy,assignedAt,reassignmentReason,algorithmVersion,workloadSnapshotJson
        ) VALUES(@id,@officer,@method,@actor,@now,@reason,@algorithm,@snapshot);
      SELECT @historyId AS historyId,@officer AS officerId,@method AS assignmentMethod,@now AS assignedAt`);
    return { changed: true, assignment: updated.recordset[0], historyId: updated.recordset[0].historyId };
}
