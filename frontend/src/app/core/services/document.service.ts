import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiService } from '../api/api.service';
import { environment } from '../../../environments/environment';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class DocumentService {
  private readonly api = inject(ApiService);
  private readonly http = inject(HttpClient);

  list() { return this.api.get<unknown[]>('/documents'); }

  upload(file: File, metadata: Record<string, string | number>, path = '/documents'): Observable<unknown> {
    const form = new FormData();
    form.append('file', file);
    for (const [key, value] of Object.entries(metadata)) form.append(key, String(value));
    return this.api.post(path, form);
  }

  download(id: number) {
    return this.http.get(`${environment.backendBaseUrl}/documents/${id}/download`, { responseType: 'blob' });
  }

  view(id: number) {
    return this.http.get(`${environment.backendBaseUrl}/documents/${id}/view`, { responseType: 'blob' });
  }
}
