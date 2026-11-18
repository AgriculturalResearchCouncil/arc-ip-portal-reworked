import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { ApiService } from '../core/api/api.service';
import { AuthService } from '../core/auth/auth.service';
import { AssessmentService } from '../core/services/assessment.service';
import { FileUploadComponent } from '../shared/file-upload.component';
import { SignaturePadComponent } from '../shared/signature-pad.component';
import { CountryPickerComponent } from '../shared/country-picker.component';
import { WindowCommenterComponent } from '../shared/window-commenter.component';
import { firstValueFrom } from 'rxjs';

interface WorkflowPage {
  items?: unknown[];
  data?: unknown[];
  [key: string]: unknown;
}

interface ProtectionMechanism {
  id: number;
  code: string;
  name: string;
  description: string | null;
}

@Component({
  standalone: true,
  imports: [
    CommonModule, FormsModule, RouterLink, IonicModule, FileUploadComponent,
    SignaturePadComponent, CountryPickerComponent, WindowCommenterComponent
  ],
  template: `
    <ion-content>
      <main class="page-content">
        <ion-card>
          <ion-card-header>
            <ion-card-title>{{ title }}</ion-card-title>
            <ion-card-subtitle *ngIf="auth.user as user">
              {{ user.displayName }} · {{ user.roles.join(', ') }}
            </ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <p *ngIf="description">{{ description }}</p>
            <ng-container *ngIf="dashboard">
              <ion-list>
                <ion-item *ngFor="let link of links" [routerLink]="link.path" button>
                  <ion-label>{{ link.label }}</ion-label>
                  <ion-icon name="chevron-forward" slot="end"></ion-icon>
                </ion-item>
              </ion-list>
            </ng-container>
            <ng-container *ngIf="!dashboard && endpoint">
              <ion-button *ngIf="!canCreate" (click)="load()" [disabled]="loading">
                {{ loading ? 'Loading…' : 'Refresh' }}
              </ion-button>
              <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
              <ion-list *ngIf="rows.length && !canCreate">
                <ion-item *ngFor="let row of rows">
                  <ion-label class="ion-text-wrap"><pre>{{ row | json }}</pre></ion-label>
                </ion-item>
              </ion-list>
              <ion-note *ngIf="!canCreate && !rows.length && loaded">No records found.</ion-note>
              <ion-accordion-group *ngIf="canCreate && !isCountrySelection && !isNewDisclosure && !isAssessmentCreation">
                <ion-accordion value="create">
                  <ion-item slot="header"><ion-label>Create record</ion-label></ion-item>
                  <div slot="content" class="ion-padding">
                    <ion-textarea label="Request data (JSON)" labelPlacement="stacked"
                      [(ngModel)]="payloadText" [autoGrow]="true"></ion-textarea>
                    <ion-button (click)="create()" [disabled]="loading">Submit</ion-button>
                  </div>
                </ion-accordion>
              </ion-accordion-group>
              <ion-card *ngIf="canCreate && isAssessmentCreation">
                <ion-card-header><ion-card-title>Start IP assessment</ion-card-title></ion-card-header>
                <ion-card-content>
                  <ion-item>
                    <ion-select label="Protection mechanism" labelPlacement="stacked"
                      [(ngModel)]="selectedProtectionMechanismId">
                      <ion-select-option *ngFor="let mechanism of protectionMechanisms" [value]="mechanism.id">
                        {{ mechanism.name }}
                      </ion-select-option>
                    </ion-select>
                  </ion-item>
                  <ion-note *ngIf="!protectionMechanisms.length && loaded">No active protection mechanisms are available.</ion-note>
                  <ion-button (click)="createAssessment()"
                    [disabled]="loading || !selectedProtectionMechanismId">
                    Create assessment
                  </ion-button>
                </ion-card-content>
              </ion-card>
            </ng-container>
            <section *ngIf="isDisclosure">
              <ion-card *ngIf="isNewDisclosure">
                <ion-card-header><ion-card-title>Disclosure form</ion-card-title></ion-card-header>
                <ion-card-content>
                  <ion-item><ion-input type="date" label="Disclosure date" labelPlacement="stacked" [(ngModel)]="disclosure.date"></ion-input></ion-item>
                  <ion-item><ion-input type="number" label="Campus ID" labelPlacement="stacked" [(ngModel)]="disclosure.campusId"></ion-input></ion-item>
                  <ion-item><ion-input type="number" label="Senior research manager user ID" labelPlacement="stacked" [(ngModel)]="disclosure.seniorResearchManagerId"></ion-input></ion-item>
                  <ion-item><ion-input label="Project name" labelPlacement="stacked" [(ngModel)]="disclosure.projectName" required></ion-input></ion-item>
                  <ion-item><ion-input label="Project code" labelPlacement="stacked" [(ngModel)]="disclosure.projectCode"></ion-input></ion-item>
                  <ion-item><ion-textarea label="Broad project description" labelPlacement="stacked" [(ngModel)]="disclosure.broadDescription" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="Summary of new IP" labelPlacement="stacked" [(ngModel)]="disclosure.summaryNewIP" [autoGrow]="true"></ion-textarea></ion-item>
                  <h3>Inventors and enablers</h3>
                  <ion-card *ngFor="let inventor of inventors; let i = index">
                    <ion-card-content>
                      <ion-item><ion-input label="Full name" labelPlacement="stacked" [(ngModel)]="inventor.fullName"></ion-input></ion-item>
                      <ion-item><ion-input label="Campus / company" labelPlacement="stacked" [(ngModel)]="inventor.campusCompany"></ion-input></ion-item>
                      <ion-item><ion-input label="Nationality" labelPlacement="stacked" [(ngModel)]="inventor.nationality"></ion-input></ion-item>
                      <ion-item><ion-input type="number" label="Contribution percentage" labelPlacement="stacked"
                        [(ngModel)]="inventor.contributionPercent" min="0" max="100"></ion-input></ion-item>
                      <app-signature-pad (signature)="setInventorSignature(i, $event)"></app-signature-pad>
                      <ion-button *ngIf="inventors.length > 1" color="medium" fill="clear" (click)="removeInventor(i)">Remove inventor</ion-button>
                    </ion-card-content>
                  </ion-card>
                  <ion-button fill="outline" (click)="addInventor()">Add inventor</ion-button>
                  <h3>External parties</h3>
                  <ion-card *ngFor="let party of externalParties; let i = index">
                    <ion-card-content>
                      <ion-item><ion-input label="Name" labelPlacement="stacked" [(ngModel)]="party.fullName"></ion-input></ion-item>
                      <ion-item><ion-input label="Company" labelPlacement="stacked" [(ngModel)]="party.company"></ion-input></ion-item>
                      <ion-item><ion-input label="Capacity" labelPlacement="stacked" [(ngModel)]="party.capacity"></ion-input></ion-item>
                      <ion-button color="medium" fill="clear" (click)="removeExternalParty(i)">Remove party</ion-button>
                    </ion-card-content>
                  </ion-card>
                  <ion-button fill="outline" (click)="addExternalParty()">Add external party</ion-button>
                  <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
                  <ion-note color="warning" *ngIf="!disclosureFormValid">At least one inventor, signatures, and contributions totalling exactly 100% are required.</ion-note>
                  <ion-button expand="block" (click)="createDisclosure()" [disabled]="loading || !disclosureFormValid">
                    {{ loading ? 'Saving…' : 'Save draft' }}
                  </ion-button>
                </ion-card-content>
              </ion-card>
              <app-file-upload *ngIf="recordId" [endpointMetadata]="uploadMetadata"
                [uploadPath]="uploadPath" [allowedMimeTypes]="uploadMimeTypes"
                [showAdditionalFields]="isPatent"></app-file-upload>
            </section>
            <section *ngIf="isAssessment && recordId">
              <ion-card *ngIf="auth.user?.roles?.includes('SENIOR_MANAGER')">
                <ion-card-header><ion-card-title>Senior Manager sign-off</ion-card-title></ion-card-header>
                <ion-card-content>
                  <ion-item>
                    <ion-select label="Decision" labelPlacement="stacked" [(ngModel)]="decision">
                      <ion-select-option value="Suitable">Suitable</ion-select-option>
                      <ion-select-option value="AdditionalInfoRequired">Additional information required</ion-select-option>
                      <ion-select-option value="NotRecommended">Not recommended</ion-select-option>
                    </ion-select>
                  </ion-item>
                  <ion-textarea label="Comments" labelPlacement="stacked" [(ngModel)]="decisionComments"></ion-textarea>
                  <ion-button (click)="signOff()" [disabled]="!decision || loading || !hasRequiredComments">Record decision</ion-button>
                </ion-card-content>
              </ion-card>
              <h2>Assessment window comments</h2>
              <app-window-commenter *ngFor="let window of assessmentWindows"
                [assessmentId]="recordId" [windowKey]="window"
                (commentAdded)="markCommented($event)"></app-window-commenter>
              <app-file-upload [endpointMetadata]="uploadMetadata" [allowedMimeTypes]="uploadMimeTypes"></app-file-upload>
            </section>
            <section *ngIf="isPbrAssessment && recordId">
              <ion-card>
                <ion-card-header><ion-card-title>Protectability assessment</ion-card-title></ion-card-header>
                <ion-card-content>
                  <ion-item><ion-textarea label="Variety overview (max 200 words)" labelPlacement="stacked"
                    [(ngModel)]="pbr.varietyOverview" [maxlength]="2000" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="Innovation and novelty" labelPlacement="stacked"
                    [(ngModel)]="pbr.innovationNovelty" [maxlength]="1500" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="Commercial potential" labelPlacement="stacked"
                    [(ngModel)]="pbr.commercialPotential" [maxlength]="1500" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="Strategic alignment" labelPlacement="stacked"
                    [(ngModel)]="pbr.strategicAlignment" [maxlength]="1500" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="Ownership confirmation (max 1500 characters)" labelPlacement="stacked"
                    [(ngModel)]="pbr.ownershipConfirmation" [maxlength]="1500" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="Collaborator and third-party rights (max 1500 characters)" labelPlacement="stacked"
                    [(ngModel)]="pbr.collaboratorRights" [maxlength]="1500" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="Funding, MTA, research, ABS and employment review (max 1500 characters)" labelPlacement="stacked"
                    [(ngModel)]="pbr.fundingAgreements" [maxlength]="1500" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item>
                    <ion-select label="Conclusion" labelPlacement="stacked" [(ngModel)]="pbr.conclusion">
                      <ion-select-option value="Suitable">Suitable</ion-select-option>
                      <ion-select-option value="AdditionalData">Additional data</ion-select-option>
                      <ion-select-option value="NotRecommended">Not recommended</ion-select-option>
                    </ion-select>
                  </ion-item>
                  <ion-item *ngFor="let property of pbrProperties">
                    <ion-label>{{ property.label }}</ion-label>
                    <ion-toggle [(ngModel)]="pbr[property.key]"></ion-toggle>
                  </ion-item>
                  <ion-note color="warning" *ngIf="!pbrValid">
                    Check the 200-word overview limit, 150-word strategic limits, 1500-character ownership limits, and four protectability answers.
                  </ion-note>
                  <ion-button (click)="savePbr()" [disabled]="loading || !pbrValid">Save PBR assessment</ion-button>
                </ion-card-content>
              </ion-card>
              <app-window-commenter *ngFor="let window of pbrWindows"
                [assessmentId]="recordId" [windowKey]="window"
                (commentAdded)="markCommented($event)"></app-window-commenter>
              <ion-card *ngIf="auth.user?.roles?.includes('SENIOR_MANAGER')">
                <ion-card-header><ion-card-title>Senior Manager PBR sign-off</ion-card-title></ion-card-header>
                <ion-card-content>
                  <ion-item>
                    <ion-select label="Decision" labelPlacement="stacked" [(ngModel)]="decision">
                      <ion-select-option value="Suitable">Suitable</ion-select-option>
                      <ion-select-option value="AdditionalInfoRequired">Additional information required</ion-select-option>
                      <ion-select-option value="NotRecommended">Not recommended</ion-select-option>
                    </ion-select>
                  </ion-item>
                  <ion-textarea label="Comments" labelPlacement="stacked" [(ngModel)]="decisionComments"></ion-textarea>
                  <ion-button (click)="signOff()" [disabled]="!decision || loading || !hasRequiredComments">Record decision</ion-button>
                </ion-card-content>
              </ion-card>
              <ion-card>
                <ion-card-header><ion-card-title>Protection strategy countries</ion-card-title></ion-card-header>
                <ion-card-content>
                  <app-country-picker [(selectedIds)]="selectedCountryIds"></app-country-picker>
                  <ion-note *ngIf="selectedCountryIds.length === 0" color="warning">Select at least one country before closing the report.</ion-note>
                </ion-card-content>
              </ion-card>
            </section>
            <section *ngIf="isCountrySelection">
              <app-country-picker [(selectedIds)]="selectedCountryIds"></app-country-picker>
              <ion-button (click)="create()" [disabled]="!selectedCountryIds.length || loading">
                Save selected countries
              </ion-button>
            </section>
            <section *ngIf="isPatent && recordId">
              <h2>Prior-art / case documents</h2>
              <app-file-upload [uploadPath]="uploadPath" [endpointMetadata]="uploadMetadata"
                [allowedMimeTypes]="uploadMimeTypes" [showAdditionalFields]="true"></app-file-upload>
              <app-window-commenter *ngFor="let window of patentWindows"
                [assessmentId]="recordId" [windowKey]="window"
                (commentAdded)="markCommented($event)"></app-window-commenter>
            </section>
            <section *ngIf="routePath === 'documents'">
              <h2>Upload a document</h2>
              <app-file-upload></app-file-upload>
            </section>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `
})
export class WorkflowPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ApiService);
  private readonly assessments = inject(AssessmentService);
  readonly auth = inject(AuthService);
  readonly title = String(this.route.snapshot.data['title'] ?? 'ARC-LNR');
  readonly description = String(this.route.snapshot.data['description'] ?? '');
  readonly dashboard = this.route.snapshot.data['dashboard'] === true;
  readonly routeEndpoint = String(this.route.snapshot.data['endpoint'] ?? '');
  readonly endpoint = this.routeEndpoint.replace(/:([a-zA-Z]+)/g, (_match: string, key: string) =>
    encodeURIComponent(this.route.snapshot.paramMap.get(key) ?? '')
  );
  readonly recordId = Number(this.route.snapshot.paramMap.get('id') ?? 0);
  readonly appendId = !this.routeEndpoint.includes(':id') && this.route.snapshot.data['appendId'] !== false;
  readonly apiEndpoint = this.recordId && this.appendId
    ? `${this.endpoint}/${this.recordId}`
    : this.endpoint;
  readonly actionMethod = String(this.route.snapshot.data['method'] ?? '');
  readonly canCreate = ['POST', 'PUT', 'PATCH'].includes(this.actionMethod);
  readonly routePath = this.router.url.split('?')[0].replace(/^\/+/, '');
  readonly isDisclosure = this.routePath.startsWith('disclosures');
  readonly isNewDisclosure = this.routePath === 'disclosures/new';
  readonly isAssessment = this.routePath.startsWith('assessments');
  readonly isAssessmentCreation = this.routePath.endsWith('/assessments/new');
  readonly isPbrAssessment = this.routePath.startsWith('pbr/assessment');
  readonly isCountrySelection = this.routePath.endsWith('/countries');
  readonly isPatent = this.routePath.startsWith('patents');
  readonly pbrWindows = ['PBR_OVERVIEW', 'PBR_INNOVATION', 'PBR_COMMERCIAL', 'PBR_ALIGNMENT', 'PBR_OWNERSHIP', 'PBR_COLLABORATORS', 'PBR_AGREEMENTS'];
  readonly assessmentWindows = ['ASSESSMENT_SUMMARY', 'PROTECTION_MECHANISM'];
  readonly patentWindows = ['PATENT_PRIORART_SUMMARY', 'PATENT_FILING_RECOMMENDATION', 'PATENT_OA_SUMMARY'];
  readonly pbrProperties: Array<{ key: 'isClarity' | 'isUniformity' | 'isStability' | 'isNovelty'; label: string }> = [
    { key: 'isClarity', label: 'Clarity' },
    { key: 'isUniformity', label: 'Uniformity' },
    { key: 'isStability', label: 'Stability' },
    { key: 'isNovelty', label: 'Novelty' }
  ];
  readonly uploadMetadata: Record<string, string | number> = this.recordId
    ? {
        [this.isDisclosure ? 'disclosureFormId' : this.isPatent && this.routePath.includes('/cases/')
          ? 'patentCaseId'
          : 'assessmentReportId']: this.recordId
      }
    : {};
  readonly uploadPath = String(this.route.snapshot.data['uploadPath'] ?? (
    this.isDisclosure && this.recordId
      ? `/disclosures/${this.recordId}/attach-description`
      : this.isPatent && this.recordId && this.routePath.includes('/cases/')
        ? `/patent/cases/${this.recordId}/documents`
        : '/documents'
  )).replace(/:([a-zA-Z]+)/g, (_match: string, key: string) =>
    encodeURIComponent(this.route.snapshot.paramMap.get(key) ?? '')
  );
  readonly uploadMimeTypes = this.uploadPath.includes('priorart-doc')
    || this.routePath.includes('office-actions')
    ? ['application/pdf']
    : [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ];
  decision = '';
  decisionComments = '';
  protectionMechanisms: ProtectionMechanism[] = [];
  selectedProtectionMechanismId: number | null = null;
  private readonly commentedWindowKeys = new Set<string>();
  signatureData = '';
  selectedCountryIds: number[] = [];
  pbr = {
    varietyOverview: '',
    innovationNovelty: '',
    commercialPotential: '',
    strategicAlignment: '',
    conclusion: '',
    ownershipConfirmation: '',
    collaboratorRights: '',
    fundingAgreements: '',
    isClarity: false,
    isUniformity: false,
    isStability: false,
    isNovelty: false
  };
  disclosure = {
    date: new Date().toISOString().slice(0, 10),
    campusId: '',
    seniorResearchManagerId: '',
    projectName: '',
    projectCode: '',
    broadDescription: '',
    summaryNewIP: ''
  };
  inventors: Array<{
    fullName: string;
    campusCompany: string;
    nationality: string;
    contributionPercent: number;
    signatureDataUrl: string;
  }> = [this.newInventor()];
  externalParties: Array<{ fullName: string; company: string; capacity: string }> = [];
  readonly links = [
    { path: '/disclosures', label: 'Disclosures' },
    { path: '/disclosures/new', label: 'Create disclosure' },
    { path: '/assessments', label: 'Assessments' },
    { path: '/pbr', label: 'Plant Breeder’s Rights' },
    { path: '/patents', label: 'Patents' },
    { path: '/documents', label: 'Documents' },
    { path: '/notifications', label: 'Notifications' }
  ];
  rows: unknown[] = [];
  loading = false;
  loaded = false;
  error = '';
  payloadText = '{}';

  constructor() {
    if (this.endpoint && !this.dashboard && !this.canCreate) this.load();
    if (this.isAssessmentCreation) this.loadProtectionMechanisms();
  }

  get disclosureFormValid(): boolean {
    const contributionTotal = this.inventors.reduce(
      (sum, inventor) => sum + Number(inventor.contributionPercent),
      0
    );
    return this.disclosure.projectName.trim().length > 0
      && this.inventors.length > 0
      && this.inventors.every((inventor) =>
        inventor.fullName.trim().length > 0
        && Boolean(inventor.signatureDataUrl)
        && Number(inventor.contributionPercent) >= 0
      )
      && Math.abs(contributionTotal - 100) < 0.001;
  }

  addInventor(): void {
    this.inventors.push(this.newInventor());
  }

  removeInventor(index: number): void {
    this.inventors.splice(index, 1);
  }

  setInventorSignature(index: number, signatureDataUrl: string): void {
    const inventor = this.inventors[index];
    if (inventor) inventor.signatureDataUrl = signatureDataUrl;
  }

  addExternalParty(): void {
    this.externalParties.push({ fullName: '', company: '', capacity: '' });
  }

  removeExternalParty(index: number): void {
    this.externalParties.splice(index, 1);
  }

  async createDisclosure(): Promise<void> {
    if (!this.disclosureFormValid || this.loading) return;
    this.loading = true;
    this.error = '';
    try {
      const response = await firstValueFrom(this.api.post<{
        id?: number;
        disclosure?: { id: number };
      }>('/disclosures', this.disclosure));
      const disclosureId = response.disclosure?.id ?? response.id;
      if (!disclosureId) throw new Error('The backend did not return the disclosure identifier.');

      for (const inventor of this.inventors) {
        await firstValueFrom(this.api.post(`/disclosures/${disclosureId}/inventors`, {
          fullName: inventor.fullName,
          campusCompany: inventor.campusCompany,
          nationality: inventor.nationality,
          contributionPercent: Number(inventor.contributionPercent),
          signatureBase64: inventor.signatureDataUrl.replace(/^data:image\/png;base64,/, ''),
          signatureContentType: 'image/png'
        }));
      }
      for (const party of this.externalParties.filter((item) => item.fullName.trim())) {
        await firstValueFrom(this.api.post(`/disclosures/${disclosureId}/external-parties`, party));
      }
      await this.router.navigate(['/disclosures', disclosureId]);
    } catch (error: unknown) {
      console.error('Disclosure draft could not be saved', error);
      this.error = 'The draft or one of its related records could not be saved. Check the disclosure list before retrying.';
    } finally {
      this.loading = false;
    }
  }

  private newInventor() {
    return {
      fullName: '',
      campusCompany: '',
      nationality: '',
      contributionPercent: 100,
      signatureDataUrl: ''
    };
  }

  get hasRequiredComments(): boolean {
    const required = this.isPbrAssessment
      ? this.pbrWindows
      : this.isPatent
        ? this.patentWindows
        : this.assessmentWindows;
    return required.every((window) => this.commentedWindowKeys.has(window));
  }

  get pbrValid(): boolean {
    const narrative = [
      this.pbr.innovationNovelty,
      this.pbr.commercialPotential,
      this.pbr.strategicAlignment
    ];
    const protectability = [
      this.pbr.isClarity,
      this.pbr.isUniformity,
      this.pbr.isStability,
      this.pbr.isNovelty
    ];
    const ownership = [
      this.pbr.ownershipConfirmation,
      this.pbr.collaboratorRights,
      this.pbr.fundingAgreements
    ];
    return this.wordCount(this.pbr.varietyOverview) <= 200
      && narrative.every((value) => this.wordCount(value) <= 150)
      && ownership.every((value) => value.length <= 1500)
      && Boolean(this.pbr.conclusion)
      && (this.pbr.conclusion !== 'Suitable' || protectability.every(Boolean));
  }

  private wordCount(value: string): number {
    return value.trim().split(/\s+/).filter(Boolean).length;
  }

  markCommented(windowKey: string): void {
    this.commentedWindowKeys.add(windowKey);
  }

  load(): void {
    if (!this.endpoint) return;
    this.loading = true;
    this.error = '';
    this.api.get<WorkflowPage>(this.apiEndpoint).subscribe({
      next: (result) => {
        this.rows = Array.isArray(result) ? result : result.items ?? result.data ?? [result];
        this.loaded = true;
        this.loading = false;
      },
      error: (error: unknown) => {
        console.error(`Could not load ${this.endpoint}`, error);
        this.error = 'Could not load this information. Please retry.';
        this.loading = false;
        this.loaded = true;
      }
    });
  }

  create(): void {
    let payload: unknown;
    try {
      payload = this.isCountrySelection
        ? { countryIds: this.selectedCountryIds }
        : JSON.parse(this.payloadText) as unknown;
    } catch {
      this.error = 'Request data must be valid JSON.';
      return;
    }
    this.loading = true;
    const request = this.actionMethod === 'PUT'
      ? this.api.put(this.apiEndpoint, payload)
      : this.actionMethod === 'PATCH'
        ? this.api.patch(this.apiEndpoint, payload)
        : this.api.post(this.apiEndpoint, payload);
    request.subscribe({
      next: () => {
        this.loading = false;
        this.load();
      },
      error: (error: unknown) => {
        console.error(`Could not create record at ${this.endpoint}`, error);
        this.error = 'The request could not be completed.';
        this.loading = false;
      }
    });
  }

  private loadProtectionMechanisms(): void {
    this.loading = true;
    this.api.get<ProtectionMechanism[]>('/protection-mechanisms').subscribe({
      next: (mechanisms) => {
        this.protectionMechanisms = mechanisms;
        this.loaded = true;
        this.loading = false;
      },
      error: (error: unknown) => {
        console.error('Protection mechanisms could not be loaded', error);
        this.error = 'Could not load protection mechanisms. Please retry.';
        this.loaded = true;
        this.loading = false;
      }
    });
  }

  async createAssessment(): Promise<void> {
    if (!this.recordId || !this.selectedProtectionMechanismId || this.loading) return;
    this.loading = true;
    this.error = '';
    try {
      const response = await firstValueFrom(this.assessments.create(this.recordId, {
        protectionMechanismId: this.selectedProtectionMechanismId
      })) as { assessment?: { id: number } };
      if (!response.assessment?.id) throw new Error('The backend did not return the assessment identifier.');
      await this.router.navigate(['/assessments', response.assessment.id]);
    } catch (error: unknown) {
      console.error('Assessment could not be created', error);
      this.error = 'Could not create the assessment. Confirm the disclosure is submitted and try again.';
    } finally {
      this.loading = false;
    }
  }

  signOff(): void {
    if (!this.recordId || !this.decision) return;
    this.loading = true;
    this.assessments.signOff(this.recordId, {
      decision: this.decision,
      comments: this.decisionComments
    }).subscribe({
      next: () => this.loading = false,
      error: (error: unknown) => {
        console.error('Assessment sign-off failed', error);
        this.error = 'Could not record this decision.';
        this.loading = false;
      }
    });
  }

  savePbr(): void {
    if (!this.recordId) return;
    this.loading = true;
    this.api.put(`/assessments/${this.recordId}/pbr`, this.pbr).subscribe({
      next: () => this.loading = false,
      error: (error: unknown) => {
        console.error('PBR assessment could not be saved', error);
        this.error = 'Could not save the PBR assessment.';
        this.loading = false;
      }
    });
  }
}
