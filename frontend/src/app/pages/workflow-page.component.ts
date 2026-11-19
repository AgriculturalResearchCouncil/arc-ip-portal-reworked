import { ChangeDetectorRef, Component, inject } from '@angular/core';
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
import { DocumentService } from '../core/services/document.service';
import { DocumentUploadComponent } from './documents/document-upload.component';
import { DisclosureAssessmentsComponent } from './disclosures/disclosure-assessments.component';
import { firstValueFrom, Observable } from 'rxjs';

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

interface PortalDocument {
  id: number;
  fileName: string;
  description?: string | null;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  disclosureId?: number | null;
  assessmentId?: number | null;
  patentCaseId?: number | null;
}

@Component({
  standalone: true,
  imports: [
    CommonModule, FormsModule, RouterLink, IonicModule, FileUploadComponent,
    SignaturePadComponent, CountryPickerComponent, WindowCommenterComponent, DocumentUploadComponent,
    DisclosureAssessmentsComponent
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
              <section class="dashboard-links" aria-label="Portal sections">
                <ion-card *ngFor="let link of links" class="dashboard-card"
                  [routerLink]="link.path" button="true">
                  <ion-card-content>
                    <ion-icon [name]="link.icon" aria-hidden="true"></ion-icon>
                    <div class="dashboard-card-copy">
                      <h2>{{ link.label }}</h2>
                      <p>{{ link.description }}</p>
                    </div>
                    <ion-icon name="chevron-forward" class="dashboard-card-arrow" aria-hidden="true"></ion-icon>
                  </ion-card-content>
                </ion-card>
              </section>
            </ng-container>
            <ng-container *ngIf="!dashboard && endpoint">
              <div class="page-toolbar" *ngIf="!canCreate">
                <p *ngIf="isDocuments">Browse, preview and download files linked to disclosures you created or contributed to as an inventor, including their assessments and patent cases.</p>
                <ion-button fill="outline" (click)="load()" [disabled]="loading">
                  <ion-icon name="refresh-outline" slot="start"></ion-icon>
                  {{ loading ? 'Loading…' : 'Refresh' }}
                </ion-button>
              </div>
              <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
              <ng-container *ngIf="rows.length && !canCreate">
                <section *ngIf="isDocuments; else recordCards" aria-label="Uploaded documents">
                <h2 class="document-library-title">Documents for my IP records</h2>
                <div class="document-grid">
                  <ion-card *ngFor="let row of rows" class="document-card">
                    <ion-card-content>
                      <div class="document-card-heading">
                        <div class="document-icon"><ion-icon name="document-text-outline"></ion-icon></div>
                        <div class="document-file">
                          <h2>{{ documentRow(row).fileName }}</h2>
                          <p>{{ formatFileSize(documentRow(row).fileSize) }} · {{ documentRow(row).mimeType }}</p>
                        </div>
                      </div>
                      <p class="document-description" *ngIf="documentRow(row).description">{{ documentRow(row).description }}</p>
                      <div class="document-meta">
                        <span>Uploaded {{ documentRow(row).createdAt | date:'mediumDate' }}</span>
                        <span *ngIf="documentParent(row)">{{ documentParent(row) }}</span>
                      </div>
                      <div class="document-actions">
                        <ion-button fill="outline" size="small" [routerLink]="['/documents', documentRow(row).id, 'view']"
                          [disabled]="!isPdf(row)">
                          <ion-icon name="eye-outline" slot="start"></ion-icon>Preview
                        </ion-button>
                        <ion-button size="small" (click)="downloadDocument(documentRow(row))" [disabled]="downloadingId === documentRow(row).id">
                          <ion-icon name="download-outline" slot="start"></ion-icon>
                          {{ downloadingId === documentRow(row).id ? 'Downloading…' : 'Download' }}
                        </ion-button>
                      </div>
                    </ion-card-content>
                  </ion-card>
                </div>
                </section>
                <ng-template #recordCards>
                  <section class="record-list" aria-label="Records">
                    <ion-card *ngFor="let row of rows" class="record-card">
                      <ion-card-content>
                        <h2>{{ recordTitle(row) }}</h2>
                        <p *ngFor="let field of recordFields(row)" class="record-field">
                          <span>{{ field.label }}</span><strong>{{ field.value }}</strong>
                        </p>
                        <ion-button *ngIf="routePath === 'disclosures' && recordNumber(row) as id"
                          fill="outline" size="small" [routerLink]="['/disclosures', id]">Open disclosure</ion-button>
                        <ion-button *ngIf="routePath === 'assessments' && recordNumber(row) as id"
                          fill="outline" size="small" [routerLink]="['/assessments', id]">Open assessment</ion-button>
                      </ion-card-content>
                    </ion-card>
                  </section>
                </ng-template>
              </ng-container>
              <div class="empty-state" *ngIf="!canCreate && !rows.length && loaded && !error">
                <ion-icon [name]="isDocuments ? 'documents-outline' : 'folder-open-outline'"></ion-icon>
                <h2>{{ isDocuments ? 'No documents yet' : 'No records found' }}</h2>
                <p *ngIf="isDocuments">Documents linked to disclosures you created or are listed on as an inventor will appear here.</p>
              </div>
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
                  <p>This disclosure can be assessed for more than one protection type. Create an assessment for each applicable type.</p>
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
              <app-disclosure-assessments *ngIf="routePath === 'disclosures/' + recordId && canManageAssessments"
                [disclosureId]="recordId" [disclosureStatus]="disclosureStatus"></app-disclosure-assessments>
              <ion-card *ngIf="isNewDisclosure" class="disclosure-form">
                <ion-card-header><ion-card-title>Disclosure form</ion-card-title></ion-card-header>
                <ion-card-content>
                  <p class="form-intro">Provide the project details and everyone who contributed to the intellectual property.</p>
                  <section class="form-section">
                    <h3>Project details</h3>
                    <div class="form-grid">
                      <ion-item><ion-input type="date" label="Disclosure date" labelPlacement="stacked" [(ngModel)]="disclosure.date"></ion-input></ion-item>
                      <ion-item><ion-input label="Campus" labelPlacement="stacked" [(ngModel)]="disclosure.campusName"></ion-input></ion-item>
                      <ion-item><ion-input label="Senior research manager / equivalent" labelPlacement="stacked" [(ngModel)]="disclosure.seniorResearchManagerName"></ion-input></ion-item>
                      <ion-item><ion-input label="Invention title" labelPlacement="stacked" [(ngModel)]="disclosure.title" required></ion-input></ion-item>
                      <ion-item><ion-input label="Project name" labelPlacement="stacked" [(ngModel)]="disclosure.projectName" required></ion-input></ion-item>
                      <ion-item><ion-input label="Project code" labelPlacement="stacked" [(ngModel)]="disclosure.projectCode"></ion-input></ion-item>
                    </div>
                    <ion-item><ion-textarea label="Broad project description" labelPlacement="stacked" [(ngModel)]="disclosure.broadDescription" [autoGrow]="true"></ion-textarea></ion-item>
                    <ion-item><ion-textarea label="Summary of new IP" labelPlacement="stacked" [(ngModel)]="disclosure.summaryNewIP" [autoGrow]="true"></ion-textarea></ion-item>
                  </section>
                  <section class="form-section">
                  <div class="section-heading">
                    <div><h3>Inventors and enablers</h3><p>Add each contributor and their share of the work.</p></div>
                    <ion-button fill="outline" size="small" (click)="addInventor()">Add inventor</ion-button>
                  </div>
                  <ion-card *ngFor="let inventor of inventors; let i = index" class="contributor-card">
                    <ion-card-content>
                      <div class="form-grid">
                        <ion-item><ion-input label="Full name" labelPlacement="stacked" [(ngModel)]="inventor.fullName"></ion-input></ion-item>
                        <ion-item><ion-input label="Campus / company" labelPlacement="stacked" [(ngModel)]="inventor.campusCompany"></ion-input></ion-item>
                        <ion-item><ion-input label="Nationality" labelPlacement="stacked" [(ngModel)]="inventor.nationality"></ion-input></ion-item>
                        <ion-item><ion-input type="number" label="Contribution percentage" labelPlacement="stacked"
                          [(ngModel)]="inventor.contributionPercent" min="0" max="100"></ion-input></ion-item>
                      </div>
                      <app-signature-pad (signature)="setInventorSignature(i, $event)"></app-signature-pad>
                      <div class="contributor-actions" *ngIf="inventors.length > 1">
                        <ion-button size="small" color="medium" fill="clear" (click)="removeInventor(i)">Remove inventor</ion-button>
                      </div>
                    </ion-card-content>
                  </ion-card>
                  </section>
                  <section class="form-section">
                  <div class="section-heading">
                    <div><h3>External parties</h3><p>Include any external collaborators, if applicable.</p></div>
                    <ion-button fill="outline" size="small" (click)="addExternalParty()">Add external party</ion-button>
                  </div>
                  <ion-card *ngFor="let party of externalParties; let i = index" class="contributor-card">
                    <ion-card-content>
                      <div class="form-grid">
                        <ion-item><ion-input label="Name" labelPlacement="stacked" [(ngModel)]="party.fullName"></ion-input></ion-item>
                        <ion-item><ion-input label="Company" labelPlacement="stacked" [(ngModel)]="party.company"></ion-input></ion-item>
                        <ion-item><ion-input label="Capacity" labelPlacement="stacked" [(ngModel)]="party.capacity"></ion-input></ion-item>
                      </div>
                      <div class="contributor-actions">
                        <ion-button size="small" color="medium" fill="clear" (click)="removeExternalParty(i)">Remove party</ion-button>
                      </div>
                    </ion-card-content>
                  </ion-card>
                  </section>
                  <section class="form-section">
                    <h3>Technical description</h3>
                    <p class="section-description">Describe the invention in enough detail for the IP team and a patent or PBR specialist to assess it. Attach diagrams and supporting documents after saving the draft.</p>
                    <ion-item><ion-textarea label="Prior art and its limitations" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.priorArtDescription" [autoGrow]="true"></ion-textarea></ion-item>
                    <ion-item><ion-textarea label="Purpose of the invention and advantages over prior art" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.purposeOfInvention" [autoGrow]="true"></ion-textarea></ion-item>
                    <ion-item><ion-textarea label="Detailed description of the invention, process, method or system" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.inventionDescription" [autoGrow]="true"></ion-textarea></ion-item>
                    <ion-item><ion-textarea label="Examples and experimental data" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.examples" [autoGrow]="true"></ion-textarea></ion-item>
                    <ion-item><ion-textarea label="Drawings, diagrams or schematics to include" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.drawingsDiagrams" [autoGrow]="true"></ion-textarea></ion-item>
                    <div class="form-grid">
                      <ion-item><ion-textarea label="Estimated South African market size (R)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.marketSize" [autoGrow]="true"></ion-textarea></ion-item>
                      <ion-item><ion-textarea label="Potential users or customers" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.potentialUsers" [autoGrow]="true"></ion-textarea></ion-item>
                    </div>
                    <ion-item><ion-textarea label="Further work required to prove the invention" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.furtherWork" [autoGrow]="true"></ion-textarea></ion-item>
                  </section>
                  <section class="form-section">
                    <h3>Disclosure, use and related work</h3>
                    <ion-item><ion-textarea label="Previous disclosure (type, date and supporting copy, if available)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.priorDisclosure" [autoGrow]="true"></ion-textarea></ion-item>
                    <ion-item><ion-textarea label="Planned publication or disclosure in the next six months (type and date)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.plannedDisclosure" [autoGrow]="true"></ion-textarea></ion-item>
                    <ion-item><ion-textarea label="Public use or sale, including tests or experiments (describe and date)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.publicUseOrSale" [autoGrow]="true"></ion-textarea></ion-item>
                    <ion-item><ion-textarea label="Related developments by others (include citations)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.relatedDevelopments" [autoGrow]="true"></ion-textarea></ion-item>
                    <ion-item><ion-textarea label="Other persons or companies who may claim to have supported the research" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.otherResearchSupport" [autoGrow]="true"></ion-textarea></ion-item>
                    <ion-item><ion-textarea label="Agreements that may affect commercial use (research, material transfer, NDA or funding)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.relevantAgreements" [autoGrow]="true"></ion-textarea></ion-item>
                  </section>
                  <section class="form-section declaration-section">
                    <h3>Declaration</h3>
                    <p class="section-description">By confirming, the inventors and enablers declare that this is a full and complete disclosure of the IP developed in the project in the course and scope of their ARC employment.</p>
                    <div class="form-grid">
                      <ion-item><ion-input type="date" label="Declaration date" labelPlacement="stacked" [(ngModel)]="disclosure.declarationDate"></ion-input></ion-item>
                      <ion-item><ion-input label="Place" labelPlacement="stacked" [(ngModel)]="disclosure.declarationPlace"></ion-input></ion-item>
                    </div>
                    <ion-item lines="none" class="declaration-check">
                      <ion-checkbox slot="start" [(ngModel)]="disclosure.declarationConfirmed"></ion-checkbox>
                      <ion-label>I confirm the declaration on behalf of the listed inventors and enablers.</ion-label>
                    </ion-item>
                  </section>
                  <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
                  <ion-note color="warning" *ngIf="!disclosureFormValid">Add an invention title and project name, complete the declaration, and ensure inventor signatures and contributions total 100%.</ion-note>
                  <div class="form-actions">
                    <ion-button class="primary-form-action" (click)="createDisclosure()" [disabled]="loading || !disclosureFormValid">
                      {{ loading ? 'Saving…' : 'Save draft' }}
                    </ion-button>
                  </div>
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
              <div class="section-heading upload-heading">
                <div><h2>Upload a document</h2><p>Choose an IP record and add a supporting document.</p></div>
              </div>
              <app-document-upload class="document-upload" (uploaded)="load()"></app-document-upload>
            </section>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `,
  styles: [`
    .dashboard-links { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:16px; margin-top:20px; }
    .dashboard-card { margin:0; cursor:pointer; transition:background-color 160ms ease, box-shadow 160ms ease, transform 160ms ease; }
    .dashboard-card:hover { background:var(--app-surface-hover); box-shadow:var(--app-shadow-md); transform:translateY(-2px); }
    .dashboard-card ion-card-content { display:flex; align-items:center; gap:16px; min-height:92px; }
    .dashboard-card ion-card-content > ion-icon:first-child { color:var(--ion-color-primary); font-size:26px; }
    .dashboard-card-copy { flex:1; }
    .dashboard-card-copy h2 { margin:0; color:var(--app-text); font-size:15px; font-weight:650; }
    .dashboard-card-copy p { margin:6px 0 0; color:var(--app-text-muted); font-size:12px; line-height:1.45; }
    .dashboard-card .dashboard-card-arrow { color:var(--app-text-muted); font-size:18px; }
    .disclosure-form { max-width:1000px; margin:20px auto; }
    .disclosure-form > ion-card-header { border-bottom:0; padding-bottom:4px; }
    .disclosure-form > ion-card-content { padding-top:8px; }
    .form-intro,.section-heading p,.section-description { color:var(--app-text-secondary); font-size:13px; line-height:1.5; }
    .form-intro { margin:0 0 24px; }
    .form-section { padding:20px 0; border-top:1px solid var(--app-border-light); }
    .form-section h3 { margin:0 0 16px; color:var(--app-text); font-size:15px; font-weight:650; }
    .section-description { margin:-8px 0 16px; }
    .section-heading { display:flex; justify-content:space-between; align-items:center; gap:16px; margin-bottom:16px; }
    .section-heading h3,.section-heading p { margin:0; }
    .section-heading p { margin-top:4px; }
    .form-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px 16px; }
    .form-grid ion-item,.disclosure-form > ion-card-content > ion-item { --background:var(--app-background-secondary); --border-color:var(--app-border); --padding-start:12px; margin-bottom:12px; }
    .contributor-card { margin:0 0 12px; border-color:var(--app-border-light); box-shadow:var(--app-shadow-sm); }
    .contributor-card ion-card-content { padding:16px; }
    .contributor-actions { display:flex; justify-content:flex-end; padding-top:8px; }
    .declaration-check { --background:transparent; --padding-start:0; }
    .form-actions { display:flex; justify-content:flex-end; padding-top:16px; margin-top:16px; border-top:1px solid var(--app-border-light); }
    .form-actions ion-button { min-width:140px; margin:0; }
    .page-toolbar { display:flex; align-items:center; justify-content:space-between; gap:16px; margin-bottom:18px; }
    .page-toolbar p,.upload-heading p { margin:0; color:var(--app-text-secondary); font-size:13px; }
    .page-toolbar ion-button { flex:none; }
    .document-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:16px; }
    .document-library-title { margin:0 0 16px; color:var(--app-text); font-size:16px; font-weight:650; }
    .document-description { color:var(--app-text-secondary); font-size:13px; white-space:pre-wrap; overflow-wrap:anywhere; }
    .document-card { margin:0; box-shadow:var(--app-shadow-sm); transition:box-shadow 180ms ease, transform 180ms ease; }
    .document-card:hover,.record-card:hover { box-shadow:var(--app-shadow-md); transform:translateY(-2px); }
    .document-card ion-card-content { padding:18px; }
    .document-card-heading { display:flex; align-items:center; gap:12px; min-width:0; }
    .document-icon { display:grid; place-items:center; width:42px; height:42px; flex:none; background:#edf4ee; color:var(--ion-color-primary); }
    .document-icon ion-icon { font-size:22px; }
    .document-file { min-width:0; }
    .document-file h2 { overflow:hidden; margin:0; color:var(--app-text); font-size:14px; font-weight:650; text-overflow:ellipsis; white-space:nowrap; }
    .document-file p { overflow:hidden; margin:5px 0 0; color:var(--app-text-muted); font-size:11px; text-overflow:ellipsis; white-space:nowrap; }
    .document-meta { display:flex; flex-wrap:wrap; gap:6px 12px; margin:16px 0; padding-top:12px; border-top:1px solid var(--app-border-light); color:var(--app-text-secondary); font-size:12px; }
    .document-actions { display:flex; justify-content:flex-end; gap:8px; }
    .document-actions ion-button { margin:0; }
    .record-list { display:grid; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); gap:16px; }
    .record-card { margin:0; box-shadow:var(--app-shadow-sm); transition:box-shadow 180ms ease, transform 180ms ease; }
    .record-card ion-card-content { padding:18px; }
    .record-card h2 { margin:0 0 12px; color:var(--app-text); font-size:15px; font-weight:650; }
    .record-field { display:flex; justify-content:space-between; gap:14px; margin:8px 0 0; color:var(--app-text-secondary); font-size:12px; }
    .record-field strong { color:var(--app-text); font-weight:550; text-align:right; overflow-wrap:anywhere; }
    .empty-state { display:flex; align-items:center; flex-direction:column; padding:40px 20px; color:var(--app-text-muted); text-align:center; }
    .empty-state ion-icon { color:var(--ion-color-primary-tint); font-size:36px; }
    .empty-state h2 { margin:12px 0 4px; color:var(--app-text); font-size:16px; }
    .empty-state p { margin:0; font-size:13px; }
    .upload-heading { margin:26px 0 14px; padding-top:20px; border-top:1px solid var(--app-border-light); }
    .upload-heading h2 { margin:0 0 5px; color:var(--app-text); font-size:16px; }
    .document-upload { display:block; padding:16px; border:1px solid var(--app-border); background:var(--app-background-secondary); }
    @media (max-width:640px) { .form-grid { grid-template-columns:1fr; gap:0; } .section-heading { align-items:flex-start; flex-direction:column; } .section-heading ion-button { align-self:flex-end; } .form-actions ion-button { width:100%; } .page-toolbar { align-items:flex-start; flex-direction:column; } .page-toolbar ion-button { align-self:flex-end; } .document-grid,.record-list { grid-template-columns:1fr; } }
  `]
})
export class WorkflowPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ApiService);
  private readonly assessments = inject(AssessmentService);
  private readonly documents = inject(DocumentService);
  private readonly changeDetector = inject(ChangeDetectorRef);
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
  readonly isDocuments = this.routePath === 'documents';
  get canManageAssessments(): boolean {
    return this.auth.user?.roles.some((role) => ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'].includes(role)) ?? false;
  }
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
    campusName: '',
    seniorResearchManagerName: '',
    title: '',
    projectName: '',
    projectCode: '',
    broadDescription: '',
    summaryNewIP: '',
    declarationDate: new Date().toISOString().slice(0, 10),
    declarationPlace: '',
    declarationConfirmed: false,
    technicalDetails: {
      priorArtDescription: '',
      purposeOfInvention: '',
      inventionDescription: '',
      examples: '',
      drawingsDiagrams: '',
      marketSize: '',
      potentialUsers: '',
      furtherWork: '',
      priorDisclosure: '',
      plannedDisclosure: '',
      publicUseOrSale: '',
      relatedDevelopments: '',
      otherResearchSupport: '',
      relevantAgreements: ''
    }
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
    { path: '/disclosures', label: 'Disclosures', description: 'View and manage submitted IP disclosures.', icon: 'document-text-outline' },
    { path: '/disclosures/new', label: 'Create disclosure', description: 'Record a new invention or research output.', icon: 'create-outline' },
    { path: '/assessments', label: 'Assessments', description: 'Review IP assessments and recommendations.', icon: 'shield-checkmark-outline' },
    { path: '/pbr', label: 'Plant Breeder’s Rights', description: 'Manage PBR reviews and protection strategy.', icon: 'ribbon-outline' },
    { path: '/patents', label: 'Patents', description: 'Track patent reviews, filings and actions.', icon: 'folder-open-outline' },
    { path: '/documents', label: 'Documents', description: 'Upload and find supporting documents.', icon: 'documents-outline' },
    { path: '/notifications', label: 'Notifications', description: 'See updates and outstanding actions.', icon: 'notifications-outline' }
  ];
  rows: unknown[] = [];
  loading = false;
  loaded = false;
  error = '';
  payloadText = '{}';
  downloadingId: number | null = null;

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
      && this.disclosure.title.trim().length > 0
      && this.disclosure.declarationConfirmed
      && this.disclosure.declarationPlace.trim().length > 0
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
    const request: Observable<WorkflowPage | unknown[]> = this.isDocuments
      ? this.documents.list('mine')
      : this.api.get<WorkflowPage>(this.apiEndpoint);
    request.subscribe({
      next: (result) => {
        this.rows = Array.isArray(result) ? result : result.items ?? result.data
          ?? (this.isDisclosure && this.recordId && result['disclosure'] ? [result['disclosure']] : [result]);
        this.loaded = true;
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error(`Could not load ${this.endpoint}`, error);
        this.error = 'Could not load this information. Please retry.';
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
      }
    });
  }

  documentRow(row: unknown): PortalDocument {
    return row as PortalDocument;
  }

  recordNumber(row: unknown): number | null {
    const id = this.asRecord(row)['id'];
    return typeof id === 'number' && Number.isInteger(id) && id > 0 ? id : null;
  }

  get disclosureStatus(): string {
    const status = this.asRecord(this.rows[0])['status'];
    return typeof status === 'string' ? status : '';
  }

  recordTitle(row: unknown): string {
    const record = this.asRecord(row);
    for (const key of ['title', 'fileName', 'projectName', 'name', 'displayName', 'email', 'caseType', 'status']) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) return value;
    }
    const id = record['id'];
    return typeof id === 'number' ? `Record #${id}` : 'Record';
  }

  recordFields(row: unknown): Array<{ label: string; value: string }> {
    const hidden = new Set(['id', 'fileData', 'storagePath', 'createdBy', 'updatedAt']);
    return Object.entries(this.asRecord(row))
      .filter(([key, value]) => !hidden.has(key) && value !== null && value !== undefined && typeof value !== 'object')
      .slice(0, 5)
      .map(([key, value]) => ({
        label: key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (letter) => letter.toUpperCase()),
        value: typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)
      }));
  }

  documentParent(row: unknown): string {
    const document = this.documentRow(row);
    if (document.disclosureId) return `Disclosure #${document.disclosureId}`;
    if (document.assessmentId) return `Assessment #${document.assessmentId}`;
    if (document.patentCaseId) return `Patent case #${document.patentCaseId}`;
    return '';
  }

  formatFileSize(size: number): string {
    if (!Number.isFinite(size) || size < 0) return 'Size unavailable';
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  isPdf(row: unknown): boolean {
    return this.documentRow(row).mimeType === 'application/pdf';
  }

  downloadDocument(document: PortalDocument): void {
    if (this.downloadingId !== null) return;
    this.downloadingId = document.id;
    this.documents.download(document.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const anchor = window.document.createElement('a');
        anchor.href = url;
        anchor.download = document.fileName;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.downloadingId = null;
      },
      error: (error: unknown) => {
        console.error('Document download failed', error);
        this.error = 'Could not download this document.';
        this.downloadingId = null;
      }
    });
  }

  private asRecord(row: unknown): Record<string, unknown> {
    return row && typeof row === 'object' && !Array.isArray(row)
      ? row as Record<string, unknown>
      : {};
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
