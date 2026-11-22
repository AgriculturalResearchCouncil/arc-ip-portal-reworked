"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertDisclosureCanSubmit = assertDisclosureCanSubmit;
exports.assertDisclosureTransition = assertDisclosureTransition;
exports.assertPbrReady = assertPbrReady;
exports.assertPatentTransition = assertPatentTransition;
const errors_1 = require("../errors");
function assertDisclosureCanSubmit(inventors, externalParties = []) {
    const contributionCents = [...inventors, ...externalParties].reduce((sum, person) => sum + Math.round(person.contribution * 100), 0);
    if (!inventors.length || contributionCents !== 10000) {
        throw new errors_1.HttpError(409, "Inventor and external party contributions must total exactly 100%", "workflow_conflict");
    }
    if (inventors.some((inventor) => !inventor.signedAt)) {
        throw new errors_1.HttpError(409, "All inventors must sign before submission", "workflow_conflict");
    }
}
function assertDisclosureTransition(from, to) {
    const transitions = {
        DRAFT: ["SUBMITTED"], SUBMITTED: ["UNDER_REVIEW"], UNDER_REVIEW: ["APPROVED", "REJECTED"],
        APPROVED: ["CLOSED"], REJECTED: ["DRAFT"], CLOSED: []
    };
    if (!transitions[from].includes(to))
        throw new errors_1.HttpError(409, `Invalid disclosure transition: ${from} -> ${to}`, "workflow_conflict");
}
function assertPbrReady(bitMask, countries) {
    if (!Number.isInteger(bitMask) || bitMask < 1 || bitMask > 15) {
        throw new errors_1.HttpError(400, "Select at least one PBR option using the four-bit selection (1-15)", "validation_error");
    }
    if (countries.length === 0)
        throw new errors_1.HttpError(409, "At least one filing country must be selected", "workflow_conflict");
}
function assertPatentTransition(fromPhase, fromStatus, toPhase, toStatus, options = {}) {
    if (toStatus === "OFFICE_ACTION" && fromStatus !== "OFFICE_ACTION") {
        throw new errors_1.HttpError(409, "Create an office-action record to enter that status", "workflow_conflict");
    }
    if (fromStatus === "OFFICE_ACTION" && toStatus === "GRANTED" && !options.officeActionResponded) {
        throw new errors_1.HttpError(409, "Office action must be answered before grant", "workflow_conflict");
    }
    if (fromStatus === "OFFICE_ACTION" && toStatus !== "CLOSED" && toStatus !== "OFFICE_ACTION" && !options.officeActionResponded) {
        throw new errors_1.HttpError(409, "Office action must be answered before changing status", "workflow_conflict");
    }
    const phaseProgression = {
        PROVISIONAL: ["PROVISIONAL", "PCT", "CLOSED"],
        PCT: ["PCT", "NATIONAL", "CLOSED"],
        NATIONAL: ["NATIONAL", "CLOSED"],
        CLOSED: []
    };
    if (!phaseProgression[fromPhase].includes(toPhase)) {
        throw new errors_1.HttpError(409, `Invalid patent phase progression: ${fromPhase} -> ${toPhase}`, "workflow_conflict");
    }
    if (fromPhase !== toPhase && fromStatus !== "FILED") {
        throw new errors_1.HttpError(409, "The current patent phase must be filed before advancing", "workflow_conflict");
    }
    if (toPhase === "NATIONAL" && !options.hasCountries) {
        throw new errors_1.HttpError(409, "Select at least one country before entering national phase", "workflow_conflict");
    }
    if (toStatus === "GRANTED" && toPhase !== "NATIONAL") {
        throw new errors_1.HttpError(409, "A patent must enter national phase before it can be granted", "workflow_conflict");
    }
    if (options.renewals !== undefined && (!Number.isInteger(options.renewals) || options.renewals < 0 || options.renewals > 20)) {
        throw new errors_1.HttpError(409, "A patent may have at most 20 renewals", "workflow_conflict");
    }
    const allowed = {
        DRAFT: ["FILED", "CLOSED"], FILED: ["OFFICE_ACTION", "CLOSED"],
        OFFICE_ACTION: ["FILED", "GRANTED", "CLOSED"], GRANTED: ["CLOSED"], CLOSED: []
    };
    if (fromStatus !== toStatus && !allowed[fromStatus].includes(toStatus)) {
        throw new errors_1.HttpError(409, `Invalid patent status transition: ${fromStatus} -> ${toStatus}`, "workflow_conflict");
    }
}
