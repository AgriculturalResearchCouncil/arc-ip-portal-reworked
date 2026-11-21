import { ChangeDetectorRef, Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { ApiService } from '../core/api/api.service';

interface LegacyAsset {
  sourceId: string;
  referenceNumber: string;
  recordType: string;
  title: string;
  status: string | null;
}

interface LegacyAssetDetail extends LegacyAsset {
  description: string | null;
  instituteId: string | null;
  ownerId: string | null;
  confidentialityLevel: string | null;
  migrationBatchId: string | null;
  legacyReference: string | null;
  migrationSource: string | null;
  createdBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface LegacyAssetPage {
  items: LegacyAsset[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, IonicModule],
  template: `
    <ion-content>
      <main class="page-content">
        <ion-card>
          <ion-card-header>
            <ion-card-title>Legacy IP assets</ion-card-title>
            <ion-card-subtitle>Imported records from the previous system</ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <p>These are read-only legacy records. They are not yet linked to the portal's disclosures or filing workflows.</p>
            <form (ngSubmit)="search()" class="search-form">
              <ion-input label="Search title, reference, type or status" labelPlacement="stacked"
                [(ngModel)]="searchText" name="search" [maxlength]="100"></ion-input>
              <ion-button type="submit" [disabled]="loading">Search</ion-button>
              <ion-button type="button" fill="outline" (click)="clearSearch()" [disabled]="loading">Clear</ion-button>
            </form>
            <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
            <p *ngIf="loading" role="status">Loading legacy assets…</p>
            <p *ngIf="loaded && !loading && !error">{{ total }} record{{ total === 1 ? '' : 's' }} found.</p>
            <div class="table-wrap" *ngIf="items.length">
              <table>
                <caption class="visually-hidden">Legacy IP assets</caption>
                <thead><tr><th scope="col">Reference</th><th scope="col">Title</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Details</th></tr></thead>
                <tbody>
                  <tr *ngFor="let asset of items">
                    <td>{{ asset.referenceNumber }}</td><td>{{ asset.title }}</td>
                    <td>{{ asset.recordType }}</td><td>{{ asset.status || 'Not recorded' }}</td>
                    <td><ion-button fill="clear" size="small" (click)="open(asset.sourceId)"
                      [disabled]="detailLoading" [attr.aria-label]="'View ' + asset.title">View</ion-button></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p *ngIf="loaded && !loading && !error && !items.length">No legacy assets found.</p>
            <nav class="pagination" aria-label="Legacy asset pages" *ngIf="loaded && (items.length || page > 1)">
              <ion-button fill="outline" size="small" (click)="load(page - 1)" [disabled]="loading || page <= 1">Previous</ion-button>
              <span>Page {{ page }}</span>
              <ion-button fill="outline" size="small" (click)="load(page + 1)" [disabled]="loading || !hasMore">Next</ion-button>
            </nav>
          </ion-card-content>
        </ion-card>
        <ion-card *ngIf="detailLoading || detailError || selected">
          <ion-card-header><ion-card-title>Legacy asset details</ion-card-title></ion-card-header>
          <ion-card-content>
            <p *ngIf="detailLoading" role="status">Loading asset details…</p>
            <ion-text color="danger" *ngIf="detailError"><p role="alert">{{ detailError }}</p></ion-text>
            <ng-container *ngIf="selected as asset">
              <h2>{{ asset.title }}</h2>
              <dl>
                <dt>Reference</dt><dd>{{ asset.referenceNumber }}</dd>
                <dt>Type</dt><dd>{{ asset.recordType }}</dd>
                <dt>Legacy status</dt><dd>{{ asset.status || 'Not recorded' }}</dd>
                <dt>Description</dt><dd class="description">{{ asset.description || 'Not recorded' }}</dd>
                <dt>Confidentiality</dt><dd>{{ asset.confidentialityLevel || 'Not recorded' }}</dd>
                <dt>Legacy reference</dt><dd>{{ asset.legacyReference || 'Not recorded' }}</dd>
                <dt>Migration source</dt><dd>{{ asset.migrationSource || 'Not recorded' }}</dd>
                <dt>Created</dt><dd>{{ asset.createdAt ? (asset.createdAt | date:'medium') : 'Not recorded' }}</dd>
                <dt>Updated</dt><dd>{{ asset.updatedAt ? (asset.updatedAt | date:'medium') : 'Not recorded' }}</dd>
                <dt>Source record ID</dt><dd>{{ asset.sourceId }}</dd>
                <dt>Source institute ID</dt><dd>{{ asset.instituteId || 'Not recorded' }}</dd>
                <dt>Source owner ID</dt><dd>{{ asset.ownerId || 'Not recorded' }}</dd>
                <dt>Source creator ID</dt><dd>{{ asset.createdBy || 'Not recorded' }}</dd>
                <dt>Source updater ID</dt><dd>{{ asset.updatedBy || 'Not recorded' }}</dd>
                <dt>Source migration batch ID</dt><dd>{{ asset.migrationBatchId || 'Not recorded' }}</dd>
              </dl>
              <p>Source IDs are not verified portal-account or disclosure links.</p>
              <ion-button fill="outline" (click)="selected = null">Close details</ion-button>
            </ng-container>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `,
  styles: [`
    .search-form { display:flex; align-items:end; flex-wrap:wrap; gap:8px; margin:16px 0; }
    .search-form ion-input { flex:1 1 260px; }
    .table-wrap { overflow-x:auto; border:1px solid var(--app-border-light); border-radius:8px; }
    table { width:100%; border-collapse:collapse; text-align:left; font-size:13px; }
    th,td { padding:12px; border-bottom:1px solid var(--app-border-light); vertical-align:top; overflow-wrap:anywhere; }
    th { background:var(--app-background-secondary); color:var(--app-text-secondary); }
    .pagination { display:flex; justify-content:flex-end; align-items:center; gap:12px; margin-top:16px; }
    dl { display:grid; grid-template-columns:minmax(140px, 220px) minmax(0, 1fr); gap:8px 16px; }
    dt { font-weight:600; } dd { margin:0; overflow-wrap:anywhere; } .description { white-space:pre-wrap; }
    .visually-hidden { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }
    @media (max-width:600px) { dl { display:block; } dd { margin:4px 0 12px; } }
  `]
})
export class LegacyAssetsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  items: LegacyAsset[] = [];
  selected: LegacyAssetDetail | null = null;
  searchText = '';
  private appliedSearch = '';
  page = 1;
  total = 0;
  hasMore = false;
  loading = false;
  loaded = false;
  error = '';
  detailLoading = false;
  detailError = '';

  ngOnInit(): void { this.load(1); }

  search(): void {
    if (this.loading) return;
    this.appliedSearch = this.searchText.trim();
    this.selected = null;
    this.detailError = '';
    this.load(1);
  }

  clearSearch(): void {
    this.searchText = '';
    this.search();
  }

  load(page: number): void {
    if (this.loading || page < 1 || page > 1000) return;
    this.loading = true;
    this.error = '';
    this.api.get<LegacyAssetPage>('/legacy-assets', { page, pageSize: 50, search: this.appliedSearch }).subscribe({
      next: (result) => {
        this.items = result.items;
        this.page = result.page;
        this.total = result.total;
        this.hasMore = result.hasMore;
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Legacy assets could not be loaded', error);
        this.error = 'Could not load legacy assets. Please retry.';
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
      }
    });
  }

  open(id: string): void {
    if (this.detailLoading) return;
    this.selected = null;
    this.detailError = '';
    this.detailLoading = true;
    this.api.get<{ asset: LegacyAssetDetail }>(`/legacy-assets/${encodeURIComponent(id)}`).subscribe({
      next: ({ asset }) => {
        this.selected = asset;
        this.detailLoading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Legacy asset details could not be loaded', error);
        this.detailError = 'Could not load this legacy asset. Please retry.';
        this.detailLoading = false;
        this.changeDetector.markForCheck();
      }
    });
  }
}
