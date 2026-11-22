import { Injectable, inject } from '@angular/core';
import { ApiService } from '../api/api.service';

@Injectable({ providedIn: 'root' })
export class AssessmentService {
  private readonly api = inject(ApiService);

  list() { return this.api.get<unknown[]>('/assessments'); }
  get(id: number) { return this.api.get<unknown>(`/assessments/${id}`); }
  create(disclosureId: number, payload: unknown) { return this.api.post<unknown>(`/disclosures/${disclosureId}/assessments`, payload); }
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
