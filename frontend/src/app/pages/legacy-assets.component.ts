import { ChangeDetectorRef, Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { ApiService } from '../core/api/api.service';

interface LegacyAsset {
  sourceId: string;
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
              <ion-input label="Search title, type or status" labelPlacement="stacked"
                [(ngModel)]="searchText" name="search" [maxlength]="100"></ion-input>
              <ion-button type="submit" [disabled]="loading || detailLoading">Search</ion-button>
              <ion-button type="button" fill="outline" (click)="clearSearch()" [disabled]="loading || detailLoading">Clear</ion-button>
            </form>
            <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
            <p *ngIf="loading" role="status">Loading legacy assets…</p>
            <p *ngIf="loaded && !loading && !error">{{ total }} record{{ total === 1 ? '' : 's' }} found.</p>
            <div class="table-wrap" *ngIf="items.length && !error">
              <table>
                <caption class="visually-hidden">Legacy IP assets</caption>
                <thead><tr><th scope="col">Title</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Details</th></tr></thead>
                <tbody>
                  <ng-container *ngFor="let asset of items">
                    <tr>
                      <td>{{ asset.title }}</td>
                      <td>{{ asset.recordType }}</td><td>{{ asset.status || 'Not recorded' }}</td>
                      <td><ion-button fill="clear" size="small" (click)="open(asset.sourceId)"
                        [disabled]="detailLoading || loading" [attr.aria-label]="'View ' + asset.title">View</ion-button></td>
                    </tr>
                    <tr *ngIf="detailId === asset.sourceId">
                      <td colspan="4">
                        <section aria-label="Legacy asset details">
                          <p *ngIf="detailLoading" role="status">Loading asset details…</p>
                          <ion-text color="danger" *ngIf="detailError"><p role="alert">{{ detailError }}</p></ion-text>
                          <ng-container *ngIf="selected as detail">
                            <h2>{{ detail.title }}</h2>
                            <dl>
                              <dt>Type</dt><dd>{{ detail.recordType }}</dd>
                              <dt>Legacy status</dt><dd>{{ detail.status || 'Not recorded' }}</dd>
                              <dt>Description</dt><dd class="description">{{ detail.description || 'Not recorded' }}</dd>
                              <dt>Confidentiality</dt><dd>{{ detail.confidentialityLevel || 'Not recorded' }}</dd>
                              <dt>Migration source</dt><dd>{{ detail.migrationSource || 'Not recorded' }}</dd>
                              <dt>Created</dt><dd>{{ detail.createdAt ? (detail.createdAt | date:'medium') : 'Not recorded' }}</dd>
                              <dt>Updated</dt><dd>{{ detail.updatedAt ? (detail.updatedAt | date:'medium') : 'Not recorded' }}</dd>
                              <dt>Source record ID</dt><dd>{{ detail.sourceId }}</dd>
                              <dt>Source institute ID</dt><dd>{{ detail.instituteId || 'Not recorded' }}</dd>
                              <dt>Source owner ID</dt><dd>{{ detail.ownerId || 'Not recorded' }}</dd>
                              <dt>Source creator ID</dt><dd>{{ detail.createdBy || 'Not recorded' }}</dd>
                              <dt>Source updater ID</dt><dd>{{ detail.updatedBy || 'Not recorded' }}</dd>
                              <dt>Source migration batch ID</dt><dd>{{ detail.migrationBatchId || 'Not recorded' }}</dd>
                            </dl>
                            <p>Source IDs are not verified portal-account or disclosure links.</p>
                          </ng-container>
                          <ion-button *ngIf="!detailLoading" fill="outline" (click)="closeDetails()">Close details</ion-button>
                        </section>
                      </td>
                    </tr>
                  </ng-container>
                </tbody>
              </table>
            </div>
            <p *ngIf="loaded && !loading && !error && !items.length">No legacy assets found.</p>
            <nav class="pagination" aria-label="Legacy asset pages" *ngIf="loaded && !error && (items.length || page > 1)">
              <ion-button fill="outline" size="small" (click)="load(page - 1)" [disabled]="loading || detailLoading || page <= 1">Previous</ion-button>
              <span>Page {{ page }}</span>
              <ion-button fill="outline" size="small" (click)="load(page + 1)" [disabled]="loading || detailLoading || !hasMore">Next</ion-button>
            </nav>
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
  detailId: string | null = null;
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
    if (this.loading || this.detailLoading) return;
    this.appliedSearch = this.searchText.trim();
    this.load(1);
  }

  clearSearch(): void {
    this.searchText = '';
    this.search();
  }

  load(page: number): void {
    if (this.loading || this.detailLoading || page < 1 || page > 21474836) return;
    this.closeDetails();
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
    if (this.detailLoading || this.loading) return;
    this.selected = null;
    this.detailId = id;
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

  closeDetails(): void {
    this.selected = null;
    this.detailId = null;
    this.detailError = '';
  }
}
