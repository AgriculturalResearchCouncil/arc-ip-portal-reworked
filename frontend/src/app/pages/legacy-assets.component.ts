import { ChangeDetectorRef, Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonButton,
  IonText
} from '@ionic/angular/standalone';
import { ApiService } from '../core/api/api.service';

interface LegacyAsset {
  recordId: string;
  source: 'LEGACY' | 'NATIVE';
  sourceRecordId: string | number;
  recordType: string;
  title: string;
  status: string | null;
  assetNumber: string | null;
  filedAt: string | null;
  grantedAt: string | null;
  expiryDate: string | null;
  instituteId: string | null;
  ownerId: string | null;
}

interface LegacyAssetDetail extends LegacyAsset {
  description: string | null;
  instituteName: string | null;
  disclosureTitle: string | null;
  protectionMechanismName: string | null;
  jurisdictionName: string | null;
  sourceId: string | null;
  confidentialityLevel: string | null;
  migrationSource: string | null;
  migrationBatchId: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  assessmentStatus: string | null;
  assignmentStatus: string | null;
  commercialisationStatus: string | null;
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
  imports: [
    CommonModule,
    FormsModule,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardSubtitle,
    IonCardContent,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonButton,
    IonText
  ],
  template: `
    <ion-content>
      <main class="page-content">
        <ion-card>
          <ion-card-header>
            <ion-card-title>IP Asset Register</ion-card-title>
            <ion-card-subtitle>Unified legacy and active portal IP assets</ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <p>These records combine the previous system's IP register with approved assets recorded in this portal.</p>
            <form (ngSubmit)="search()" class="search-form">
              <ion-input label="Search title, type or status" labelPlacement="stacked"
                [(ngModel)]="searchText" name="search" [maxlength]="100"></ion-input>
              <ion-select label="Source" labelPlacement="stacked" [(ngModel)]="sourceFilter" name="source">
                <ion-select-option value="ALL">All sources</ion-select-option>
                <ion-select-option value="LEGACY">Legacy assets</ion-select-option>
                <ion-select-option value="NATIVE">Portal assets</ion-select-option>
              </ion-select>
              <ion-select label="Type" labelPlacement="stacked" [(ngModel)]="typeFilter" name="recordType">
                <ion-select-option value="">All types</ion-select-option>
                <ion-select-option value="PBR">PBR</ion-select-option>
                <ion-select-option value="PATENT">Patent</ion-select-option>
                <ion-select-option value="TRADEMARK">Trademark</ion-select-option>
                <ion-select-option value="DESIGN">Design</ion-select-option>
                <ion-select-option value="COPYRIGHT">Copyright</ion-select-option>
                <ion-select-option value="TRADE_SECRET">Trade secret</ion-select-option>
                <ion-select-option value="LICENCE">Licence</ion-select-option>
                <ion-select-option value="OTHER">Other</ion-select-option>
              </ion-select>
              <ion-input label="Status" labelPlacement="stacked" [(ngModel)]="statusFilter" name="status" [maxlength]="30"></ion-input>
              <ion-button type="submit" [disabled]="loading || detailLoading">Search</ion-button>
              <ion-button type="button" fill="outline" (click)="clearSearch()" [disabled]="loading || detailLoading">Clear</ion-button>
            </form>
            <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
            <p *ngIf="loading" role="status">Loading IP assets…</p>
            <p *ngIf="loaded && !loading && !error">{{ total }} record{{ total === 1 ? '' : 's' }} found.</p>
            <div class="table-wrap" *ngIf="items.length && !error">
              <table>
                <caption class="visually-hidden">IP Asset Register</caption>
                <thead><tr><th scope="col">Title</th><th scope="col">Source</th><th scope="col">Type</th><th scope="col">Asset number</th><th scope="col">Status</th><th scope="col">Details</th></tr></thead>
                <tbody>
                  <ng-container *ngFor="let asset of items">
                    <tr>
                      <td>{{ asset.title }}</td>
                      <td>{{ asset.source === 'LEGACY' ? 'Legacy' : 'Portal' }}</td>
                      <td>{{ asset.recordType }}</td>
                      <td>{{ asset.assetNumber || 'Not recorded' }}</td>
                      <td>{{ asset.status || 'Not recorded' }}</td>
                      <td><ion-button fill="clear" size="small" (click)="open(asset.recordId)"
                        [disabled]="detailLoading || loading" [attr.aria-label]="'View ' + asset.title">View</ion-button></td>
                    </tr>
                    <tr *ngIf="detailId === asset.recordId">
                      <td colspan="6">
                        <section aria-label="IP asset details">
                          <p *ngIf="detailLoading" role="status">Loading asset details…</p>
                          <ion-text color="danger" *ngIf="detailError"><p role="alert">{{ detailError }}</p></ion-text>
                          <ng-container *ngIf="selected as detail">
                            <h2>{{ detail.title }}</h2>
                            <dl>
                              <dt>Type</dt><dd>{{ detail.recordType }}</dd>
                              <dt>Source</dt><dd>{{ detail.source === 'LEGACY' ? 'Legacy' : 'Portal' }}</dd>
                              <dt>Status</dt><dd>{{ detail.status || 'Not recorded' }}</dd>
                              <dt>Asset number</dt><dd>{{ detail.assetNumber || 'Not recorded' }}</dd>
                              <dt>Filed</dt><dd>{{ detail.filedAt ? (detail.filedAt | date:'mediumDate') : 'Not recorded' }}</dd>
                              <dt>Granted</dt><dd>{{ detail.grantedAt ? (detail.grantedAt | date:'mediumDate') : 'Not recorded' }}</dd>
                              <dt>Expiry</dt><dd>{{ detail.expiryDate ? (detail.expiryDate | date:'mediumDate') : 'Not recorded' }}</dd>
                              <dt>Description</dt><dd class="description">{{ detail.description || 'Not recorded' }}</dd>
                              <dt>Institute</dt><dd>{{ detail.instituteName || detail.instituteId || 'Not recorded' }}</dd>
                              <dt>Disclosure</dt><dd>{{ detail.disclosureTitle || 'Not recorded' }}</dd>
                              <dt>Protection mechanism</dt><dd>{{ detail.protectionMechanismName || 'Not recorded' }}</dd>
                              <dt>Jurisdiction</dt><dd>{{ detail.jurisdictionName || 'Not recorded' }}</dd>
                              <dt>Confidentiality</dt><dd>{{ detail.confidentialityLevel || 'Not recorded' }}</dd>
                              <dt>Migration source</dt><dd>{{ detail.migrationSource || 'Not recorded' }}</dd>
                              <dt>Created</dt><dd>{{ detail.createdAt ? (detail.createdAt | date:'medium') : 'Not recorded' }}</dd>
                              <dt>Updated</dt><dd>{{ detail.updatedAt ? (detail.updatedAt | date:'medium') : 'Not recorded' }}</dd>
                              <dt>Assessment</dt><dd>{{ detail.assessmentStatus || 'Not recorded' }}</dd>
                              <dt>Assignment</dt><dd>{{ detail.assignmentStatus || 'Not recorded' }}</dd>
                              <dt>Commercialisation</dt><dd>{{ detail.commercialisationStatus || 'Not recorded' }}</dd>
                            </dl>
                          </ng-container>
                          <ion-button *ngIf="!detailLoading" fill="outline" (click)="closeDetails()">Close details</ion-button>
                        </section>
                      </td>
                    </tr>
                  </ng-container>
                </tbody>
              </table>
            </div>
            <p *ngIf="loaded && !loading && !error && !items.length">No IP assets found.</p>
            <nav class="pagination" aria-label="IP asset pages" *ngIf="loaded && !error && (items.length || page > 1)">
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
    .search-form ion-select { flex:0 1 180px; }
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
  sourceFilter: 'ALL' | 'LEGACY' | 'NATIVE' = 'ALL';
  typeFilter = '';
  statusFilter = '';
  private appliedSearch = '';
  private appliedSource: 'ALL' | 'LEGACY' | 'NATIVE' = 'ALL';
  private appliedType = '';
  private appliedStatus = '';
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
    this.appliedSource = this.sourceFilter;
    this.appliedType = this.typeFilter;
    this.appliedStatus = this.statusFilter.trim();
    this.load(1);
  }

  clearSearch(): void {
    this.searchText = '';
    this.sourceFilter = 'ALL';
    this.typeFilter = '';
    this.statusFilter = '';
    this.search();
  }

  load(page: number): void {
    if (this.loading || this.detailLoading || page < 1 || page > 21474836) return;
    this.closeDetails();
    this.loading = true;
    this.error = '';
    this.api.get<LegacyAssetPage>('/asset-register', {
      page, pageSize: 50, search: this.appliedSearch,
      source: this.appliedSource, recordType: this.appliedType, status: this.appliedStatus
    }).subscribe({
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
    this.api.get<{ asset: LegacyAssetDetail }>(`/asset-register/${encodeURIComponent(id)}`).subscribe({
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