import { query } from "./db/query";
import { sql } from "./db/pool";
import type { UserRole } from "./types";
import { config } from "./config";

export async function createNotification(recipientId: number, title: string, message: string, resourceType: string | null, resourceId: number | null): Promise<number> {
  const result = await query<{ id: number }>(
    `SET XACT_ABORT ON;
     BEGIN TRANSACTION;
     INSERT dbo.notifications(recipientId,title,message,resourceType,resourceId)
     VALUES(@recipientId,@title,@message,@resourceType,@resourceId);
     DECLARE @notificationId INT = SCOPE_IDENTITY();
     IF @sendEmail=1 INSERT dbo.notification_email_outbox(notificationId) VALUES(@notificationId);
     COMMIT TRANSACTION;
     SELECT @notificationId AS id;`,
    (request) => request.input("recipientId", sql.Int, recipientId)
      .input("title", sql.NVarChar(250), title).input("message", sql.NVarChar(sql.MAX), message)
      .input("resourceType", sql.NVarChar(50), resourceType).input("resourceId", sql.Int, resourceId)
      .input("sendEmail", sql.Bit, config.SMTP_ENABLED));
  return result.recordset[0].id;
}

export async function notifyUsers(
  userIds: Array<number | null | undefined>,
  title: string,
  message: string,
  resourceType: string,
  resourceId: number
): Promise<void> {
  const recipients = [...new Set(userIds.filter((id): id is number => typeof id === "number" && id > 0))];
  for (const recipientId of recipients) {
    await createNotification(recipientId, title, message, resourceType, resourceId);
  }
}

export async function notifyRoles(
  roles: UserRole[],
  title: string,
  message: string,
  resourceType: string,
  resourceId: number
): Promise<void> {
  if (!roles.length) return;
  const parameters = roles.map((_role, index) => `@role${index}`).join(",");
  const recipients = await query<{ id: number }>(
    `SELECT DISTINCT u.id FROM dbo.users u
     JOIN dbo.UserRoles ur ON ur.userId=u.id JOIN dbo.Roles r ON r.id=ur.roleId
     WHERE u.isActive=1 AND r.name IN (${parameters})`,
    (request) => roles.reduce((bound, role, index) => bound.input(`role${index}`, sql.NVarChar(30), role), request)
  );
  await notifyUsers(recipients.recordset.map((row) => row.id), title, message, resourceType, resourceId);
}

export async function notifyPatentCase(
  caseId: number,
  title: string,
  message: string,
  resourceType = "patent_case",
  resourceId = caseId
): Promise<void> {
  const result = await query<{ createdBy: number; attorneyUserId: number | null; disclosureOwner: number }>(
    `SELECT c.createdBy,c.attorneyUserId,d.createdBy AS disclosureOwner
     FROM dbo.patent_cases c JOIN dbo.disclosures d ON d.id=c.disclosureId WHERE c.id=@id`,
    (request) => request.input("id", sql.Int, caseId)
  );
  const caseInfo = result.recordset[0];
  if (!caseInfo) return;
  await notifyUsers([caseInfo.createdBy, caseInfo.attorneyUserId, caseInfo.disclosureOwner], title, message, resourceType, resourceId);
  await notifyRoles(["MANAGER_IP", "SENIOR_MANAGER"], title, message, resourceType, resourceId);
}
