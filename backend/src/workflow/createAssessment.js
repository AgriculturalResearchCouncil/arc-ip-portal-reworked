"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAssessment = createAssessment;
exports.createAssessments = createAssessments;
const pool_1 = require("../db/pool");
const errors_1 = require("../errors");
async function createAssessment(disclosureId, protectionMechanismId, userId, reason = null) {
    const assessments = await createAssessments(disclosureId, [protectionMechanismId], userId, reason);
    return assessments[0];
}
async function createAssessments(disclosureId, protectionMechanismIds, userId, reason = null) {
    const uniqueMechanismIds = [...new Set(protectionMechanismIds)];
    if (!uniqueMechanismIds.length || uniqueMechanismIds.length !== protectionMechanismIds.length) {
        throw new errors_1.HttpError(422, "Select one or more unique protection mechanisms", "invalid_protection_mechanism");
    }
    const transaction = new pool_1.sql.Transaction(await (0, pool_1.getPool)());
    await transaction.begin(pool_1.sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
        const disclosure = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, disclosureId)
            .query(`SELECT d.status,d.requestedProtectionMechanismId,
              screening.status AS screeningStatus,
              screening.selectedProtectionMechanismId AS screeningMechanismId,
              screening.protectionMechanismChangeReason
             FROM dbo.disclosures d WITH (UPDLOCK,HOLDLOCK)
             LEFT JOIN dbo.disclosure_screenings screening ON screening.disclosureId=d.id
             WHERE d.id=@id`);
        if (!disclosure.recordset[0])
            throw new errors_1.HttpError(404, "Disclosure not found", "not_found");
        if (!["SUBMITTED", "UNDER_REVIEW"].includes(disclosure.recordset[0].status)) {
            throw new errors_1.HttpError(409, "Submit the disclosure before creating an assessment", "workflow_conflict");
        }
        if (disclosure.recordset[0].screeningStatus !== "COMPLETE" || !disclosure.recordset[0].screeningMechanismId) {
            throw new errors_1.HttpError(409, "Complete initial disclosure screening before creating an assessment", "workflow_conflict");
        }
        const mechanismParameters = uniqueMechanismIds.map((_id, index) => `@mechanism${index}`);
        const mechanismResult = await uniqueMechanismIds.reduce((request, mechanismId, index) =>
            request.input(`mechanism${index}`, pool_1.sql.Int, mechanismId),
        new pool_1.sql.Request(transaction))
            .query(`SELECT id,code,name FROM dbo.ProtectionMechanisms
              WHERE isActive=1 AND id IN (${mechanismParameters.join(",")})`);
        if (mechanismResult.recordset.length !== uniqueMechanismIds.length)
            throw new errors_1.HttpError(422, "Select an active protection mechanism", "invalid_protection_mechanism");
        const requestedMechanismId = disclosure.recordset[0].requestedProtectionMechanismId;
        const screeningMechanismId = disclosure.recordset[0].screeningMechanismId;
        const differsFromScreening = uniqueMechanismIds.some((id) => screeningMechanismId !== id);
        if (differsFromScreening && !reason?.trim()) {
            throw new errors_1.HttpError(422, "Provide a reason when changing the screened protection mechanism", "protection_change_reason_required");
        }
        const existing = await uniqueMechanismIds.reduce((request, mechanismId, index) =>
            request.input(`mechanism${index}`, pool_1.sql.Int, mechanismId),
        new pool_1.sql.Request(transaction).input("disclosureId", pool_1.sql.Int, disclosureId))
            .query(`SELECT id FROM dbo.assessments WHERE disclosureId=@disclosureId
              AND protectionMechanismId IN (${mechanismParameters.join(",")})`);
        if (existing.recordset.length)
            throw new errors_1.HttpError(409, "An assessment for this protection type already exists", "workflow_conflict");
        const assessments = [];
        for (const protectionMechanismId of uniqueMechanismIds) {
            const mechanism = mechanismResult.recordset.find((item) => item.id === protectionMechanismId);
            const isOverride = requestedMechanismId !== null && requestedMechanismId !== protectionMechanismId;
            const differsForMechanism = screeningMechanismId !== protectionMechanismId;
            const result = await new pool_1.sql.Request(transaction).input("disclosureId", pool_1.sql.Int, disclosureId)
                .input("assessorId", pool_1.sql.Int, userId).input("mechanismId", pool_1.sql.Int, protectionMechanismId)
                .query("INSERT dbo.assessments(disclosureId,assessorId,protectionMechanismId) OUTPUT inserted.* VALUES(@disclosureId,@assessorId,@mechanismId)");
            const assessment = result.recordset[0];
            await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, userId).input("id", pool_1.sql.Int, assessment.id)
                .input("action", pool_1.sql.NVarChar(100), isOverride || differsForMechanism
                    ? "assessment.protection_mechanism.override"
                    : "assessment.create")
                .input("details", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify({
                  disclosureId,
                  requestedProtectionMechanismId: requestedMechanismId,
                  screeningProtectionMechanismId: screeningMechanismId,
                  selectedProtectionMechanismId: protectionMechanismId,
                  selectedProtectionMechanismCode: mechanism.code,
                  protectionMechanismChangeReason: differsForMechanism
                    ? reason.trim()
                    : disclosure.recordset[0].protectionMechanismChangeReason
                }))
                .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,@action,'assessment',@id,@details)");
            assessments.push(assessment);
        }
        await transaction.commit();
        return assessments;
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
}
