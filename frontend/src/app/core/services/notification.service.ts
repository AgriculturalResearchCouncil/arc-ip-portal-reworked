import { Injectable, inject } from '@angular/core';
import { ApiService } from '../api/api.service';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly api = inject(ApiService);

  list(unread = false) { return this.api.get<unknown[]>('/notifications', { unread }); }
  markRead(id: number) { return this.api.patch<void>(`/notifications/${id}/read`, {}); }
}
