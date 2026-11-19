import '@angular/compiler';
import { ChangeDetectorRef, DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, NEVER, Subject, firstValueFrom, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../api/api.service';
import { SearchResponse, isSearchableQuery, searchHitRoute } from './search.models';
import { SearchService } from './search.service';
import { GlobalSearchComponent } from '../../shared/global-search.component';
import { SearchResultsComponent } from '../../pages/search/search-results.component';
import { RelationshipGraphComponent } from '../../pages/search/relationship-graph.component';
import { readFileSync } from 'node:fs';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

describe('portal search', () => {
  const markForCheck = vi.fn();
  const search = vi.fn();
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const router = { navigate: vi.fn() };
  let injector: Injector;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      setTimeout
    });
    markForCheck.mockReset();
    search.mockReset();
    queryParams = new BehaviorSubject(convertToParamMap({ q: 'demo' }));
    injector = Injector.create({
      providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck } },
        { provide: DestroyRef, useValue: { onDestroy: () => () => {} } },
        { provide: SearchService, useValue: { search, graph: () => of({ nodes: [], edges: [], truncated: false }) } },
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams } },
        { provide: Router, useValue: router }
      ]
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('accepts numeric record IDs and links assessment and person results correctly', () => {
    expect(isSearchableQuery('2')).toBe(true);
    expect(isSearchableQuery('a')).toBe(false);
    expect(searchHitRoute({ kind: 'assessment', id: 2, label: 'Test', sublabel: null, meta: null, parentId: 1 })).toEqual(['/assessments', 2]);
    expect(searchHitRoute({ kind: 'person', id: 3, label: 'Test', sublabel: null, meta: null, parentId: 1 })).toEqual(['/disclosures', 1]);
  });

  it('lays out graph nodes and their relationships and opens related records', () => {
    const component = runInInjectionContext(injector, () => new RelationshipGraphComponent());
    component.data = {
      nodes: [
        { key: 'disclosure:1', kind: 'disclosure', id: 1, label: 'Disclosure', parentId: null, matched: true },
        { key: 'asset:2', kind: 'asset', id: 2, label: 'Asset', parentId: 1, matched: false }
      ],
      edges: [{ source: 'disclosure:1', target: 'asset:2', label: 'Asset' }],
      truncated: false
    };
    expect(component.nodes).toHaveLength(2);
    expect(component.edges[0].description).toBe('Disclosure — Asset — Asset');
    component.open(component.nodes[1]);
    expect(router.navigate).toHaveBeenCalledWith(['/disclosures', 1]);
  });

  it('places a single graph after the repeated result groups', () => {
    const source = readFileSync(new URL('../../pages/search/search-results.component.ts', import.meta.url), 'utf8');
    const template = source.slice(source.indexOf('template: `'), source.indexOf('  styles: ['));
    expect(template.match(/<app-relationship-graph\b/g)).toHaveLength(1);
    expect(template.indexOf('</section>', template.indexOf('class="result-group"')))
      .toBeLessThan(template.indexOf('<app-relationship-graph'));
  });

  it('updates and marks the results page when a search completes or fails', () => {
    const response = new Subject<SearchResponse>();
    search.mockReturnValue(response);
    const component = runInInjectionContext(injector, () => new SearchResultsComponent());
    expect(component.loading).toBe(true);

    response.next({ results: [{ kind: 'disclosure', id: 1, label: 'Demo', sublabel: null, meta: null, parentId: null }] });
    expect(component.loading).toBe(false);
    expect(component.grouped.disclosure?.[0].label).toBe('Demo');
    expect(markForCheck).toHaveBeenCalled();

    const next = new Subject<SearchResponse>();
    search.mockReturnValue(next);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    component.refresh();
    next.error(new Error('unavailable'));
    expect(component.loading).toBe(false);
    expect(component.error).toContain('Search failed');
  });

  it('cancels stale suggestions and can search the same text again', async () => {
    const first = new Subject<SearchResponse>();
    const second = new Subject<SearchResponse>();
    search.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const component = runInInjectionContext(injector, () => new GlobalSearchComponent());
    component.ngOnInit();
    component.query = 'demo';
    component.onInput();
    await vi.advanceTimersByTimeAsync(250);
    component.query = 'demo ';
    component.onInput();
    first.next({ results: [{ kind: 'disclosure', id: 1, label: 'Old', sublabel: null, meta: null, parentId: null }] });
    expect(component.results).toEqual([]);
    await vi.advanceTimersByTimeAsync(250);
    second.next({ results: [{ kind: 'disclosure', id: 2, label: 'New', sublabel: null, meta: null, parentId: null }] });
    expect(component.loading).toBe(false);
    expect(component.results[0].label).toBe('New');
    expect(markForCheck).toHaveBeenCalled();
    component.ngOnDestroy();
  });

  it('clears loading and ignores an in-flight response when the query becomes too short', async () => {
    const response = new Subject<SearchResponse>();
    search.mockReturnValue(response);
    const component = runInInjectionContext(injector, () => new GlobalSearchComponent());
    component.ngOnInit();
    component.query = 'demo';
    component.onInput();
    await vi.advanceTimersByTimeAsync(250);
    component.query = 'd';
    component.onInput();
    response.next({ results: [{ kind: 'disclosure', id: 1, label: 'Old', sublabel: null, meta: null, parentId: null }] });
    expect(component.loading).toBe(false);
    expect(component.results).toEqual([]);
    component.ngOnDestroy();
  });

  it('times out a search request that never responds', async () => {
    const apiInjector = Injector.create({
      providers: [{ provide: ApiService, useValue: { get: () => NEVER } }]
    });
    const service = runInInjectionContext(apiInjector, () => new SearchService());
    const request = firstValueFrom(service.search('demo')).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(15000);
    expect((await request as Error).name).toBe('TimeoutError');
  });
});
