import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonText,
  IonButton,
  IonItem,
  IonSelect,
  IonSelectOption,
  IonInput
} from '@ionic/angular/standalone';
import { switchMap } from 'rxjs';
import { iso31661 } from 'iso-3166';
import { ApiService } from '../../core/api/api.service';
import { SignaturePadComponent } from '../../shared/signature-pad.component';

interface DisclosureResponse {
  disclosure: Record<string, unknown>;
  inventors: Array<Record<string, unknown>>;
  externalParties: Array<Record<string, unknown>>;
}

@Component({
  selector: 'app-disclosure-context',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    FormsModule,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardSubtitle,
    IonCardContent,
    IonText,
    IonButton,
    IonItem,
    IonSelect,
    IonSelectOption,
    IonInput,
    SignaturePadComponent
  ],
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
              <p>ID / passport number: {{ display(inventor['idPassport']) }}</p>
              <p>Nationality: {{ displayNationality(inventor['nationality']) }}</p>
              <p>Contribution: {{ display(inventor['contributionPercent'] ?? inventor['contribution']) }}%</p>
              <p>Signature: {{ inventor['signedAt'] ? 'Signed' : 'Not signed' }}</p>
              <img *ngIf="signatureImage(inventor) as image" [src]="image"
                [alt]="'Signature of ' + display(inventor['fullName'] || inventor['displayName'])"
                (error)="signatureImageFailed(inventor)">
              <p *ngIf="signatureError(inventor)" role="alert">Signature image could not be displayed.</p>
              <p>Signature date: {{ displayDate(inventor['signatureDate']) }}</p>
              <p>Signature place: {{ display(inventor['signaturePlace']) }}</p>
            </div>
            <div *ngIf="disclosureId && form.disclosure['status'] === 'DRAFT' && unsignedArcInventors.length">
              <ion-item>
                <ion-select label="Select your name to sign" labelPlacement="stacked" [(ngModel)]="selectedInventorId">
                  <ion-select-option *ngFor="let inventor of unsignedArcInventors" [value]="inventor['id']">
                    {{ display(inventor['fullName'] || inventor['displayName']) }} ({{ inventor['arcUsername'] }})
                  </ion-select-option>
                </ion-select>
              </ion-item>
              <p>Only the selected inventor can sign using their own ARC account.</p>
              <ion-item><ion-input type="date" label="Signature date" labelPlacement="stacked" [(ngModel)]="signatureDate"></ion-input></ion-item>
              <ion-item><ion-input label="Signature place" labelPlacement="stacked" maxlength="250" [(ngModel)]="signaturePlace"></ion-input></ion-item>
              <app-signature-pad (signature)="signatureDataUrl = $event"></app-signature-pad>
              <ion-button (click)="sign()" [disabled]="signing || !selectedInventorId || !signatureDataUrl">Add signature</ion-button>
              <ion-text color="danger" *ngIf="signError"><p role="alert">{{ signError }}</p></ion-text>
            </div>
          </section>
          <section>
            <h3>External parties</h3>
            <p *ngIf="!form.externalParties.length">No external parties recorded.</p>
            <div *ngFor="let party of form.externalParties" class="person">
              <strong>{{ display(party['fullName']) }}</strong>
              <p>Company: {{ display(party['company']) }}</p>
              <p>Capacity: {{ display(party['capacity']) }}</p>
              <p>ID / passport number: {{ display(party['idPassport']) }}</p>
              <p>Nationality: {{ displayNationality(party['nationality']) }}</p>
              <p>Contribution: {{ display(party['contributionPercent']) }}%</p>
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
    .person img { display: block; max-width: 320px; max-height: 100px; object-fit: contain; }
    @media (max-width: 640px) { dl { grid-template-columns: 1fr; } }
  `]
})
export class DisclosureContextComponent implements OnChanges, OnDestroy {
  @Input() disclosureId = 0;
  @Input() assessmentId = 0;
  private readonly api = inject(ApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  data: DisclosureResponse | null = null;
  resolvedId = 0;
  loading = false;
  error = '';
  signError = '';
  signing = false;
  selectedInventorId: number | null = null;
  signatureDataUrl = '';
  signatureDate = '';
  signaturePlace = '';
  sections: Array<{ title: string; fields: Array<{ label: string; value: unknown }> }> = [];
  private signatureImages: Record<number, string> = {};
  private signatureErrors: Record<number, boolean> = {};
  private requestVersion = 0;

  ngOnChanges(): void {
    const version = ++this.requestVersion;
    this.data = null;
    this.sections = [];
    this.signatureImages = {};
    this.signatureErrors = {};
    this.error = '';
    this.signError = '';
    this.selectedInventorId = null;
    this.signatureDataUrl = '';
    this.signatureDate = '';
    this.signaturePlace = '';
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
          this.loadSignatures(response.inventors, version);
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

  ngOnDestroy(): void {
    this.requestVersion++;
    this.signatureImages = {};
    this.signatureErrors = {};
  }

  signatureImage(inventor: Record<string, unknown>): string {
    const id = inventor['id'];
    return typeof id === 'number' ? this.signatureImages[id] ?? '' : '';
  }

  signatureError(inventor: Record<string, unknown>): boolean {
    const id = inventor['id'];
    return typeof id === 'number' && Boolean(this.signatureErrors[id]);
  }

  signatureImageFailed(inventor: Record<string, unknown>): void {
    const id = inventor['id'];
    if (typeof id !== 'number') return;
    delete this.signatureImages[id];
    this.signatureErrors[id] = true;
  }

  private loadSignatures(inventors: Array<Record<string, unknown>>, version: number): void {
    for (const inventor of inventors) {
      const id = inventor['id'];
      if (!inventor['signedAt'] || typeof id !== 'number' || !Number.isInteger(id) || id <= 0) continue;
      this.api.get<{ contentType: string; data: string }>(`/disclosures/${this.resolvedId}/inventors/${id}/signature`).subscribe({
        next: (signature) => {
          if (version !== this.requestVersion) return;
          if (!signature || !['image/png', 'image/jpeg'].includes(signature.contentType)
            || typeof signature.data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(signature.data)) {
            console.error('Signature image response is invalid', { inventorId: id });
            this.signatureErrors[id] = true;
          } else {
            this.signatureImages[id] = `data:${signature.contentType};base64,${signature.data}`;
          }
          this.changeDetector.markForCheck();
        },
        error: (error: unknown) => {
          if (version !== this.requestVersion) return;
          console.error('Signature image could not be loaded', error);
          this.signatureErrors[id] = true;
          this.changeDetector.markForCheck();
        }
      });
    }
  }

  display(value: unknown): string {
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string' && value.trim()) return value;
    return 'Not provided';
  }

  displayDate(value: unknown): string {
    if (typeof value !== 'string') return 'Not provided';
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : 'Not provided';
  }

  displayNationality(value: unknown): string {
    if (typeof value !== 'string' || !value.trim()) return 'Not provided';
    const country = iso31661.find((item) => item.alpha2 === value.trim().toUpperCase());
    return country ? `${country.name} (${country.alpha2})` : value;
  }

  get unsignedArcInventors(): Array<Record<string, unknown>> {
    return this.data?.inventors.filter((inventor) => Boolean(inventor['arcUsername']) && !inventor['signedAt']) ?? [];
  }

  sign(): void {
    if (!this.selectedInventorId || !this.signatureDataUrl || this.signing) return;
    this.signing = true;
    this.signError = '';
    this.api.post(`/disclosures/${this.resolvedId}/inventors/${this.selectedInventorId}/sign`, {
      signatureBase64: this.signatureDataUrl.replace(/^data:image\/png;base64,/, ''),
      signatureContentType: 'image/png',
      ...(this.signatureDate ? { signatureDate: this.signatureDate } : {}),
      ...(this.signaturePlace.trim() ? { signaturePlace: this.signaturePlace.trim() } : {})
    }).subscribe({
      next: () => {
        this.signing = false;
        this.signatureDataUrl = '';
        this.selectedInventorId = null;
        this.signatureDate = '';
        this.signaturePlace = '';
        this.ngOnChanges();
      },
      error: (error: unknown) => {
        console.error('Disclosure signature failed', error);
        this.signError = 'Could not add the signature. Verify that you selected your own name and the disclosure is still a draft.';
        this.signing = false;
        this.changeDetector.markForCheck();
      }
    });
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