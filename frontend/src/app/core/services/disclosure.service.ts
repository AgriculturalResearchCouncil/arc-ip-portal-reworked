import { Injectable, inject } from '@angular/core';
import { ApiService } from '../api/api.service';

@Injectable({ providedIn: 'root' })
export class DisclosureService {
  private readonly api = inject(ApiService);

  list() { return this.api.get<unknown[]>('/disclosures'); }
  get(id: number) { return this.api.get<unknown>(`/disclosures/${id}`); }
  create(payload: unknown) { return this.api.post<unknown>('/disclosures', payload); }
  update(id: number, payload: unknown) { return this.api.put<unknown>(`/disclosures/${id}`, payload); }
  addInventor(id: number, payload: unknown) { return this.api.post<unknown>(`/disclosures/${id}/inventors`, payload); }
  removeInventor(id: number, inventorId: number) { return this.api.delete<void>(`/disclosures/${id}/inventors/${inventorId}`); }
  addExternalParty(id: number, payload: unknown) { return this.api.post<unknown>(`/disclosures/${id}/external-parties`, payload); }
  removeExternalParty(id: number, partyId: number) { return this.api.delete<void>(`/disclosures/${id}/external-parties/${partyId}`); }
  attachDescription(id: number, file: File) {
    const form = new FormData();
    form.append('file', file);
    return this.api.post<unknown>(`/disclosures/${id}/attach-description`, form);
  }
  submit(id: number) { return this.api.post<void>(`/disclosures/${id}/submit`, {}); }
}
