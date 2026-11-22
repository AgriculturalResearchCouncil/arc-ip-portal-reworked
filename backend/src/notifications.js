"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createNotification = createNotification;
exports.notifyUsers = notifyUsers;
exports.notifyRoles = notifyRoles;
exports.notifyPatentCase = notifyPatentCase;
const query_1 = require("./db/query");
const pool_1 = require("./db/pool");
const config_1 = require("./config");
async function createNotification(recipientId, title, message, resourceType, resourceId) {
    const result = await (0, query_1.query)(`SET XACT_ABORT ON;
     BEGIN TRANSACTION;
     INSERT dbo.notifications(recipientId,title,message,resourceType,resourceId)
     VALUES(@recipientId,@title,@message,@resourceType,@resourceId);
     DECLARE @notificationId INT = SCOPE_IDENTITY();
     IF @sendEmail=1 INSERT dbo.notification_email_outbox(notificationId) VALUES(@notificationId);
     COMMIT TRANSACTION;
     SELECT @notificationId AS id;`, (request) => request.input("recipientId", pool_1.sql.Int, recipientId)
        .input("title", pool_1.sql.NVarChar(250), title).input("message", pool_1.sql.NVarChar(pool_1.sql.MAX), message)
        .input("resourceType", pool_1.sql.NVarChar(50), resourceType).input("resourceId", pool_1.sql.Int, resourceId)
        .input("sendEmail", pool_1.sql.Bit, config_1.config.SMTP_ENABLED));
    return result.recordset[0].id;
}
async function notifyUsers(userIds, title, message, resourceType, resourceId) {
    const recipients = [...new Set(userIds.filter((id) => typeof id === "number" && id > 0))];
    for (const recipientId of recipients) {
        await createNotification(recipientId, title, message, resourceType, resourceId);
    }
}
async function notifyRoles(roles, title, message, resourceType, resourceId) {
    if (!roles.length)
        return;
    const parameters = roles.map((_role, index) => `@role${index}`).join(",");
    const recipients = await (0, query_1.query)(`SELECT DISTINCT u.id FROM dbo.users u
     JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
     WHERE u.isActive=1 AND r.name IN (${parameters})`, (request) => roles.reduce((bound, role, index) => bound.input(`role${index}`, pool_1.sql.NVarChar(30), role), request));
    await notifyUsers(recipients.recordset.map((row) => row.id), title, message, resourceType, resourceId);
}
async function notifyPatentCase(caseId, title, message, resourceType = "patent_case", resourceId = caseId) {
    const result = await (0, query_1.query)(`SELECT c.createdBy,c.attorneyUserId,d.createdBy AS disclosureOwner
     FROM dbo.patent_cases c JOIN dbo.disclosures d ON d.id=c.disclosureId WHERE c.id=@id`, (request) => request.input("id", pool_1.sql.Int, caseId));
    const caseInfo = result.recordset[0];
    if (!caseInfo)
        return;
    await notifyUsers([caseInfo.createdBy, caseInfo.attorneyUserId, caseInfo.disclosureOwner], title, message, resourceType, resourceId);
    await notifyRoles(["MANAGER_IP", "SENIOR_MANAGER"], title, message, resourceType, resourceId);
}
