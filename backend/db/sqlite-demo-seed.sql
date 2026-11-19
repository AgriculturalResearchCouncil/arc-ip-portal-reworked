PRAGMA foreign_keys = ON;
BEGIN;

INSERT OR IGNORE INTO users(id,arcSubject,email,displayName,firstName,lastName,department,title)
VALUES(9001,'DEMO-ARC-IP-WORKFLOW','arc-ip-demo@example.invalid','DEMO ONLY - ARC IP Workflow','Demo','Researcher','DEMO DATA','Non-authenticating sample user');
INSERT OR IGNORE INTO UserRoles(userId,roleId,assignedBy)
SELECT 9001,id,9001 FROM Roles WHERE name IN ('USER','MANAGER_IP','SENIOR_MANAGER','PATENT_ATTORNEY','ADMIN');
INSERT OR IGNORE INTO Campuses(id,code,name,province)
VALUES(9001,'DEMO-ARC-IP','DEMO ONLY - ARC Campus','DEMO DATA');
INSERT OR IGNORE INTO countries(id,code,isoCode,name,region)
VALUES(9001,'ZZ','ZZ','DEMO ONLY - Sample Country','DEMO DATA');
INSERT OR IGNORE INTO Jurisdictions(id,code,name,countryId)
VALUES(9001,'DZZ','DEMO ONLY - Sample Jurisdiction',9001);

INSERT OR IGNORE INTO disclosures(
  id,title,abstract,description,disclosureDate,campusId,seniorResearchManagerId,
  projectName,projectCode,broadDescription,summaryNewIP,campusName,seniorResearchManagerName,
  declarationDate,declarationPlace,declarationConfirmed,technicalDetailsJson,status,createdBy,submittedAt
) VALUES(
  9001,'DEMO ONLY - Drought-tolerant test crop',
  'DEMO ONLY - Sample new plant variety and irrigation monitoring method.',
  'DEMO ONLY - Synthetic disclosure record; contains no real research.',
  '2026-01-15',9001,9001,'DEMO ONLY - Resilient Crop Trial','DEMO-2026-01',
  'DEMO ONLY - Sample broad project description.','DEMO ONLY - Sample new IP summary.',
  'DEMO ONLY - ARC Campus','DEMO ONLY - Senior Research Manager',
  '2026-01-15','DEMO DATA',1,
  '{"priorArtDescription":"DEMO ONLY","purposeOfInvention":"DEMO ONLY","inventionDescription":"DEMO ONLY","examples":"DEMO ONLY","drawingsDiagrams":"DEMO ONLY","marketSize":"DEMO ONLY","potentialUsers":"DEMO ONLY","furtherWork":"DEMO ONLY","priorDisclosure":"None - demo","plannedDisclosure":"None - demo","publicUseOrSale":"None - demo","relatedDevelopments":"None - demo","otherResearchSupport":"DEMO ONLY","relevantAgreements":"DEMO ONLY"}',
  'APPROVED',9001,'2026-01-16 10:00:00'
);
INSERT OR IGNORE INTO disclosure_inventors(
  id,disclosureId,userId,fullName,campusCompany,nationality,signatureData,signatureContentType,contribution,signedAt
) VALUES(9001,9001,9001,'DEMO ONLY - Sample Inventor','DEMO ONLY - ARC Campus','DEMO DATA',X'44454D4F', 'image/png',100,'2026-01-15 10:00:00');
INSERT OR IGNORE INTO disclosure_external_parties(id,disclosureId,fullName,company,capacity)
VALUES(9001,9001,'DEMO ONLY - Sample Collaborator','DEMO ONLY - Example Company','DEMO ONLY - Technical collaborator');

INSERT OR IGNORE INTO assessments(
  id,disclosureId,assessorId,protectionMechanismId,status,seniorSignedBy,seniorSignedAt,decision,decisionComments,submittedAt
) VALUES(
  9001,9001,9001,(SELECT id FROM ProtectionMechanisms WHERE code='PATENT'),
  'SIGNED_OFF',9001,'2026-01-20 10:00:00','Suitable','DEMO ONLY - Suitable for further assessment.','2026-01-19 10:00:00'
);
INSERT OR IGNORE INTO assessment_comments(id,assessmentId,windowKey,comment,commentedBy)
VALUES(9001,9001,'ASSESSMENT_SUMMARY','DEMO ONLY - Sample assessment comment.',9001);

INSERT OR IGNORE INTO pbrs(id,disclosureId,assessmentId,createdBy,status,closedBy,closedAt)
VALUES(9001,9001,9001,9001,'APPLICATION_CREATED',9001,'2026-01-25 10:00:00');
INSERT OR IGNORE INTO pbr_assessments(
  id,pbrId,assessmentId,assessorId,selectionMask,varietyOverview,innovationNovelty,commercialPotential,
  strategicAlignment,ownershipConfirmation,collaboratorRights,fundingAgreements,conclusion,
  isClarity,isUniformity,isStability,isNovelty
) VALUES(
  9001,9001,9001,9001,15,'DEMO ONLY - Sample variety overview.',
  'DEMO ONLY - Sample novelty narrative.','DEMO ONLY - Sample commercial potential.',
  'DEMO ONLY - Sample strategic alignment.','DEMO ONLY - Sample ownership confirmation.',
  'DEMO ONLY - Sample collaborator review.','DEMO ONLY - Sample funding agreement review.',
  'Suitable',1,1,1,1
);
INSERT OR IGNORE INTO pbr_strategies(id,pbrId,strategy,strategyJson,rationale,createdBy)
VALUES(9001,9001,'DEMO','{"note":"DEMO ONLY","countries":["ZZ"]}','DEMO ONLY - Sample protection strategy.',9001);
INSERT OR IGNORE INTO pbr_country_selections(id,pbrId,countryId) VALUES(9001,9001,9001);
INSERT OR IGNORE INTO pbr_applications(
  id,pbrId,jurisdictionId,applicationNumber,filedAt,status,formDataJson,submittedBy,submittedAt
) VALUES(
  9001,9001,9001,'DEMO-PBR-0001','2026-01-26 10:00:00','SUBMITTED',
  '{"demo":true,"note":"DEMO ONLY"}',9001,'2026-01-26 10:00:00'
);

