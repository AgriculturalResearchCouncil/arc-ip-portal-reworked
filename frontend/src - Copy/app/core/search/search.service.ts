import { Injectable, inject } from '@angular/core';
import { Observable, timeout } from 'rxjs';
import { ApiService } from '../api/api.service';
import { RelationshipGraph, SearchResponse } from './search.models';

@Injectable({ providedIn: 'root' })
export class SearchService {
  private readonly api = inject(ApiService);

  search(query: string, limit = 10): Observable<SearchResponse> {
    return this.api.get<SearchResponse>('/search', { q: query, limit }).pipe(timeout(15000));
  }

  graph(query: string): Observable<RelationshipGraph> {
    return this.api.get<RelationshipGraph>('/search/graph', { q: query }).pipe(timeout(15000));
  }
}
