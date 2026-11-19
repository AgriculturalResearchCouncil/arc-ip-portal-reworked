import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, map, of, Subject, switchMap } from 'rxjs';
import { SearchHit, SearchHitKind } from '../../core/search/search.models';
import { SearchService } from '../../core/search/search.service';

@Component({
  selector: 'app-search-results',
  standalone: true,
  imports: [CommonModule, IonicModule],
  template: `
    <section class="search-page">
      <header class="page-heading">
        <div><p class="eyebrow">PORTAL SEARCH</p><h1>Search results</h1><p class="query-label" *ngIf="query">Results for “{{ query }}”</p></div>
        <ion-button fill="outline" (click)="refresh()" [disabled]="query.length < 2">
          <ion-icon slot="start" name="refresh-outline"></ion-icon>Refresh
        </ion-button>
      </header>
      <div class="state-card" *ngIf="loading"><ion-spinner name="crescent"></ion-spinner><span>Searching portal records...</span></div>
      <div class="state-card error" *ngIf="!loading && error">{{ error }}</div>
      <div class="state-card" *ngIf="!loading && !error && query.length < 2">Enter at least two characters to search.</div>
      <div class="state-card" *ngIf="!loading && !error && query.length >= 2 && results.length === 0">No results found for “{{ query }}”.</div>
      <ng-container *ngIf="!loading && !error && results.length">
        <section class="result-group" *ngFor="let kind of groupOrder">
          <ng-container *ngIf="grouped[kind]?.length">
            <h2>{{ kindLabel(kind) }} <span>{{ grouped[kind]?.length }}</span></h2>
            <button type="button" class="result-card" *ngFor="let hit of grouped[kind]" (click)="openHit(hit)">
              <span class="result-icon"><ion-icon [name]="kindIcon(kind)"></ion-icon></span>
              <span class="result-copy"><strong>{{ hit.label }}</strong><small *ngIf="hit.sublabel">{{ hit.sublabel }}</small><small *ngIf="hit.meta">{{ hit.meta }}</small></span>
              <ion-icon class="result-arrow" name="arrow-forward-outline"></ion-icon>
            </button>
          </ng-container>
        </section>
      </ng-container>
    </section>
  `,
  styles: [`
    :host { display:block; max-width:1100px; margin:0 auto; }
    .search-page { color:var(--app-text,#26352b); }
    .page-heading { display:flex; align-items:center; justify-content:space-between; gap:20px; margin:0 0 24px; }
    .eyebrow { margin:0 0 6px; color:var(--ion-color-primary,#2c7a4d); font-size:11px; font-weight:700; letter-spacing:1px; }
    h1 { margin:0; font-size:28px; font-weight:650; }
    .query-label { margin:6px 0 0; color:var(--app-text-muted,#66736a); }
    .state-card { display:flex; align-items:center; justify-content:center; gap:12px; min-height:130px; padding:24px; border:1px solid var(--app-border,#d9e0db); background:var(--app-surface,#fff); color:var(--app-text-muted,#66736a); text-align:center; box-shadow:0 5px 16px rgba(26,52,35,.07); }
    .state-card.error { color:var(--ion-color-danger,#b42318); }
    .result-group { margin:26px 0; }
    h2 { display:flex; align-items:center; gap:8px; margin:0 0 10px; font-size:16px; }
    h2 span { color:var(--app-text-muted,#66736a); font-size:12px; font-weight:500; }
    .result-card { display:flex; align-items:center; gap:14px; width:100%; min-height:74px; padding:14px 16px; border:1px solid var(--app-border,#d9e0db); border-bottom:0; background:var(--app-surface,#fff); color:inherit; text-align:left; box-shadow:0 4px 12px rgba(26,52,35,.05); cursor:pointer; }
    .result-card:last-child { border-bottom:1px solid var(--app-border,#d9e0db); }
    .result-card:hover,.result-card:focus-visible { background:var(--app-background-secondary,#f3f6f3); outline:0; }
    .result-icon { display:grid; place-items:center; width:38px; height:38px; flex:none; background:rgba(44,122,77,.1); color:var(--ion-color-primary,#2c7a4d); font-size:20px; }
    .result-copy { display:flex; flex:1; flex-direction:column; gap:4px; min-width:0; }
    .result-copy strong,.result-copy small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .result-copy strong { font-size:14px; }
    .result-copy small { color:var(--app-text-muted,#66736a); font-size:12px; }
    .result-arrow { color:var(--ion-color-primary,#2c7a4d); }
    @media(max-width:600px) { .page-heading { align-items:flex-start; } h1 { font-size:23px; } }
  `]
})
export class SearchResultsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly searchService = inject(SearchService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);

  readonly groupOrder: SearchHitKind[] = ['disclosure', 'patent', 'pbr', 'document', 'person'];
  private readonly searchRequests$ = new Subject<string>();
  query = '';
  results: SearchHit[] = [];
  grouped: Partial<Record<SearchHitKind, SearchHit[]>> = {};
  loading = false;
  error = '';

  constructor() {
    this.searchRequests$.pipe(
      switchMap((query) => query.length < 2
        ? of({ results: [] as SearchHit[], error: '' })
        : this.searchService.search(query, 50).pipe(
          map((response) => ({ results: response.results, error: '' })),
          catchError((error: unknown) => {
            console.error('Portal search failed', error);
            return of({ results: [] as SearchHit[], error: 'Search failed. Please try again.' });
          })
        )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(({ results, error }) => {
      this.results = results;
      this.error = error;
      this.loading = false;
      this.grouped = Object.fromEntries(this.groupOrder.map((kind) => [kind, results.filter((hit) => hit.kind === kind)]));
      this.changeDetector.markForCheck();
    });

    this.route.queryParamMap.pipe(
      map((params) => (params.get('q') ?? '').trim()),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((query) => {
      this.query = query;
      this.loadResults(query);
    });
  }

  refresh(): void {
    this.loadResults(this.query);
  }

  private loadResults(query: string): void {
    this.loading = query.length >= 2;
    this.error = '';
    this.changeDetector.markForCheck();
    this.searchRequests$.next(query);
  }

  openHit(hit: SearchHit): void {
    const route = hit.kind === 'disclosure' ? ['/disclosures', hit.id]
      : hit.kind === 'patent' ? ['/patents/cases', hit.id]
        : hit.kind === 'document' ? ['/documents', hit.id]
          : hit.kind === 'person' && hit.parentId ? ['/disclosures', hit.parentId]
            : hit.kind === 'person' ? ['/search']
              : ['/pbr'];
    void this.router.navigate(route);
  }

  kindLabel(kind: SearchHitKind): string {
    return { disclosure: 'Disclosures', patent: 'Patents', pbr: 'Plant Breeders’ Rights', document: 'Documents', person: 'People' }[kind];
  }

  kindIcon(kind: SearchHitKind): string {
    return { disclosure: 'document-text-outline', patent: 'ribbon-outline', pbr: 'leaf-outline', document: 'document-outline', person: 'person-outline' }[kind];
  }
}
