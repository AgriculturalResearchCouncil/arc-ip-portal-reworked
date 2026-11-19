import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../api/api.service';
import { SearchResponse } from './search.models';

@Injectable({ providedIn: 'root' })
export class SearchService {
  private readonly api = inject(ApiService);

  search(query: string, limit = 10): Observable<SearchResponse> {
    return this.api.get<SearchResponse>('/search', { q: query, limit });
  }
}
