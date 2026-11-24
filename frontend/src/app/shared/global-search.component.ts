import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonIcon } from '@ionic/angular/standalone';
import { Subject, Subscription, catchError, map, of, switchMap, timer } from 'rxjs';
import { SearchHit, isSearchableQuery, searchHitRoute, searchKindIcons } from '../core/search/search.models';
import { SearchService } from '../core/search/search.service';

@Component({
  selector: 'app-global-search',
  standalone: true,
  imports: [CommonModule, FormsModule, IonIcon],
  template: `
    <div class="search-control">
      <ion-icon name="search-outline" aria-hidden="true"></ion-icon>
      <input #searchInput type="search" [(ngModel)]="query" (input)="onInput()" (focus)="onFocus()"
        (blur)="onBlur()" (keydown.enter)="seeAll()" placeholder="Search IP portal"
        aria-label="Search IP portal" autocomplete="off">
    </div>
    <div *ngIf="open && isSearchableQuery(query)" class="search-dropdown"
      [style.top.px]="dropdownTop" [style.left.px]="dropdownLeft" [style.width.px]="dropdownWidth"
      (mousedown)="$event.preventDefault()">
      <div *ngIf="loading" class="search-state">Searching...</div>
      <div *ngIf="!loading && error" class="search-state error">{{ error }}</div>
      <div *ngIf="!loading && !error && results.length === 0" class="search-state">No results found for "{{ query }}".</div>
      <button *ngFor="let hit of results" type="button" class="search-result" (click)="openHit(hit)">
        <ion-icon [name]="kindIcon(hit.kind)" aria-hidden="true"></ion-icon>
        <span class="result-text">
          <strong>{{ hit.label }}</strong>
          <small *ngIf="hit.sublabel">{{ hit.sublabel }}</small>
          <small *ngIf="hit.meta">{{ hit.meta }}</small>
        </span>
        <span class="result-kind">{{ kindLabel(hit.kind) }}</span>
      </button>
      <button *ngIf="!loading && !error && results.length" type="button" class="search-footer" (click)="seeAll()">
        See all results <ion-icon name="arrow-forward-outline"></ion-icon>
      </button>
    </div>
  `,
  styles: [`
    :host { display:block; position:relative; width:clamp(170px,24vw,320px); min-width:0; }
    .search-control { display:flex; align-items:center; gap:8px; width:100%; min-width:0; padding:8px 12px; border:1px solid rgba(255,255,255,.28); background:rgba(255,255,255,.1); color:#fff; }
    .search-control ion-icon { flex:none; font-size:18px; }
    input { width:100%; min-width:0; padding:0; border:0; outline:0; background:transparent; color:#fff; font:inherit; font-size:13px; }
    input::placeholder { color:rgba(255,255,255,.78); }
    input::-webkit-search-cancel-button { cursor:pointer; }
    .search-dropdown { position:fixed; z-index:10000; max-height:min(480px,70vh); overflow:auto; border:1px solid var(--app-border,#d9e0db); background:var(--app-background,#fff); color:var(--app-text,#26352b); box-shadow:0 12px 28px rgba(0,0,0,.2); }
    .search-state { padding:18px; color:var(--app-text-muted,#66736a); text-align:center; font-size:13px; }
    .search-state.error { color:var(--ion-color-danger,#b42318); }
    .search-result { display:flex; align-items:center; gap:12px; width:100%; padding:12px 14px; border:0; border-bottom:1px solid var(--app-border,#d9e0db); background:transparent; color:inherit; text-align:left; cursor:pointer; }
    .search-result:hover, .search-result:focus-visible { background:var(--app-background-secondary,#f3f6f3); outline:0; }
    .search-result > ion-icon { flex:none; color:var(--ion-color-primary,#2c7a4d); font-size:19px; }
    .result-text { display:flex; flex:1; flex-direction:column; gap:3px; min-width:0; }
    .result-text strong,.result-text small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .result-text strong { font-size:13px; font-weight:600; }
    .result-text small { color:var(--app-text-muted,#66736a); font-size:11px; }
    .result-kind { flex:none; color:var(--app-text-muted,#66736a); font-size:10px; text-transform:uppercase; }
    .search-footer { display:flex; align-items:center; justify-content:center; gap:6px; width:100%; padding:12px; border:0; background:var(--app-background-secondary,#f3f6f3); color:var(--ion-color-primary,#2c7a4d); font:inherit; font-size:13px; font-weight:600; cursor:pointer; }
    .search-footer:hover { background:rgba(44,122,77,.1); }
    @media (max-width:768px) { :host { width:min(38vw,240px); } .search-control { padding:8px; } }
    @media (max-width:480px) { :host { width:36vw; } input { font-size:12px; } }
  `]
})
export class GlobalSearchComponent implements OnInit, OnDestroy {
  readonly isSearchableQuery = isSearchableQuery;
  private readonly searchService = inject(SearchService);
  private readonly router = inject(Router);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly input$ = new Subject<string>();
  private subscription?: Subscription;

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  query = '';
  results: SearchHit[] = [];
  open = false;
  loading = false;
  error = '';
  dropdownTop = 0;
  dropdownLeft = 0;
  dropdownWidth = 320;

