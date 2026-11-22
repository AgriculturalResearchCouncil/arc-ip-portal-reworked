import { Injectable, inject } from '@angular/core';
import { ApiService } from '../api/api.service';

@Injectable({ providedIn: 'root' })
export class PbrService {
  private readonly api = inject(ApiService);

  saveAssessment(id: number, payload: unknown) { return this.api.put(`/assessments/${id}/pbr`, payload); }
  createStrategy(id: number) { return this.api.post(`/assessments/${id}/pbr/strategy`, {}); }
  countries() { return this.api.get<unknown[]>('/countries'); }
  selectCountries(id: number, countryIds: number[]) { return this.api.put(`/pbr/strategy/${id}/countries`, { countryIds }); }
  closeStrategy(id: number) { return this.api.post(`/pbr/strategy/${id}/close`, {}); }
  applications() { return this.api.get<unknown[]>('/pbr/applications'); }
  submitApplication(id: number, payload: unknown) { return this.api.post(`/pbr/applications/${id}/submit-form`, payload); }
}
