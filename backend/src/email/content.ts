interface EmailNotification {
  title: string;
  resourceType: string | null;
  resourceId: number | null;
}

export interface DisclosureCreatorContact {
  displayName: string;
  email: string;
  phone?: string | null;
}

export function notificationEmail(notification: EmailNotification, portalBaseUrl?: string, creator?: DisclosureCreatorContact, assignmentMessage?: string): { subject: string; text: string } {
  const { title, resourceType, resourceId } = notification;
  let action = "You have a new notification in the ARC IP Portal. Sign in to view the details.";
  let path = "/notifications";
  if (Number.isSafeInteger(resourceId) && resourceId !== null && resourceId > 0) {
    if ((title === "Disclosure submitted" || title === "Disclosure assigned") && resourceType === "disclosure") {
      if (!creator?.displayName?.trim() || !creator.email?.trim()) {
        throw new Error("Disclosure creator contact information is unavailable");
      }
      action = title === "Disclosure assigned"
        ? `Disclosure #${resourceId} has been assigned to you. Sign in to accept it.`
        : `Disclosure #${resourceId} is ready for IP management review. Sign in to review the disclosure and start the appropriate assessment.`;
      action += `\n\nCreator: ${creator.displayName}\nEmail: ${creator.email}\nPhone: ${creator.phone?.trim() || "Not available"}`;
      path = title === "Disclosure assigned" ? "/assignments" : `/disclosures/${resourceId}`;
    } else if (title === "Disclosure assignment accepted" && resourceType === "disclosure") {
      if (!assignmentMessage) throw new Error("Assignment contact information is unavailable");
      action = assignmentMessage;
      path = `/disclosures/${resourceId}`;
    } else if (["Disclosure assignment reminder", "Disclosure assignment escalation"].includes(title) && resourceType === "disclosure") {
      action = `Disclosure #${resourceId} requires assignment or acceptance. Sign in to view the assignment.`;
      path = "/assignments";
    } else if (title === "Assessment submitted" && resourceType === "assessment") {
      action = `Assessment #${resourceId} was submitted for senior-manager review. Sign in to review its information and current status.`;
      path = `/assessments/${resourceId}`;
    }
  }
  const link = portalBaseUrl ? `\n\nOpen the portal: ${new URL(path, portalBaseUrl).toString()}` : "";
  return { subject: "ARC IP Portal notification", text: `${action}${link}` };
}
