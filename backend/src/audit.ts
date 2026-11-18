import { query } from "./db/query";
import type { AuthenticatedUser } from "./types";

export async function auditMutation(
  user: AuthenticatedUser,
  action: string,
  resourceType: string,
  resourceId: number | null,
  details: Record<string, unknown> = {}
): Promise<void> {
  await query(
    "INSERT dbo.audit_events (userId,action,resourceType,resourceId,detailsJson) VALUES (@userId,@action,@resourceType,@resourceId,@details)",
    (request) => request
      .input("userId", user.id)
      .input("action", action)
      .input("resourceType", resourceType)
      .input("resourceId", resourceId)
      .input("details", JSON.stringify(details))
  );
}
