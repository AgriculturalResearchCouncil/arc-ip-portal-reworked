interface EmailNotification {
  title: string;
  resourceType: string | null;
  resourceId: number | null;
}

export interface DisclosureCreatorContact {
  displayName: string;
  email: string;
}

export function notificationEmail(notification: EmailNotification, portalBaseUrl?: string, creator?: DisclosureCreatorContact): { subject: string; text: string } {
  const { title, resourceType, resourceId } = notification;
  let action = "You have a new notification in the ARC IP Portal. Sign in to view the details.";
  let path = "/notifications";
  if (Number.isSafeInteger(resourceId) && resourceId !== null && resourceId > 0) {
    if (title === "Disclosure submitted" && resourceType === "disclosure") {
      if (!creator?.displayName?.trim() || !creator.email?.trim()) {
        throw new Error("Disclosure creator contact information is unavailable");
      }
      action = `Disclosure #${resourceId} is ready for IP management review. Sign in to review the disclosure and start the appropriate assessment.\n\nCreator: ${creator.displayName}\nEmail: ${creator.email}\nPhone: Not available`;
      path = `/disclosures/${resourceId}`;
    } else if (title === "Assessment submitted" && resourceType === "assessment") {
      action = `Assessment #${resourceId} was submitted for senior-manager review. Sign in to review its information and current status.`;
      path = `/assessments/${resourceId}`;
    }
  }
  const link = portalBaseUrl ? `\n\nOpen the portal: ${new URL(path, portalBaseUrl).toString()}` : "";
  return { subject: "ARC IP Portal notification", text: `${action}${link}` };
}