  ngOnInit(): void {
    this.subscription = this.input$.pipe(
      switchMap((query) => {
        if (!isSearchableQuery(query)) return of({ results: [] as SearchHit[], error: '' });
        return timer(250).pipe(
          switchMap(() => this.searchService.search(query, 10)),
          map((response) => ({ results: response.results, error: '' })),
          catchError((error: unknown) => {
            console.error('Portal search failed', error);
            return of({ results: [] as SearchHit[], error: 'Search is temporarily unavailable. Please try again.' });
          })
        );
      })
    ).subscribe(({ results, error }) => {
      this.results = results;
      this.error = error;
      this.loading = false;
      this.reposition();
      this.changeDetector.markForCheck();
    });
    window.addEventListener('resize', this.reposition);
    window.addEventListener('scroll', this.reposition, true);
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
    window.removeEventListener('resize', this.reposition);
    window.removeEventListener('scroll', this.reposition, true);
  }

  onInput(): void {
    const query = this.query.trim();
    this.open = isSearchableQuery(query);
    this.results = [];
    this.error = '';
    this.loading = this.open;
    this.reposition();
    this.input$.next(query);
  }

  onFocus(): void {
    this.open = isSearchableQuery(this.query);
    this.reposition();
  }

  onBlur(): void {
    window.setTimeout(() => {
      this.open = false;
      this.changeDetector.markForCheck();
    }, 180);
  }

  seeAll(): void {
    const query = this.query.trim();
    if (!isSearchableQuery(query)) return;
    this.open = false;
    void this.router.navigate(['/search'], { queryParams: { q: query } });
  }

  openHit(hit: SearchHit): void {
    this.open = false;
    if (hit.kind === 'person') {
      void this.router.navigate(['/search'], { queryParams: { q: hit.sublabel || hit.label } });
      return;
    }
    void this.router.navigate(searchHitRoute(hit));
  }

  kindIcon(kind: SearchHit['kind']): string {
    return searchKindIcons[kind];
  }

  /**
   * Short label for the dropdown's result-kind column.
   * Typed as Record<SearchHit['kind'], string> so that adding a new member to
   * SearchHitKind without updating this map is a compile-time error rather
   * than a silent `undefined` at runtime. The `patent_specification` key was
   * added alongside the new hit kind in search.models.ts; without it the
   * production build fails with TS2322 / TS2339.
   */
  kindLabel(kind: SearchHit['kind']): string {
    const labels: Record<SearchHit['kind'], string> = {
      disclosure: 'Disclosure',
      assessment: 'Assessment',
      patent: 'Patent',
      patent_specification: 'Specification',
      pbr: 'PBR',
      document: 'Document',
      person: 'Person'
    };
    return labels[kind];
  }

  private reposition = (): void => {
    if (!this.open) return;
    const input = this.searchInput?.nativeElement;
    if (!input) return;
    const rect = input.getBoundingClientRect();
    this.dropdownTop = rect.bottom + 8;
    this.dropdownWidth = Math.max(rect.width, Math.min(480, window.innerWidth - 24));
    this.dropdownLeft = Math.min(rect.left, window.innerWidth - this.dropdownWidth - 12);
  };

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.open = false;
  }
}