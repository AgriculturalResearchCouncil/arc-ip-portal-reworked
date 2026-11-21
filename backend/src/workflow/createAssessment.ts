import { getPool, sql } from "../db/pool";
import { HttpError } from "../errors";

export async function createAssessment(disclosureId: number, protectionMechanismId: number, userId: number) {
  const transaction = new sql.Transaction(await getPool());
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const disclosure = await new sql.Request(transaction).input("id", sql.Int, disclosureId)
      .query<{ status: string }>("SELECT status FROM dbo.disclosures WITH (UPDLOCK,HOLDLOCK) WHERE id=@id");
    if (!disclosure.recordset[0]) throw new HttpError(404, "Disclosure not found", "not_found");
    if (!["SUBMITTED", "UNDER_REVIEW"].includes(disclosure.recordset[0].status)) {
      throw new HttpError(409, "Submit the disclosure before creating an assessment", "workflow_conflict");
    }
    const mechanism = await new sql.Request(transaction).input("id", sql.Int, protectionMechanismId)
      .query("SELECT id FROM dbo.ProtectionMechanisms WHERE id=@id AND isActive=1");
    if (!mechanism.recordset[0]) throw new HttpError(422, "Select an active protection mechanism", "invalid_protection_mechanism");
    const existing = await new sql.Request(transaction).input("disclosureId", sql.Int, disclosureId)
      .input("mechanismId", sql.Int, protectionMechanismId)
      .query("SELECT id FROM dbo.assessments WHERE disclosureId=@disclosureId AND protectionMechanismId=@mechanismId");
    if (existing.recordset.length) throw new HttpError(409, "An assessment for this protection type already exists", "workflow_conflict");
    const result = await new sql.Request(transaction).input("disclosureId", sql.Int, disclosureId)
      .input("assessorId", sql.Int, userId).input("mechanismId", sql.Int, protectionMechanismId)
      .query<{ id: number }>("INSERT dbo.assessments(disclosureId,assessorId,protectionMechanismId) OUTPUT inserted.* VALUES(@disclosureId,@assessorId,@mechanismId)");
    const assessment = result.recordset[0];
    await new sql.Request(transaction).input("userId", sql.Int, userId).input("id", sql.Int, assessment.id)
      .input("details", sql.NVarChar(sql.MAX), JSON.stringify({ disclosureId }))
      .query("INSERT dbo.audit_events(userId,action,resourceType,resourceId,detailsJson) VALUES(@userId,'assessment.create','assessment',@id,@details)");
    await transaction.commit();
    return assessment;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}
