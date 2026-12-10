"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.notificationEmail = notificationEmail;
function escapeHtml(value) {
    return value.replace(/[&<>"']/g, (character) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    })[character]);
}
function notificationEmail(notification, portalBaseUrl, creator, assignmentMessage) {
    const { title, resourceType, resourceId } = notification;
    let action = "You have a new notification in the ARC IP Portal. Sign in to view the details.";
    let path = "/notifications";
    let subject = "ARC IP Portal notification";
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
            subject = title === "Disclosure submitted" ? `Disclosure submitted | #${resourceId}` : `Disclosure manager assigned | #${resourceId}`;
        }
        else if (title === "Disclosure assignment accepted" && resourceType === "disclosure") {
            if (!assignmentMessage)
                throw new Error("Assignment contact information is unavailable");
            action = assignmentMessage;
            path = `/disclosures/${resourceId}`;
            subject = `Disclosure accepted | #${resourceId}`;
        }
        else if (title === "Disclosure officer assigned" && resourceType === "disclosure") {
            action = `Disclosure #${resourceId} was automatically assigned to an IP officer after manager review.\nAssignment method: Automatic.\nPlease review the disclosure and proceed with the required action.`;
            if (notification.createdAt)
                action += `\nAssignment date: ${new Date(notification.createdAt).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}`;
            path = `/disclosures/${resourceId}`;
            subject = `Disclosure officer assigned | #${resourceId}`;
        }
        else if (title === "Disclosure officer manually assigned" && resourceType === "disclosure") {
            action = `Disclosure #${resourceId} was manually assigned to you by an IP Manager.\nAssignment method: Manual.\nPlease review the disclosure and proceed with the required action.`;
            if (notification.createdAt)
                action += `\nAssignment date: ${new Date(notification.createdAt).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}`;
            path = `/disclosures/${resourceId}`;
            subject = `Disclosure manually assigned | #${resourceId}`;
        }
        else if (title === "Disclosure officer reassigned" && resourceType === "disclosure") {
            action = `Responsibility for disclosure #${resourceId} has been manually transferred to another IP officer.\nAssignment method: Manual reassignment.\nPlease review the disclosure in the portal.`;
            if (notification.createdAt)
                action += `\nReassignment date: ${new Date(notification.createdAt).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}`;
            path = `/disclosures/${resourceId}`;
            subject = `Disclosure officer reassigned | #${resourceId}`;
        }
        else if (title === "Disclosure officer assignment failed" && resourceType === "disclosure") {
            action = `No available IP officer could be assigned to disclosure #${resourceId}. Please assign an officer manually.`;
            path = "/assignments";
            subject = `Disclosure requires officer assignment | #${resourceId}`;
        }
        else if (title === "Disclosure submission confirmation" && resourceType === "disclosure") {
            action = `Disclosure #${resourceId} was successfully submitted. Sign in to the ARC IP Portal to follow its progress.`;
            path = `/disclosures/${resourceId}`;
            subject = `Disclosure submission confirmation | #${resourceId}`;
        }
        else if (["Disclosure assignment reminder", "Disclosure assignment escalation"].includes(title) && resourceType === "disclosure") {
            action = `Disclosure #${resourceId} requires assignment or acceptance. Sign in to view the assignment.`;
            path = "/assignments";
            subject = `Disclosure assignment action required | #${resourceId}`;
        }
        else if (title === "Assessment submitted" && resourceType === "assessment") {
            action = `Assessment #${resourceId} was submitted for senior-manager review. Sign in to review its information and current status.`;
            path = `/assessments/${resourceId}`;
            subject = `Assessment submitted | #${resourceId}`;
        }
    }
    const link = portalBaseUrl ? `\n\nOpen the portal: ${new URL(path, portalBaseUrl).toString()}` : "";
    const url = portalBaseUrl ? new URL(path, portalBaseUrl).toString() : null;
    const htmlAction = escapeHtml(action).replace(/\n/g, "<br>");
    const htmlLink = url ? `<p><a href="${escapeHtml(url)}">Open the ARC IP Portal</a></p>` : "";
    return {
        subject: `ARC IP Portal | ${subject}`,
        text: `${action}${link}`,
        html: `<div style="font-family:Arial,sans-serif;color:#24312b;line-height:1.6"><p>${htmlAction}</p>${htmlLink}<p>Regards,<br>ARC IP Management Portal</p><p style="color:#68736d;font-size:12px">This is an automated notification. Do not reply to this email.</p></div>`
    };
}
