import { Injectable, inject } from '@angular/core';
import { ApiService } from '../api/api.service';

export interface PatentAssessmentRecommendation {
  id: number;
  assessmentId: number;
  recommendation: 'PROCEED' | 'MORE_INFORMATION_REQUIRED' | 'REJECT';
  comments: string;
  informationRequired: string | null;
  lawFirmName: string | null;
  attorneyName: string | null;
  attorneyEmail: string | null;
  attorneyTelephone: string | null;
  createdBy: string;
  createdAt: string;
}

export interface PatentAssessmentRecommendationInput {
  recommendation: PatentAssessmentRecommendation['recommendation'];
  comments: string;
  informationRequired?: string;
  lawFirmName?: string;
  attorneyName?: string;
  attorneyEmail?: string;
  attorneyTelephone?: string;
}

@Injectable({ providedIn: 'root' })
export class PatentService {
  private readonly api = inject(ApiService);

  saveAssessment(id: number, payload: unknown) { return this.api.put(`/assessments/${id}/patent`, payload); }
  saveFreedomToOperate(id: number, payload: { assessment: string; comments?: string }) {
    return this.api.patch(`/assessments/${id}/patent/freedom-to-operate`, payload);
  }
  uploadSearchReport(id: number, file: File, showToDiscloser: boolean, comments: string) {
    const form = new FormData();
    form.append('file', file);
    form.append('showToDiscloser', String(showToDiscloser));
    if (comments.trim()) form.append('comments', comments.trim());
    return this.api.post<{ document: { id: number }; assessment: Record<string, unknown> }>(
      `/assessments/${id}/patent/search-report`, form);
  }
  setSearchReportVisibility(id: number, showToDiscloser: boolean) {
    return this.api.patch(`/assessments/${id}/patent/search-report/visibility`, { showToDiscloser });
  }
  recommendations(id: number) {
    return this.api.get<PatentAssessmentRecommendation[]>(`/assessments/${id}/patent/recommendations`);
  }
  addRecommendation(id: number, payload: PatentAssessmentRecommendationInput) {
    return this.api.post<{ recommendation: PatentAssessmentRecommendation }>(
      `/assessments/${id}/patent/recommendations`, payload);
  }
  addPriorArtDocument(id: number, file: File) { return this.upload(`/assessments/${id}/patent/priorart-doc`, file); }
  createStrategy(id: number, payload: unknown) { return this.api.post(`/assessments/${id}/patent/strategy`, payload); }
  createCase(strategyId: number, payload: unknown) { return this.api.post(`/patent/strategy/${strategyId}/cases`, payload); }
  createChildCase(id: number, payload: unknown) { return this.api.post(`/patent/cases/${id}/children`, payload); }
  updateCase(id: number, payload: unknown) { return this.api.put(`/patent/cases/${id}`, payload); }
  assignAttorney(id: number, attorneyUserId: number) {
    return this.api.post(`/patent/cases/${id}/attorney`, { attorneyUserId });
  }

  uploadCaseDocument(id: number, file: File) { return this.upload(`/patent/cases/${id}/documents`, file); }
  reviewCase(id: number, decision: 'Approve' | 'Reject', comments?: string) {
    return this.api.post(`/patent/cases/${id}/review`, { decision, comments });
  }
  addOfficeAction(id: number, file: File, metadata: Record<string, string | number>) {
    const form = new FormData();
    form.append('file', file);
    for (const [key, value] of Object.entries(metadata)) form.append(key, String(value));
    return this.api.post(`/patent/cases/${id}/office-actions`, form);
  }
  respondToOfficeAction(caseId: number, officeActionId: number, payload: unknown) {
    return this.api.post(`/patent/cases/${caseId}/office-actions/${officeActionId}/respond`, payload);
  }
  grant(id: number) { return this.api.post(`/patent/cases/${id}/grant`, {}); }
    /**
   * Records a filing with the four bibliographic fields the transcript names
   * (application number, filing date, priority date, jurisdiction). The backend
   * writes the asset_register row at filing time.
   */
  fileCase(id: number, payload: {
    applicationNumber: string;
    filingDate: string;
    priorityDate: string;
    jurisdictionId: number;
  }) {
    return this.api.post(`/patent/cases/${id}/file`, payload);
  }
  /**
   * Uploads a new specification version for the case. Multipart body: `file`
   * plus optional `documentDescription`. Uses manual FormData because the
   * shared upload helper does not append metadata.
   */
  addSpecificationVersion(id: number, file: File, documentDescription?: string) {
    const form = new FormData();
    form.append('file', file);
    if (documentDescription?.trim()) form.append('documentDescription', documentDescription.trim());
    return this.api.post(`/patent/cases/${id}/specification-versions`, form);
  }

  /** Advances a specification version through the review lifecycle. */
  updateSpecificationVersion(caseId: number, versionId: number, payload: {
    status: string;
    comments?: string;
  }) {
    return this.api.patch(`/patent/cases/${caseId}/specification-versions/${versionId}`, payload);
  }

  /** Records PROCEED / ABANDON / ACCEPTANCE against an office action. */
  decideOfficeAction(caseId: number, actionId: number, payload: {
    decision: 'PROCEED' | 'ABANDON' | 'ACCEPTANCE';
    comments?: string;
    responseInstructions?: string;
  }) {
    return this.api.post(`/patent/cases/${caseId}/office-actions/${actionId}/decision`, payload);
  }

  /** Closes the case on a negative patentability finding. */
  closeCase(id: number, payload: { comments?: string }) {
    return this.api.post(`/patent/cases/${id}/close`, payload);
  }
  private upload<T>(path: string, file: File) {
    const form = new FormData();
    form.append('file', file);
    return this.api.post<T>(path, form);
  }
}
