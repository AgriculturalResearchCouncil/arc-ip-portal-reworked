import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardContent,
  IonText,
  IonButton
} from '@ionic/angular/standalone';
import { ApiService } from '../core/api/api.service';

type RecordKind = 'application' | 'renewal';

@Component({
  standalone: true,
  imports: [
    CommonModule,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonText,
    IonButton,
    RouterLink
  ],
  template: `
    <ion-content>
      <main class="page-content">
        <ion-card>
          <ion-card-header><ion-card-title>{{ title }}</ion-card-title></ion-card-header>
          <ion-card-content>
            <p *ngIf="loading" role="status">Loading details…</p>
            <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
            <dl *ngIf="record">
              <ng-container *ngFor="let field of fields">
                <dt>{{ field.label }}</dt><dd>{{ display(field.key) }}</dd>
              </ng-container>
            </dl>
            <ion-button *ngIf="relatedLink as link" fill="outline" [routerLink]="link">
              {{ kind === 'application' ? 'Open disclosure' : 'Open patent case' }}
            </ion-button>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `,
  styles: [`
    dl { display:grid; grid-template-columns:minmax(160px, 1fr) 2fr; gap:10px 16px; }
    dt { font-weight:600; }
    dd { margin:0; overflow-wrap:anywhere; }
    @media (max-width:640px) { dl { grid-template-columns:1fr; } }
  `]
})
export class AssetRecordDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  readonly kind: RecordKind = this.route.snapshot.data['kind'] === 'renewal' ? 'renewal' : 'application';
  readonly id = Number(this.route.snapshot.paramMap.get('id'));
  readonly title = this.kind === 'application' ? 'PBR application details' : 'Patent renewal details';
  readonly fields = this.kind === 'application'
    ? [
        { key: 'id', label: 'Application reference' }, { key: 'disclosureTitle', label: 'Disclosure' },
        { key: 'applicationNumber', label: 'Application number' }, { key: 'jurisdictionName', label: 'Jurisdiction' },
        { key: 'status', label: 'Status' }, { key: 'filedAt', label: 'Filed' },
        { key: 'submittedAt', label: 'Submitted' }, { key: 'createdAt', label: 'Created' }
      ]
    : [
        { key: 'id', label: 'Renewal reference' }, { key: 'caseTitle', label: 'Patent case' },
        { key: 'disclosureTitle', label: 'Disclosure' }, { key: 'applicationNumber', label: 'Application number' },
        { key: 'grantNumber', label: 'Grant number' }, { key: 'renewalYear', label: 'Renewal year' },
        { key: 'status', label: 'Status' }, { key: 'fee', label: 'Fee' },
        { key: 'instructedAt', label: 'Instructed' }, { key: 'paidAt', label: 'Paid' },
        { key: 'createdAt', label: 'Created' }
      ];
  record: Record<string, unknown> | null = null;
  loading = true;
  error = '';

  constructor() {
    const endpoint = this.kind === 'application' ? `/pbr/applications/${this.id}` : `/patent/renewals/${this.id}`;
    this.api.get<Partial<Record<RecordKind, Record<string, unknown>>>>(endpoint).subscribe({
      next: (response) => {
        const record = response[this.kind];
        if (!record) {
          this.error = 'The server returned incomplete record details.';
        } else {
          this.record = record;
        }
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Asset record details could not be loaded', error);
        this.error = 'Could not load record details. Please return to the list and retry.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  display(key: string): string {
    const value = this.record?.[key];
    if (typeof value !== 'string' && typeof value !== 'number') return 'Not recorded';
    if (typeof value === 'string' && !value.trim()) return 'Not recorded';
    if (typeof value === 'string' && key.endsWith('At')) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
    }
    return String(value);
  }

  get relatedLink(): (string | number)[] | null {
    const id = this.record?.[this.kind === 'application' ? 'disclosureId' : 'patentCaseId'];
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null;
    return this.kind === 'application' ? ['/disclosures', id] : ['/patents/cases', id];
  }
}