"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.addBusinessDays = addBusinessDays;
exports.assignmentNotification = assignmentNotification;
exports.roleRecipients = roleRecipients;
const config_1 = require("../config");
const pool_1 = require("../db/pool");
function addBusinessDays(start, count) {
    const date = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    while (count > 0) {
        date.setUTCDate(date.getUTCDate() + 1);
        if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6)
            count--;
    }
    return new Date(date.getTime() - 2 * 60 * 60 * 1000);
}
async function assignmentNotification(transaction, recipients, title, message, disclosureId) {
    for (const recipient of [...new Set(recipients)]) {
        await new pool_1.sql.Request(transaction).input("recipient", pool_1.sql.Int, recipient).input("title", pool_1.sql.NVarChar(250), title)
            .input("message", pool_1.sql.NVarChar(pool_1.sql.MAX), message).input("id", pool_1.sql.Int, disclosureId)
            .input("email", pool_1.sql.Bit, config_1.config.SMTP_ENABLED).query(`
        INSERT dbo.notifications(recipientId,title,message,resourceType,resourceId)
        VALUES(@recipient,@title,@message,'disclosure',@id);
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
