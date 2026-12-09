"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAssessment = createAssessment;
const pool_1 = require("../db/pool");
const errors_1 = require("../errors");
async function createAssessment(disclosureId, protectionMechanismId, userId, reason = null) {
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
        const mechanism = await new pool_1.sql.Request(transaction).input("id", pool_1.sql.Int, protectionMechanismId)
            .query("SELECT id,code,name FROM dbo.ProtectionMechanisms WHERE id=@id AND isActive=1");
        if (!mechanism.recordset[0])
            throw new errors_1.HttpError(422, "Select an active protection mechanism", "invalid_protection_mechanism");
        const requestedMechanismId = disclosure.recordset[0].requestedProtectionMechanismId;
        const screeningMechanismId = disclosure.recordset[0].screeningMechanismId;
        const isOverride = requestedMechanismId !== null && requestedMechanismId !== protectionMechanismId;
        const differsFromScreening = screeningMechanismId !== protectionMechanismId;
        if (differsFromScreening && !reason?.trim()) {
            throw new errors_1.HttpError(422, "Provide a reason when changing the screened protection mechanism", "protection_change_reason_required");
        }
        const existing = await new pool_1.sql.Request(transaction).input("disclosureId", pool_1.sql.Int, disclosureId)
            .input("mechanismId", pool_1.sql.Int, protectionMechanismId)
            .query("SELECT id FROM dbo.assessments WHERE disclosureId=@disclosureId AND protectionMechanismId=@mechanismId");
        if (existing.recordset.length)
            throw new errors_1.HttpError(409, "An assessment for this protection type already exists", "workflow_conflict");
        const result = await new pool_1.sql.Request(transaction).input("disclosureId", pool_1.sql.Int, disclosureId)
            .input("assessorId", pool_1.sql.Int, userId).input("mechanismId", pool_1.sql.Int, protectionMechanismId)
            .query("INSERT dbo.assessments(disclosureId,assessorId,protectionMechanismId) OUTPUT inserted.* VALUES(@disclosureId,@assessorId,@mechanismId)");
        const assessment = result.recordset[0];
        await new pool_1.sql.Request(transaction).input("userId", pool_1.sql.Int, userId).input("id", pool_1.sql.Int, assessment.id)
            .input("action", pool_1.sql.NVarChar(100), isOverride || differsFromScreening
                ? "assessment.protection_mechanism.override"
                : "assessment.create")
            .input("details", pool_1.sql.NVarChar(pool_1.sql.MAX), JSON.stringify({
              disclosureId,
              requestedProtectionMechanismId: requestedMechanismId,
              screeningProtectionMechanismId: screeningMechanismId,
              selectedProtectionMechanismId: protectionMechanismId,
              selectedProtectionMechanismCode: mechanism.recordset[0].code,
              protectionMechanismChangeReason: differsFromScreening
                ? reason.trim()
                : disclosure.recordset[0].protectionMechanismChangeReason
            }))
            .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,@action,'assessment',@id,@details)");
        await transaction.commit();
        return assessment;
    }
    catch (error) {
        await transaction.rollback();
        throw error;
    }
}
