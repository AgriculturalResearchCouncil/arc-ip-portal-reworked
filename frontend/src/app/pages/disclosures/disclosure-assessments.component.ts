import { ChangeDetectorRef, Component, inject, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/standalone';
import { ApiService } from '../../core/api/api.service';

interface DisclosureAssessment {
  id: number;
  status: string;
  mechanismName: string | null;
}

@Component({
  selector: 'app-disclosure-assessments',
  standalone: true,
  imports: [CommonModule, RouterLink, IonButton],
  template: `
    <section class="assessment-section">
      <h2>Protection assessments</h2>
      <p>The requested protection type is the creator's indication, not an assessment. One disclosure can have separate assessments for multiple protection types.</p>
      <ion-button *ngIf="canStart" fill="outline" size="small" [routerLink]="['/disclosures', disclosureId, 'assessments', 'new']">
        Start an assessment
      </ion-button>
      <p *ngIf="disclosureStatus && !canStart">The disclosure must be submitted before starting an assessment.</p>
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
  `,
  styles: [`
    .assessment-section { border-top:1px solid var(--app-border); margin-top:20px; padding-top:16px; }
    .assessment-section h2 { font-size:16px; }
    .assessment-section p, li { color:var(--app-text-secondary); font-size:13px; }
    ul { padding-left:20px; }
    li { margin:8px 0; }
    .completion-status { display:block; color:var(--app-text-muted); font-size:12px; }
  `]
})
export class DisclosureAssessmentsComponent implements OnChanges {
  private readonly api = inject(ApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  @Input({ required: true }) disclosureId = 0;
  @Input() disclosureStatus = '';
  assessments: DisclosureAssessment[] = [];
  loading = false;
  error = '';

  get canStart(): boolean {
    return ['SUBMITTED', 'UNDER_REVIEW'].includes(this.disclosureStatus);
  }

  ngOnChanges(): void {
    if (this.disclosureId > 0) this.load();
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
}