INSERT OR IGNORE INTO patent_assessments(id,assessmentId,priorArtJson)
VALUES(9001,9001,'{"summary":"DEMO ONLY - Synthetic prior-art summary.","recommendation":"PROCEED","demo":true}');
INSERT OR IGNORE INTO patent_strategies(id,assessmentId,strategyJson,createdBy)
VALUES(9001,9001,'{"summary":"DEMO ONLY - Synthetic filing strategy.","countries":["ZZ"],"demo":true}',9001);
INSERT OR IGNORE INTO patent_cases(
  id,parentCaseId,disclosureId,pbrApplicationId,strategyId,attorneyUserId,reviewDecision,reviewComments,
  reviewedBy,reviewedAt,title,caseType,phase,status,applicationNumber,filingDate,priorityDate,jurisdictionId,createdBy
) VALUES
  (9001,NULL,9001,NULL,9001,9001,'Approve','DEMO ONLY - Internal review approved.',9001,'2026-02-01 10:00:00',
   'DEMO ONLY - Resilient Crop Provisional','PROVISIONAL','PROVISIONAL','FILED','DEMO-PROV-0001','2026-02-02','2026-02-02',9001,9001),
  (9002,9001,9001,NULL,NULL,9001,'Approve','DEMO ONLY - PCT review approved.',9001,'2026-03-01 10:00:00',
   'DEMO ONLY - Resilient Crop PCT','PCT','PCT','FILED','DEMO-PCT-0001','2026-03-02','2026-02-02',9001,9001),
  (9003,9002,9001,NULL,NULL,9001,'Approve','DEMO ONLY - National phase review approved.',9001,'2026-04-01 10:00:00',
   'DEMO ONLY - Resilient Crop National','NATIONAL','NATIONAL','GRANTED','DEMO-NAT-0001','2026-04-02','2026-02-02',9001,9001);
INSERT OR IGNORE INTO patent_case_countries(id,patentCaseId,countryId) VALUES(9001,9003,9001);

INSERT OR IGNORE INTO documents(
  id,patentCaseId,uploadedBy,fileName,mimeType,fileSize,fileData
) VALUES(
  9001,9001,9001,'DEMO-ONLY-patent-specification.pdf','application/pdf',48,
  X'255044462D312E310A312030206F626A203C3C2F547970652F436174616C6F672F50616765732032203020523E3E0A2520454F46'
);
INSERT OR IGNORE INTO patent_office_actions(
  id,patentCaseId,dueDate,description,response,respondedAt,status,documentId
) VALUES(
  9001,9001,'2026-05-01 10:00:00','DEMO ONLY - Synthetic examiner objection.',
  'DEMO ONLY - Synthetic response summary.','2026-04-20 10:00:00','CLOSED',9001
);
INSERT OR IGNORE INTO patent_specification_versions(
  id,patentCaseId,versionNumber,documentId,status,preparedBy,receivedAt,internalReviewBy,
  internalReviewedAt,researcherReviewRequestedAt,researcherDecision,researcherComments,approvedBy,approvedAt
) VALUES(
  9001,9001,1,9001,'APPROVED',9001,'2026-01-28 10:00:00',9001,'2026-01-29 10:00:00',
  '2026-01-30 10:00:00','APPROVED','DEMO ONLY - Researcher approved the synthetic specification.',9001,'2026-01-31 10:00:00'
);
INSERT OR IGNORE INTO patent_office_action_decisions(
  id,officeActionId,decision,comments,responseInstructions,decidedBy
) VALUES(
  9001,9001,'PROCEED','DEMO ONLY - Proceed with a response.','DEMO ONLY - Send synthetic response instructions.',9001
);
INSERT OR IGNORE INTO patent_grants(id,patentCaseId,grantNumber,grantedAt)
VALUES(9001,9003,'DEMO-GRANT-0001','2026-06-01 10:00:00');
INSERT OR IGNORE INTO patent_renewals(id,patentCaseId,renewalYear,paidAt,fee,status,instructedAt)
VALUES(9001,9003,1,'2026-06-15 10:00:00',0,'PAID','2026-06-10 10:00:00');

INSERT OR IGNORE INTO asset_register(
  id,disclosureId,patentCaseId,jurisdictionId,protectionMechanismId,assetType,
  assetName,assetNumber,status,filedAt,grantedAt,expiryDate
) VALUES(
  9001,9001,9003,9001,(SELECT id FROM ProtectionMechanisms WHERE code='PATENT'),
  'PATENT','DEMO ONLY - Resilient Crop National Patent','DEMO-NAT-0001','ACTIVE',
  '2026-04-02','2026-06-01','2046-02-02'
);
INSERT OR IGNORE INTO notifications(id,recipientId,title,message,resourceType,resourceId,isRead)
VALUES(9001,9001,'DEMO ONLY - Patent granted','Synthetic demo notification.','patent_case',9003,0);
INSERT OR IGNORE INTO audit_events(id,userId,action,resourceType,resourceId,detailsJson)
VALUES(9001,9001,'demo.seed','demo',9001,'{"demo":true}');

COMMIT;
