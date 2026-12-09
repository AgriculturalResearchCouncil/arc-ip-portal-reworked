import { ChangeDetectorRef, Component, inject, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  IonButton, IonItem, IonSelect, IonSelectOption, IonTextarea, IonText, IonNote
} from '@ionic/angular/standalone';
import { ApiService } from '../../core/api/api.service';

interface DisclosureAssessment {
  id: number;
  status: string;
  mechanismName: string | null;
}

interface DisclosureScreening {
  disclosureId: number;
  status: string;
  requestedProtectionMechanismId: number | null;
  requestedProtectionMechanismName: string | null;
  screeningStatus: 'PENDING' | 'COMPLETE' | null;
  selectedProtectionMechanismId: number | null;
  selectedProtectionMechanismName: string | null;
  comments: string | null;
  protectionMechanismChangeReason: string | null;
  screenedAt: string | null;
  screenedBy: string | null;
}

interface ProtectionMechanism {
  id: number;
  name: string;
}

@Component({
  selector: 'app-disclosure-assessments',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, IonButton, IonItem, IonSelect, IonSelectOption, IonTextarea, IonText, IonNote],
  template: `
    <section class="assessment-section">
      <h2>Initial Disclosure Screening</h2>
      <p>Screen the submitted disclosure before creating a protection-specific assessment. Screening does not replace Patent Assessment.</p>
      <p *ngIf="screeningLoading" role="status">Loading screening details…</p>
      <ion-text color="danger" *ngIf="screeningError"><p role="alert">{{ screeningError }}</p></ion-text>
      <ng-container *ngIf="screening">
        <dl>
          <dt>Original requested protection</dt><dd>{{ screening.requestedProtectionMechanismName || 'Not specified' }}</dd>
          <dt>Screening status</dt><dd>{{ screening.screeningStatus || 'Not started' }}</dd>
          <dt *ngIf="screening.screenedBy">Screened by</dt><dd *ngIf="screening.screenedBy">{{ screening.screenedBy }} · {{ screening.screenedAt | date:'medium' }}</dd>
        </dl>
        <ion-item>
          <ion-select label="Screening protection mechanism" labelPlacement="stacked"
            [(ngModel)]="selectedProtectionMechanismId" [disabled]="!canScreen">
            <ion-select-option *ngFor="let mechanism of protectionMechanisms" [value]="mechanism.id">
              {{ mechanism.name }}
            </ion-select-option>
          </ion-select>
        </ion-item>
        <ion-textarea label="Screening comments" labelPlacement="stacked" [(ngModel)]="screeningComments"
          [maxlength]="4000" [autoGrow]="true" [disabled]="!canScreen"></ion-textarea>
        <ion-textarea *ngIf="screeningOverride" label="Reason for changing the requested protection mechanism"
          labelPlacement="stacked" [(ngModel)]="protectionMechanismChangeReason" [maxlength]="2000"
          [autoGrow]="true" [disabled]="!canScreen"></ion-textarea>
        <ion-note *ngIf="!canScreen">Screening is available after the disclosure has been submitted.</ion-note>
        <ion-note *ngIf="screeningOverride && !protectionMechanismChangeReason.trim()" color="warning">
          A reason is required when the screening mechanism differs from the original request.
        </ion-note>
        <ion-button *ngIf="canScreen" (click)="saveScreening()"
          [disabled]="screeningSaving || !selectedProtectionMechanismId || !screeningComments.trim()
            || (screeningOverride && !protectionMechanismChangeReason.trim())">
          {{ screeningSaving ? 'Saving screening…' : 'Save Initial Screening' }}
        </ion-button>
      </ng-container>
      <section class="assessment-list">
      <h2>Protection Assessments</h2>
      <p>The discloser's requested protection is preserved. One disclosure may have separate assessments for multiple protection mechanisms.</p>
      <ion-button *ngIf="canStart" fill="outline" size="small" [routerLink]="['/disclosures', disclosureId, 'assessments', 'new']">
        Start an assessment
      </ion-button>
      <p *ngIf="disclosureStatus && !canStart">Complete initial screening before starting an assessment.</p>
      <p *ngIf="loading" role="status">Loading assessments...</p>
      <div *ngIf="error" role="alert">{{ error }} <ion-button fill="clear" (click)="load()">Retry</ion-button></div>
      <p *ngIf="!loading && !error && !assessments.length">No assessments have been started for this disclosure.</p>
      <ul *ngIf="!loading && !error && assessments.length">
        <li *ngFor="let assessment of assessments">
          <span>{{ assessment.mechanismName || 'Protection type not selected' }} · Assessment #{{ assessment.id }}</span>
          <small class="completion-status">{{ assessment.status === 'SIGNED_OFF' ? 'Assessment complete (signed off)' : 'Assessment not complete' }}</small>
          <ion-button fill="clear" size="small" [routerLink]="['/assessments', assessment.id]">Open</ion-button>
        </li>
      </ul>
      </section>
    </section>
  `,
  styles: [`
    .assessment-section { border-top:1px solid var(--app-border); margin-top:20px; padding-top:16px; }
    .assessment-section h2 { font-size:16px; }
    .assessment-section p, li { color:var(--app-text-secondary); font-size:13px; }
    ul { padding-left:20px; }
    li { margin:8px 0; }
    .completion-status { display:block; color:var(--app-text-muted); font-size:12px; }
    dl { display:grid; grid-template-columns:minmax(180px,1fr) 2fr; gap:6px 12px; }
    dt { font-weight:600; }
    dd { margin:0; }
    .assessment-list { border-top:1px solid var(--app-border-light); margin-top:18px; padding-top:12px; }
    @media (max-width:640px) { dl { grid-template-columns:1fr; } }
  `]
})
export class DisclosureAssessmentsComponent implements OnChanges {
  private readonly api = inject(ApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  @Input({ required: true }) disclosureId = 0;
  @Input() disclosureStatus = '';
  assessments: DisclosureAssessment[] = [];
  screening: DisclosureScreening | null = null;
  protectionMechanisms: ProtectionMechanism[] = [];
  selectedProtectionMechanismId: number | null = null;
  screeningComments = '';
  protectionMechanismChangeReason = '';
  screeningLoading = false;
  screeningSaving = false;
  screeningError = '';
  loading = false;
  error = '';

  get canStart(): boolean {
    return ['SUBMITTED', 'UNDER_REVIEW'].includes(this.disclosureStatus)
      && this.screening?.screeningStatus === 'COMPLETE';
  }

  get canScreen(): boolean {
    return ['SUBMITTED', 'UNDER_REVIEW'].includes(this.disclosureStatus);
  }

  get screeningOverride(): boolean {
    return this.screening?.requestedProtectionMechanismId !== null
      && this.screening?.requestedProtectionMechanismId !== undefined
      && this.selectedProtectionMechanismId !== null
      && this.selectedProtectionMechanismId !== this.screening.requestedProtectionMechanismId;
  }

  ngOnChanges(): void {
    if (this.disclosureId > 0) {
      this.load();
      this.loadScreening();
      this.loadProtectionMechanisms();
    }
  }

  load(): void {
    this.loading = true;
    this.error = '';
    this.api.get<DisclosureAssessment[]>(`/disclosures/${this.disclosureId}/assessments`).subscribe({
      next: (assessments) => {
        this.assessments = assessments;
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Could not load disclosure assessments', error);
        this.error = 'Could not load protection assessments.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  private loadScreening(): void {
    this.screeningLoading = true;
    this.screeningError = '';
    this.api.get<{ screening: DisclosureScreening }>(`/disclosures/${this.disclosureId}/screening`).subscribe({
      next: (response) => {
        this.screening = response.screening;
        this.selectedProtectionMechanismId = response.screening.selectedProtectionMechanismId
          ?? response.screening.requestedProtectionMechanismId;
        this.screeningComments = response.screening.comments ?? '';
        this.protectionMechanismChangeReason = response.screening.protectionMechanismChangeReason ?? '';
        this.screeningLoading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Initial disclosure screening could not be loaded', error);
        this.screeningError = 'Could not load initial screening details.';
        this.screeningLoading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  private loadProtectionMechanisms(): void {
    this.api.get<ProtectionMechanism[]>('/protection-mechanisms').subscribe({
      next: (mechanisms) => {
        this.protectionMechanisms = mechanisms;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Protection mechanisms could not be loaded for screening', error);
        this.screeningError = 'Could not load protection mechanisms.';
        this.changeDetector.markForCheck();
      }
    });
  }

  saveScreening(): void {
    if (!this.canScreen || !this.selectedProtectionMechanismId || !this.screeningComments.trim()
      || (this.screeningOverride && !this.protectionMechanismChangeReason.trim()) || this.screeningSaving) return;
    this.screeningSaving = true;
    this.screeningError = '';
    this.api.put<{ screening: DisclosureScreening }>(`/disclosures/${this.disclosureId}/screening`, {
      selectedProtectionMechanismId: this.selectedProtectionMechanismId,
      comments: this.screeningComments.trim(),
      ...(this.screeningOverride ? { protectionMechanismChangeReason: this.protectionMechanismChangeReason.trim() } : {})
    }).subscribe({
      next: (response) => {
        this.screening = response.screening;
        this.screeningSaving = false;
        this.load();
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Initial disclosure screening could not be saved', error);
        this.screeningError = 'Could not save screening. Check the mechanism and required reason.';
        this.screeningSaving = false;
        this.changeDetector.markForCheck();
      }
    });
  }
}