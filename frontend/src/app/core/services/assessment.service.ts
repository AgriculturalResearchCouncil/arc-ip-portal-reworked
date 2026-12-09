import { Injectable, inject } from '@angular/core';
import { ApiService } from '../api/api.service';

export interface AssessmentDisclosureOption {
  id: number;
  title: string;
  status: string;
  discloserName: string;
  requestedProtectionMechanismId: number | null;
  requestedProtectionMechanismName: string | null;
  screeningProtectionMechanismId: number;
  screeningProtectionMechanismName: string;
  protectionMechanismChangeReason: string | null;
  existingAssessmentMechanismIds: string;
}

@Injectable({ providedIn: 'root' })
export class AssessmentService {
  private readonly api = inject(ApiService);

  list() { return this.api.get<unknown[]>('/assessments'); }
  eligibleDisclosures() { return this.api.get<AssessmentDisclosureOption[]>('/assessments/eligible-disclosures'); }
  get(id: number) { return this.api.get<unknown>(`/assessments/${id}`); }
  create(disclosureId: number, payload: unknown) { return this.api.post<unknown>(`/disclosures/${disclosureId}/assessments`, payload); }
  createFromDisclosure(payload: { disclosureId: number; protectionMechanismIds: number[]; reason?: string }) {
    return this.api.post<{ assessments: Array<{ id: number }>; assessment?: { id: number } }>('/assessments', payload);
  }
  update(id: number, payload: unknown) { return this.api.put<unknown>(`/assessments/${id}`, payload); }
  submit(id: number) { return this.api.post<void>(`/assessments/${id}/submit`, {}); }
  signOff(id: number, payload: unknown) { return this.api.post<void>(`/assessments/${id}/senior-signoff`, payload); }
  comment(id: number, windowKey: string, comment: string) {
    return this.api.post<void>(`/assessments/${id}/comments`, { windowKey, comment });
  }

  comments(id: number, windowKey: string) {
    return this.api.get<unknown[]>(`/assessments/${id}/comments`, { windowKey });
  }
}
