import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, Input, OnChanges, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { switchMap } from 'rxjs';
import { ApiService } from '../../core/api/api.service';

interface DisclosureResponse {
  disclosure: Record<string, unknown>;
  inventors: Array<Record<string, unknown>>;
  externalParties: Array<Record<string, unknown>>;
}

@Component({
  selector: 'app-disclosure-context',
  standalone: true,
  imports: [CommonModule, RouterLink, IonicModule],
  template: `
    <ion-card>
      <ion-card-header>
        <ion-card-title>{{ disclosureTitle }}</ion-card-title>
        <ion-card-subtitle>Stored information shown for reference</ion-card-subtitle>
      </ion-card-header>
      <ion-card-content>
        <p *ngIf="loading">Loading disclosure…</p>
        <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
        <ng-container *ngIf="data as form">
          <ion-button fill="outline" size="small" [routerLink]="['/disclosures', resolvedId]">Open disclosure</ion-button>
          <section *ngFor="let section of sections">
            <h3>{{ section.title }}</h3>
            <dl>
              <ng-container *ngFor="let field of section.fields">
                <dt>{{ field.label }}</dt>
                <dd>{{ display(field.value) }}</dd>
              </ng-container>
            </dl>
          </section>
          <section>
            <h3>Inventors and enablers</h3>
            <p *ngIf="!form.inventors.length">No inventors recorded.</p>
            <div *ngFor="let inventor of form.inventors" class="person">
              <strong>{{ display(inventor['fullName'] || inventor['displayName']) }}</strong>
              <p>Campus / company: {{ display(inventor['campusCompany']) }}</p>
              <p>Nationality: {{ display(inventor['nationality']) }}</p>
              <p>Contribution: {{ display(inventor['contributionPercent'] ?? inventor['contribution']) }}%</p>
              <p>Signature: {{ inventor['signedAt'] ? 'Signed' : 'Not signed' }}</p>
            </div>
          </section>
          <section>
            <h3>External parties</h3>
            <p *ngIf="!form.externalParties.length">No external parties recorded.</p>
            <div *ngFor="let party of form.externalParties" class="person">
              <strong>{{ display(party['fullName']) }}</strong>
              <p>Company: {{ display(party['company']) }}</p>
              <p>Capacity: {{ display(party['capacity']) }}</p>
            </div>
          </section>
        </ng-container>
      </ion-card-content>
    </ion-card>
  `,
  styles: [`
    section { margin-top: 20px; }
    h3 { font-weight: 650; }
    dl { display: grid; grid-template-columns: minmax(160px, 1fr) 2fr; gap: 8px 16px; }
    dt { font-weight: 600; }
    dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
    .person { margin: 12px 0; }
    .person p { margin: 3px 0; }
    @media (max-width: 640px) { dl { grid-template-columns: 1fr; } }
  `]
})
export class DisclosureContextComponent implements OnChanges {
  @Input() disclosureId = 0;
  @Input() assessmentId = 0;
  private readonly api = inject(ApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  data: DisclosureResponse | null = null;
  resolvedId = 0;
  loading = false;
  error = '';
  sections: Array<{ title: string; fields: Array<{ label: string; value: unknown }> }> = [];
  private requestVersion = 0;

  ngOnChanges(): void {
    const version = ++this.requestVersion;
    this.data = null;
    this.sections = [];
    this.error = '';
    this.resolvedId = 0;
    this.loading = false;
    if (!this.disclosureId && !this.assessmentId) return;
    this.loading = true;
    const request = this.disclosureId
      ? this.api.get<DisclosureResponse>(`/disclosures/${this.disclosureId}`)
      : this.api.get<{ disclosureId: number }>(`/assessments/${this.assessmentId}`).pipe(
          switchMap((assessment) => {
            if (!Number.isInteger(assessment.disclosureId) || assessment.disclosureId <= 0) {
              throw new Error('Assessment has no valid disclosure identifier.');
            }
            return this.api.get<DisclosureResponse>(`/disclosures/${assessment.disclosureId}`);
          })
        );
    request.subscribe({
      next: (response) => {
        if (version !== this.requestVersion) return;
        try {
          this.populate(response);
          this.data = response;
        } catch (error: unknown) {
          console.error('Disclosure information could not be displayed', error);
          this.error = 'The disclosure information is invalid and could not be displayed.';
        }
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        if (version !== this.requestVersion) return;
        console.error('Disclosure information could not be loaded', error);
        this.error = 'Could not load the disclosure information. Please retry.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  display(value: unknown): string {
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string' && value.trim()) return value;
    return 'Not provided';
  }

  get disclosureTitle(): string {
    const form = this.data?.disclosure;
    const type = form?.['requestedProtectionMechanismCode'] === 'PBR'
      ? 'PBR' : form?.['requestedProtectionMechanismName'];
    return typeof type === 'string' && type.trim() ? `${type} disclosure form` : 'ARC IP Disclosure Form';
  }

  private populate(response: DisclosureResponse): void {
    if (!response.disclosure || !Array.isArray(response.inventors) || !Array.isArray(response.externalParties)) {
      throw new Error('Incomplete disclosure response.');
    }
    const form = response.disclosure;
    if (typeof form['id'] !== 'number' || !Number.isInteger(form['id']) || form['id'] <= 0) {
      throw new Error('Invalid disclosure identifier.');
    }
    this.resolvedId = form['id'];
    const raw = form['technicalDetailsJson'];
    const technical: unknown = typeof raw === 'string' && raw.trim() ? JSON.parse(raw) : {};
    if (!technical || typeof technical !== 'object' || Array.isArray(technical)) {
      throw new Error('Invalid technical details.');
    }
    const details = technical as Record<string, unknown>;
    const fields = (source: Record<string, unknown>, entries: Array<[string, string]>) =>
      entries.map(([key, label]) => ({ label, value: source[key] }));
    this.sections = [
      { title: 'Project details', fields: fields({
        ...form,
        broadDescription: form['broadDescription'] ?? form['description'],
        summaryNewIP: form['summaryNewIP'] ?? form['abstract']
      }, [
        ['requestedProtectionMechanismName', 'Requested protection type'],
        ['disclosureDate', 'Disclosure date'], ['campusName', 'Campus'],
        ['seniorResearchManagerName', 'Senior research manager / equivalent'], ['title', 'Invention title'],
        ['projectName', 'Project name'], ['projectCode', 'Project code'],
        ['broadDescription', 'Broad project description'], ['summaryNewIP', 'Summary of new IP']
      ]) },
      { title: 'Technical description', fields: fields(details, [
        ['priorArtDescription', 'Prior art and its limitations'], ['purposeOfInvention', 'Purpose and advantages'],
        ['inventionDescription', 'Detailed description'], ['examples', 'Examples and experimental data'],
        ['drawingsDiagrams', 'Drawings and diagrams'], ['marketSize', 'South African market size'],
        ['potentialUsers', 'Potential users or customers'], ['furtherWork', 'Further work']
      ]) },
      { title: 'Disclosure, use and related work', fields: fields(details, [
        ['priorDisclosure', 'Previous disclosure'], ['plannedDisclosure', 'Planned publication or disclosure'],
        ['publicUseOrSale', 'Public use or sale'], ['relatedDevelopments', 'Related developments'],
        ['otherResearchSupport', 'Other research support'], ['relevantAgreements', 'Relevant agreements']
      ]) },
      { title: 'Declaration', fields: fields(form, [
        ['declarationDate', 'Declaration date'], ['declarationPlace', 'Place'],
        ['declarationConfirmed', 'Declaration confirmed']
      ]) }
    ];
  }
}
