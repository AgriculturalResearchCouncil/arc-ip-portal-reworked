import { Injectable, inject } from '@angular/core';
import { ApiService } from '../api/api.service';

@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly api = inject(ApiService);

  list(search = '') { return this.api.get<unknown[]>('/users', { search }); }
  assign(payload: unknown) { return this.api.post('/users', payload); }
  update(id: number, payload: unknown) { return this.api.patch(`/users/${id}`, payload); }
  me() { return this.api.get<unknown>('/users/me'); }
}
