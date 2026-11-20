import { config } from "../config";
import { sql } from "../db/pool";

export function addBusinessDays(start: Date, count: number): Date {
  const date = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  while (count > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) count--;
  }
  return new Date(date.getTime() - 2 * 60 * 60 * 1000);
}

export async function assignmentNotification(
  transaction: sql.Transaction, recipients: number[], title: string, message: string, disclosureId: number
): Promise<void> {
  for (const recipient of [...new Set(recipients)]) {
    await new sql.Request(transaction).input("recipient", sql.Int, recipient).input("title", sql.NVarChar(250), title)
      .input("message", sql.NVarChar(sql.MAX), message).input("id", sql.Int, disclosureId)
      .input("email", sql.Bit, config.SMTP_ENABLED).query(`
        INSERT dbo.notifications(recipientId,title,message,resourceType,resourceId)
        VALUES(@recipient,@title,@message,'disclosure',@id);
        DECLARE @notificationId INT=SCOPE_IDENTITY();
        IF @email=1 INSERT dbo.notification_email_outbox(notificationId) VALUES(@notificationId);`);
  }
}

export async function roleRecipients(transaction: sql.Transaction, role: string): Promise<number[]> {
  const result = await new sql.Request(transaction).input("role", sql.NVarChar(30), role).query<{ id: number }>(`
    SELECT DISTINCT u.id FROM dbo.users u JOIN dbo.UserRoles ur ON ur.userId=u.id
    JOIN dbo.Roles r ON r.id=ur.roleId WHERE u.isActive=1 AND r.name=@role`);
  return result.recordset.map((item) => item.id);
}
