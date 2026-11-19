import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { IonicModule } from '@ionic/angular';
import { ApiService } from '../core/api/api.service';
import { AuthService } from '../core/auth/auth.service';
import { AssessmentService } from '../core/services/assessment.service';
import { FileUploadComponent } from '../shared/file-upload.component';
import { SignaturePadComponent } from '../shared/signature-pad.component';
import { CountryPickerComponent } from '../shared/country-picker.component';
import { commentWindowLabels, WindowCommenterComponent } from '../shared/window-commenter.component';
import { DocumentService } from '../core/services/document.service';
import { DocumentUploadComponent } from './documents/document-upload.component';
import { DisclosureAssessmentsComponent } from './disclosures/disclosure-assessments.component';
import { DisclosureContextComponent } from './disclosures/disclosure-context.component';
import { firstValueFrom, Observable } from 'rxjs';
import { isProtectionWorkflow, protectionTypes } from './protection-types';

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

interface RecordTableColumn {
  key: string;
  label: string;
  format?: 'date' | 'status';
}

const recordTableColumns: Record<string, RecordTableColumn[]> = {
  disclosures: [
    { key: 'projectName', label: 'Project' }, { key: 'requestedProtectionMechanismName', label: 'Requested protection' },
    { key: 'status', label: 'Status', format: 'status' }, { key: 'createdByName', label: 'Created by' },
    { key: 'createdAt', label: 'Created', format: 'date' }
  ],
  assessments: [
    { key: 'mechanismName', label: 'Protection type' }, { key: 'assessorName', label: 'Assessor' },
    { key: 'status', label: 'Status', format: 'status' }, { key: 'decision', label: 'Decision', format: 'status' },
    { key: 'createdAt', label: 'Created', format: 'date' }
  ],
  patents: [
    { key: 'caseType', label: 'Case type', format: 'status' }, { key: 'phase', label: 'Phase', format: 'status' },
    { key: 'applicationNumber', label: 'Application number' }, { key: 'status', label: 'Status', format: 'status' },
    { key: 'filingDate', label: 'Filed', format: 'date' }
  ],
  'patents/renewals': [
    { key: 'renewalYear', label: 'Renewal year' }, { key: 'applicationNumber', label: 'Application number' },
    { key: 'grantNumber', label: 'Grant number' }, { key: 'status', label: 'Status', format: 'status' },
    { key: 'paidAt', label: 'Paid', format: 'date' }
  ],
  pbr: [
    { key: 'applicationNumber', label: 'Application number' }, { key: 'status', label: 'Status', format: 'status' },
    { key: 'filedAt', label: 'Filed', format: 'date' }, { key: 'submittedAt', label: 'Submitted', format: 'date' },
    { key: 'createdAt', label: 'Created', format: 'date' }
  ]
};

interface PortalDocument {
  id: number;
  fileName: string;
  description?: string | null;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  uploadedByName?: string | null;
  disclosureId?: number | null;
  assessmentId?: number | null;
  patentCaseId?: number | null;
}

@Component({
  standalone: true,
  imports: [
    CommonModule, FormsModule, RouterLink, IonicModule, FileUploadComponent,
    SignaturePadComponent, CountryPickerComponent, WindowCommenterComponent, DocumentUploadComponent,
    DisclosureAssessmentsComponent, DisclosureContextComponent
  ],
  template: `
    <ion-content>
      <main class="page-content" [class.dashboard-page]="dashboard">
        <ion-card>
          <ion-card-header class="page-card-header">
            <div class="page-card-heading" [class.resource-heading]="isDocuments">
              <span class="resource-eyebrow" *ngIf="isDocuments">Resources</span>
              <ion-card-title>{{ pageTitle }}</ion-card-title>
              <ion-card-subtitle *ngIf="assetSubtitle as subtitle">[{{ subtitle }}]</ion-card-subtitle>
              <ion-card-subtitle *ngIf="isDocuments">Supporting documents for your IP records</ion-card-subtitle>
            </div>
            <div class="page-card-actions" *ngIf="!dashboard && endpoint && !canCreate">
              <ion-button *ngIf="routePath === 'disclosures'" [routerLink]="['/disclosures/new']">New disclosure</ion-button>
              <ion-button fill="outline" (click)="load()" [disabled]="loading">
                <ion-icon name="refresh-outline" slot="start"></ion-icon>
                {{ loading ? 'Loading…' : 'Refresh' }}
              </ion-button>
            </div>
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
              <div class="page-toolbar" *ngIf="!canCreate && (isDocuments || routePath === 'disclosures')">
                <p *ngIf="isDocuments">Browse, preview and download files linked to disclosures you created or contributed to as an inventor, including their assessments and patent cases.</p>
                <p *ngIf="routePath === 'disclosures'">Use one ARC IP Disclosure Form for all applicable protection types.</p>
              </div>
              <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
              <ng-container *ngIf="rows.length && !canCreate">
                <section *ngIf="isDocuments; else recordCards" class="document-library" aria-label="Uploaded documents">
                <h2 class="document-library-title">Documents for my IP records</h2>
                <div class="record-table-wrap data-table-container">
                  <table class="record-table">
                    <caption class="table-caption">Documents for my IP records</caption>
                    <thead><tr>
                      <th scope="col">File</th><th scope="col">Description</th><th scope="col">Size</th>
                      <th scope="col">File type</th><th scope="col">Uploaded by</th><th scope="col">Uploaded</th><th scope="col">Linked record</th>
                      <th scope="col">Actions</th>
                    </tr></thead>
                    <tbody>
                      <tr *ngFor="let row of rows">
                        <th scope="row">{{ documentRow(row).fileName }}</th>
                        <td class="document-description">{{ documentRow(row).description || '—' }}</td>
                        <td>{{ formatFileSize(documentRow(row).fileSize) }}</td>
                        <td>{{ documentRow(row).mimeType }}</td>
                        <td>{{ documentRow(row).uploadedByName || 'Not available' }}</td>
                        <td>{{ documentRow(row).createdAt | date:'mediumDate' }}</td>
                        <td>{{ documentParent(row) || '—' }}</td>
                        <td>
                          <div class="document-actions">
                            <ion-button fill="outline" size="small" [routerLink]="['/documents', documentRow(row).id, 'view']"
                              [disabled]="!isPdf(row)" [attr.aria-label]="'Preview ' + documentRow(row).fileName">
                              <ion-icon name="eye-outline" slot="start"></ion-icon>Preview
                            </ion-button>
                            <ion-button size="small" (click)="downloadDocument(documentRow(row))"
                              [disabled]="downloadingId !== null" [attr.aria-label]="'Download ' + documentRow(row).fileName">
                              <ion-icon name="download-outline" slot="start"></ion-icon>
                              {{ downloadingId === documentRow(row).id ? 'Downloading…' : 'Download' }}
                            </ion-button>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                </section>
                <ng-template #recordCards>
                  <div *ngIf="isRecordTable; else genericRecords" class="record-table-wrap data-table-container">
                    <table class="record-table">
                      <caption class="table-caption">{{ title }} records</caption>
                      <thead><tr>
                        <th scope="col">{{ recordTableTitle }}</th>
                        <th *ngFor="let column of recordTableColumns" scope="col">{{ column.label }}</th>
                        <th scope="col">Details</th>
                      </tr></thead>
                      <tbody>
                        <tr *ngFor="let row of rows">
                          <th scope="row"><span class="record-name">{{ recordTitle(row) }}</span><small *ngIf="recordNumber(row) as id">#{{ id }}</small></th>
                          <td *ngFor="let column of recordTableColumns">
                            <span [class.record-status]="column.format === 'status' && recordFieldValue(row, column) !== '—'">{{ recordFieldValue(row, column) }}</span>
                          </td>
                          <td>
                            <ion-button *ngIf="recordDetailLink(row) as link" fill="outline" size="small" [routerLink]="link">Open details</ion-button>
                            <span *ngIf="!recordDetailLink(row)">Unavailable</span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <ng-template #genericRecords>
                  <section class="record-list" aria-label="Records">
                    <ion-card *ngFor="let row of rows" class="record-card">
                      <ion-card-content>
                        <h2>{{ recordTitle(row) }}</h2>
                        <p *ngIf="routePath === 'disclosures' && requestedType(row) as type" class="assessment-completion">Requested protection type: {{ type }}</p>
                        <p *ngFor="let field of recordFields(row)" class="record-field">
                          <span>{{ field.label }}</span><strong>{{ field.value }}</strong>
                        </p>
                        <ion-button *ngIf="routePath === 'disclosures' && recordNumber(row) as id"
                          fill="outline" size="small" [routerLink]="['/disclosures', id]">Open disclosure</ion-button>
                        <ion-button *ngIf="routePath === 'assessments' && recordNumber(row) as id"
                          fill="outline" size="small" [routerLink]="['/assessments', id]">Open assessment</ion-button>
                        <ion-button *ngIf="routePath === 'patents' && recordNumber(row) as id"
                          fill="outline" size="small" [routerLink]="['/patents/cases', id]">Open patent case</ion-button>
                      </ion-card-content>
                    </ion-card>
                  </section>
                  </ng-template>
                </ng-template>
              </ng-container>
              <div class="empty-state" *ngIf="!canCreate && !rows.length && loaded && !error">
                <ion-icon [name]="isDocuments ? 'documents-outline' : 'folder-open-outline'"></ion-icon>
                <h2>{{ isDocuments ? 'No documents yet' : 'No records found' }}</h2>
                <p *ngIf="isDocuments">Documents linked to disclosures you created or are listed on as an inventor will appear here.</p>
              </div>
              <ion-card *ngIf="isAssessmentSubmit">
                <ion-card-content>
                  <p>This sends the assessment to senior management for review. Check that the assessment and relevant comments are complete first.</p>
                  <ion-note color="warning">The system does not yet verify all required assessment work before submission.</ion-note>
                  <ion-button (click)="submitAssessment()" [disabled]="loading">Submit for senior review</ion-button>
                </ion-card-content>
              </ion-card>
              <ion-accordion-group *ngIf="canCreate && !isCountrySelection && !isNewDisclosure && !isAssessmentCreation && !isAssessmentSubmit && (!isPatentAssessment || assessmentEditable)">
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
                  <ion-note *ngIf="!protectionMechanisms.length && loaded && !error">No active protection mechanisms are available.</ion-note>
                  <ion-button (click)="createAssessment()"
                    [disabled]="loading || !selectedProtectionMechanismId">
                    Create assessment
                  </ion-button>
                </ion-card-content>
              </ion-card>
            </ng-container>
            <section *ngIf="isDisclosure">
              <div *ngIf="routePath === 'disclosures/' + recordId && disclosureStatus === 'DRAFT'" class="form-actions">
                <ion-button (click)="submitDisclosure()" [disabled]="loading">Submit disclosure</ion-button>
              </div>
              <app-disclosure-assessments *ngIf="routePath === 'disclosures/' + recordId && canManageAssessments"
                [disclosureId]="recordId" [disclosureStatus]="disclosureStatus"></app-disclosure-assessments>
              <app-disclosure-context *ngIf="routePath === 'disclosures/' + recordId"
                [disclosureId]="recordId"></app-disclosure-context>
              <ion-card *ngIf="isNewDisclosure" class="disclosure-form">
                <ion-card-header><ion-card-title>{{ disclosureFormTitle }}</ion-card-title></ion-card-header>
                <ion-card-content>
                  <p class="form-intro">Select the primary protection type you are requesting. The IP team can assess this disclosure for additional types after submission.</p>
                  <ion-item>
                    <ion-select label="Requested protection type" labelPlacement="stacked" placeholder="Select a protection type"
                      [disabled]="!!workflowProtectionCode"
                      [(ngModel)]="selectedProtectionMechanismId" required>
                      <ion-select-option *ngFor="let mechanism of protectionMechanisms" [value]="mechanism.id">
                        {{ mechanism.name }}
                      </ion-select-option>
                    </ion-select>
                  </ion-item>
                  <ion-note *ngIf="workflowProtectionCode">This protection type is set by the selected workflow.</ion-note>
                  <ion-note *ngIf="loading && !protectionMechanisms.length">Loading protection types…</ion-note>
                  <ion-note *ngIf="loaded && !loading && !error && !protectionMechanisms.length">No active protection types are available. Contact an administrator.</ion-note>
                  <ion-button *ngIf="error && (!protectionMechanisms.length || (workflowProtectionCode && !selectedProtectionMechanismId))" fill="clear" (click)="loadProtectionMechanisms()">Retry loading protection types</ion-button>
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
                  <ion-note color="warning" *ngIf="!disclosureFormValid">Select a protection type, add an invention title and project name, complete the declaration, and ensure inventor signatures and contributions total 100%.</ion-note>
                  <div class="form-actions">
                    <ion-button class="primary-form-action" (click)="createDisclosure()" [disabled]="loading || !disclosureFormValid">
                      {{ loading ? 'Saving…' : 'Save draft' }}
                    </ion-button>
                  </div>
                </ion-card-content>
              </ion-card>
              <app-file-upload *ngIf="recordId" [endpointMetadata]="uploadMetadata"
                [uploadPath]="uploadPath" [allowedMimeTypes]="uploadMimeTypes"></app-file-upload>
            </section>
            <section *ngIf="isAssessment && recordId">
              <p *ngIf="routePath === 'assessments/' + recordId && assessmentStatus" class="assessment-completion">
                {{ assessmentStatus === 'SIGNED_OFF' ? 'Assessment complete (signed off)' : 'Assessment not complete' }}
              </p>
              <app-disclosure-context [assessmentId]="recordId"></app-disclosure-context>
              <div *ngIf="routePath === 'assessments/' + recordId" class="workflow-actions">
                <p *ngIf="assessmentStatus === 'IN_PROGRESS'">In progress: the IP team should complete the relevant assessment before submitting it for senior review.</p>
                <p *ngIf="assessmentStatus === 'SUBMITTED'">Submitted: a senior manager can review the assessment and record a decision.</p>
                <p *ngIf="assessmentStatus === 'SIGNED_OFF'">A senior-manager decision has been recorded. Follow-up workflow actions are not yet fully enforced.</p>
                <ion-note color="warning">Assessment completion and correction gateways are not yet fully enforced. Check all work before proceeding.</ion-note>
                <ion-button *ngIf="assessmentMechanism === 'PBR'" fill="outline" [routerLink]="['/pbr/assessment', recordId]">Open PBR assessment</ion-button>
                <ion-button *ngIf="assessmentMechanism === 'PATENT'" fill="outline" [routerLink]="['/patents/assessment', recordId]">Open prior-art assessment</ion-button>
                <ion-button *ngIf="assessmentStatus === 'IN_PROGRESS'" fill="outline" [routerLink]="['/assessments', recordId, 'submit']">Submit for senior review</ion-button>
              </div>
              <ion-card *ngIf="assessmentEditable && auth.user?.roles?.includes('SENIOR_MANAGER')">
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
                  <p *ngIf="assessmentStatus !== 'SUBMITTED'">Submit the assessment before recording senior sign-off.</p>
                  <p *ngIf="missingCommentLabels.length">Comments required on this page: {{ missingCommentLabels.join(', ') }}. Other assessment sections may also require comments.</p>
                  <p *ngIf="!decisionComments.trim()">Enter decision comments before sign-off.</p>
                  <ion-button (click)="signOff()" [disabled]="!decision || !decisionComments.trim() || loading || !hasRequiredComments || assessmentStatus !== 'SUBMITTED'">Record decision</ion-button>
                </ion-card-content>
              </ion-card>
              <h2>Assessment window comments</h2>
              <app-window-commenter *ngFor="let window of assessmentWindows"
                [assessmentId]="recordId" [windowKey]="window" [readOnly]="!assessmentEditable"
                (commentAdded)="markCommented($event)"></app-window-commenter>
              <app-file-upload *ngIf="assessmentEditable" [endpointMetadata]="uploadMetadata" [allowedMimeTypes]="uploadMimeTypes"></app-file-upload>
            </section>
            <section *ngIf="isPbrAssessment && recordId">
              <p *ngIf="assessmentStatus" class="assessment-completion">
                {{ assessmentStatus === 'SIGNED_OFF' ? 'Assessment complete (signed off)' : 'Assessment not complete' }}
              </p>
              <p *ngIf="assessmentStatus === 'SIGNED_OFF'">This assessment is signed off. The saved PBR details are not yet available in a read-only form; comments remain visible below.</p>
              <app-disclosure-context [assessmentId]="recordId"></app-disclosure-context>
              <ion-card *ngIf="assessmentEditable">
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
                [assessmentId]="recordId" [windowKey]="window" [readOnly]="!assessmentEditable"
                (commentAdded)="markCommented($event)"></app-window-commenter>
              <ion-card *ngIf="assessmentEditable && auth.user?.roles?.includes('SENIOR_MANAGER')">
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
                  <p *ngIf="assessmentStatus !== 'SUBMITTED'">Submit the assessment before recording senior sign-off.</p>
                  <p *ngIf="missingCommentLabels.length">Comments required on this page: {{ missingCommentLabels.join(', ') }}. Other assessment sections may also require comments.</p>
                  <p *ngIf="!decisionComments.trim()">Enter decision comments before sign-off.</p>
                  <ion-button (click)="signOff()" [disabled]="!decision || !decisionComments.trim() || loading || !hasRequiredComments || assessmentStatus !== 'SUBMITTED'">Record decision</ion-button>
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
              <p *ngIf="isPatentAssessment && patentAssessmentStatus" class="assessment-completion">
                {{ patentAssessmentStatus === 'SIGNED_OFF' ? 'Assessment complete (signed off)' : 'Assessment not complete' }}
              </p>
              <app-disclosure-context *ngIf="routePath === 'patents/assessment/' + recordId"
                [assessmentId]="recordId"></app-disclosure-context>
              <h2>Prior-art / case documents</h2>
              <app-file-upload *ngIf="!isPatentAssessment || assessmentEditable" [uploadPath]="uploadPath" [endpointMetadata]="uploadMetadata"
                [allowedMimeTypes]="uploadMimeTypes"></app-file-upload>
              <app-window-commenter *ngFor="let window of patentWindows"
                [assessmentId]="recordId" [windowKey]="window" [readOnly]="isPatentAssessment && !assessmentEditable"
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
    .dashboard-page { max-width:none; }
    .dashboard-links { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:16px; margin-top:20px; }
    .dashboard-card { margin:0; cursor:pointer; transition:background-color 160ms ease, box-shadow 160ms ease, transform 160ms ease; }
    .dashboard-card:hover { background:var(--app-surface-hover); box-shadow:var(--app-shadow-md); transform:translateY(-2px); }
    .dashboard-card ion-card-content { display:flex; align-items:center; gap:16px; min-height:92px; }
    .dashboard-card ion-card-content > ion-icon:first-child { color:var(--ion-color-primary); font-size:26px; }
    .dashboard-card-copy { flex:1; min-width:0; overflow-wrap:anywhere; }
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
    .page-toolbar { margin-bottom:0; }
    .page-toolbar p,.upload-heading p { margin:0; color:var(--app-text-secondary); font-size:13px; }
    .document-library { margin-top:24px; padding-top:22px; border-top:1px solid var(--app-border-light); }
    .document-library-title { margin:0; color:var(--app-text); font-size:15px; font-weight:650; }
    .document-description { min-width:180px; white-space:pre-wrap; }
    .record-card:hover { box-shadow:var(--app-shadow-md); transform:translateY(-2px); }
    .document-actions { display:flex; justify-content:flex-end; gap:8px; width:max-content; }
    .document-actions ion-button { flex:none; margin:0; white-space:nowrap; }
    .record-list { display:grid; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); gap:16px; }
    .record-table-wrap { overflow-x:auto; border:1px solid var(--app-border-light); border-radius:8px; }
    .record-table { width:100%; border-collapse:collapse; text-align:left; font-size:13px; }
    .record-table th,.record-table td { padding:14px 16px; border-bottom:1px solid var(--app-border-light); vertical-align:middle; overflow-wrap:anywhere; }
    .record-table thead th { background:var(--app-background-secondary); color:var(--app-text-secondary); font-size:12px; font-weight:650; white-space:nowrap; }
    .record-table tbody tr:hover { background:var(--app-background-secondary); }
    .record-table tbody th { font-weight:600; min-width:160px; }
    .record-table tbody th small { display:block; margin-top:4px; color:var(--app-text-muted); font-weight:400; font-size:11px; }
    .record-table td { color:var(--app-text-secondary); }
    .record-status { display:inline-block; padding:4px 9px; border-radius:999px; background:var(--app-background-secondary); color:var(--app-text-secondary); white-space:nowrap; font-size:12px; }
    .record-table tbody tr:last-child th,.record-table tbody tr:last-child td { border-bottom:0; }
    .record-table ion-button { margin:0; white-space:nowrap; }
    .table-caption { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }
    .record-card { margin:0; box-shadow:var(--app-shadow-sm); transition:box-shadow 180ms ease, transform 180ms ease; }
    .record-card ion-card-content { padding:18px; }
    .record-card h2 { margin:0 0 12px; color:var(--app-text); font-size:15px; font-weight:650; }
    .record-field { display:flex; justify-content:space-between; gap:14px; margin:8px 0 0; color:var(--app-text-secondary); font-size:12px; }
    .record-field strong { color:var(--app-text); font-weight:550; text-align:right; overflow-wrap:anywhere; }
    .assessment-completion { color:var(--app-text-muted); font-size:12px; margin:8px 0; }
    .empty-state { display:flex; align-items:center; flex-direction:column; padding:40px 20px; color:var(--app-text-muted); text-align:center; }
    .empty-state ion-icon { color:var(--ion-color-primary-tint); font-size:36px; }
    .empty-state h2 { margin:12px 0 4px; color:var(--app-text); font-size:16px; }
    .empty-state p { margin:0; font-size:13px; }
    .upload-heading { margin:26px 0 14px; padding-top:20px; border-top:1px solid var(--app-border-light); }
    .upload-heading h2 { margin:0 0 5px; color:var(--app-text); font-size:16px; }
    .document-upload { display:block; padding:18px; border:1px solid var(--app-border-light); border-radius:8px; background:var(--app-background-secondary); }
    @media (max-width:1100px) { .dashboard-links { grid-template-columns:repeat(2,minmax(0,1fr)); } }
    @media (max-width:640px) { .dashboard-links { grid-template-columns:1fr; } .form-grid { grid-template-columns:1fr; gap:0; } .section-heading { align-items:flex-start; flex-direction:column; } .section-heading ion-button { align-self:flex-end; } .form-actions ion-button { width:100%; } .record-list { grid-template-columns:1fr; } }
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
  readonly workflowKey = String(this.route.snapshot.data['workflow'] ?? '');
  readonly workflowProtectionCode = isProtectionWorkflow(this.workflowKey) ? protectionTypes[this.workflowKey] : '';
  readonly isNewDisclosure = this.routePath === 'disclosures/new'
    || (!!this.workflowProtectionCode && this.routePath === `workflows/${this.workflowKey}/disclosures/new`);
  readonly isDisclosure = this.routePath.startsWith('disclosures') || this.isNewDisclosure;
  readonly isAssessment = this.routePath.startsWith('assessments');
  readonly isAssessmentSubmit = /^assessments\/\d+\/submit$/.test(this.routePath);
  readonly isAssessmentCreation = this.routePath.endsWith('/assessments/new');
  readonly isPbrAssessment = this.routePath.startsWith('pbr/assessment');
  readonly isCountrySelection = this.routePath.endsWith('/countries');
  readonly isPatent = this.routePath.startsWith('patents');
  readonly isPatentAssessment = /^patents\/assessment\/\d+$/.test(this.routePath);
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
    { path: '/workflows/pbr', label: 'Plant Breeder’s Rights', description: 'Review the PBR workflow and available records.', icon: 'ribbon-outline' },
    { path: '/workflows/patent', label: 'Patents', description: 'Review the patent workflow and available records.', icon: 'folder-open-outline' },
    { path: '/documents', label: 'Documents', description: 'Upload and find supporting documents.', icon: 'documents-outline' },
    { path: '/notifications', label: 'Notifications', description: 'See updates and outstanding actions.', icon: 'notifications-outline' }
  ];
  rows: unknown[] = [];
  loading = false;
  loaded = false;
  error = '';
  patentAssessmentStatus = '';
  assessmentDisclosureTitle = '';
  assessmentMechanismName = '';
  payloadText = '{}';
  downloadingId: number | null = null;

  constructor() {
    if (this.endpoint && !this.dashboard && !this.canCreate) this.load();
    if (this.isAssessmentCreation || this.isNewDisclosure) this.loadProtectionMechanisms();
    if (this.isPatentAssessment || this.isAssessmentSubmit) this.loadAssessmentHeading();
  }

  get assetSubtitle(): string {
    let name = '';
    let type = '';
    if (this.isPatentAssessment || this.isAssessmentSubmit) {
      name = this.assessmentDisclosureTitle;
      type = this.assessmentMechanismName;
    } else if (this.routePath === `assessments/${this.recordId}` || this.isPbrAssessment) {
      const assessment = this.asRecord(this.rows[0]);
      name = typeof assessment['disclosureTitle'] === 'string' ? assessment['disclosureTitle'] : '';
      type = typeof assessment['mechanismName'] === 'string' ? assessment['mechanismName'] : '';
    } else if (this.routePath === `disclosures/${this.recordId}`) {
      const disclosure = this.asRecord(this.rows[0]);
      name = typeof disclosure['title'] === 'string' ? disclosure['title'] : '';
    } else if (this.routePath === `patents/cases/${this.recordId}`) {
      const patentCase = this.asRecord(this.asRecord(this.rows[0])['patentCase']);
      name = typeof patentCase['title'] === 'string' ? patentCase['title'] : '';
      type = 'Patent';
    }
    return [type.trim(), name.trim()].filter(Boolean).join(' · ');
  }

  get assessmentEditable(): boolean {
    const status = this.isPatentAssessment ? this.patentAssessmentStatus : this.assessmentStatus;
    return status === 'IN_PROGRESS' || status === 'SUBMITTED';
  }

  private loadAssessmentHeading(): void {
    this.api.get<{ status: string; disclosureTitle: string; mechanismName: string | null }>(`/assessments/${this.recordId}`).subscribe({
      next: (assessment) => {
        this.patentAssessmentStatus = assessment.status;
        this.assessmentDisclosureTitle = typeof assessment.disclosureTitle === 'string' ? assessment.disclosureTitle : '';
        this.assessmentMechanismName = typeof assessment.mechanismName === 'string' ? assessment.mechanismName : '';
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Could not load assessment details', error);
        this.error = this.isPatentAssessment
          ? 'Could not load assessment details. Editing is unavailable; reload the page.'
          : 'Could not load the disclosure name. Reload the page to try again.';
        this.changeDetector.markForCheck();
      }
    });
  }

  get selectedProtectionType(): string {
    const mechanism = this.protectionMechanisms.find((item) => item.id === this.selectedProtectionMechanismId);
    return mechanism?.code === 'PBR' ? 'PBR' : mechanism?.name ?? '';
  }

  get disclosureFormTitle(): string {
    return this.selectedProtectionType ? `Create ${this.selectedProtectionType} disclosure form` : 'Create disclosure form';
  }

  get pageTitle(): string {
    if (this.isNewDisclosure) return 'IP Disclosure Form';
    if (this.routePath === `disclosures/${this.recordId}`) {
      const type = this.requestedType(this.rows[0]);
      if (type) return `${type} disclosure details`;
    }
    return this.title;
  }

  requestedType(row: unknown): string {
    const record = this.asRecord(row);
    if (record['requestedProtectionMechanismCode'] === 'PBR') return 'PBR';
    const name = record['requestedProtectionMechanismName'];
    return typeof name === 'string' ? name : '';
  }

  get disclosureFormValid(): boolean {
    const contributionTotal = this.inventors.reduce(
      (sum, inventor) => sum + Number(inventor.contributionPercent),
      0
    );
    return Boolean(this.protectionMechanisms.find((item) => item.id === this.selectedProtectionMechanismId
      && (!this.workflowProtectionCode || item.code === this.workflowProtectionCode)))
      && this.disclosure.projectName.trim().length > 0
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
      }>('/disclosures', {
        ...this.disclosure,
        requestedProtectionMechanismId: this.selectedProtectionMechanismId
      }));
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

  get missingCommentLabels(): string[] {
    const required = this.isPbrAssessment
      ? this.pbrWindows
      : this.isPatent
        ? this.patentWindows
        : this.assessmentWindows;
    return required.filter((window) => !this.commentedWindowKeys.has(window))
      .map((window) => commentWindowLabels[window] ?? window);
  }

  get hasRequiredComments(): boolean {
    return this.missingCommentLabels.length === 0;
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

  get assessmentMechanism(): string {
    const code = this.asRecord(this.rows[0])['mechanismCode'];
    return typeof code === 'string' ? code : '';
  }

  get assessmentStatus(): string {
    const status = this.asRecord(this.rows[0])['status'];
    return typeof status === 'string' ? status : '';
  }

  submitDisclosure(): void {
    if (!this.recordId || this.loading || this.disclosureStatus !== 'DRAFT') return;
    this.loading = true;
    this.error = '';
    this.api.post(`/disclosures/${this.recordId}/submit`, {}).subscribe({
      next: () => { this.loading = false; this.load(); },
      error: (error: unknown) => {
        console.error('Could not submit disclosure', error);
        this.error = error instanceof HttpErrorResponse && error.status === 403
          ? 'You do not have permission to submit this disclosure.'
          : error instanceof HttpErrorResponse && error.status === 409
            ? 'The disclosure cannot be submitted. Check its status, inventor signatures and contribution totals.'
            : 'Could not submit the disclosure. Please retry.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  submitAssessment(): void {
    if (!this.isAssessmentSubmit || this.loading) return;
    this.loading = true;
    this.error = '';
    this.api.post(this.apiEndpoint, {}).subscribe({
      next: () => { this.loading = false; void this.router.navigate(['/assessments', this.recordId]); },
      error: (error: unknown) => {
        console.error('Assessment submission failed', error);
        this.error = error instanceof HttpErrorResponse && error.status === 409
          ? 'The assessment cannot be submitted in its current state.'
          : 'Could not submit the assessment. Please retry.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  recordTitle(row: unknown): string {
    const record = this.displayRecord(row);
    for (const key of ['title', 'disclosureTitle', 'caseTitle', 'fileName', 'projectName', 'name', 'displayName', 'email', 'caseType', 'status']) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) return value;
    }
    const id = record['id'];
    return typeof id === 'number' ? `Record #${id}` : 'Record';
  }

  get isRecordTable(): boolean {
    return ['disclosures', 'assessments', 'patents', 'patents/renewals', 'pbr'].includes(this.routePath);
  }

  get recordTableColumns(): RecordTableColumn[] {
    return recordTableColumns[this.routePath] ?? [];
  }

  get recordTableTitle(): string {
    if (this.routePath === 'assessments' || this.routePath === 'pbr') return 'Disclosure';
    if (this.routePath === 'patents/renewals') return 'Patent case';
    return this.routePath === 'patents' ? 'Patent case' : 'Disclosure';
  }

  recordFieldValue(row: unknown, column: RecordTableColumn): string {
    const value = this.asRecord(row)[column.key];
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value !== 'string' && typeof value !== 'number') return '—';
    if (column.format === 'date' && typeof value === 'string') {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return new Intl.DateTimeFormat('en-ZA', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Johannesburg' }).format(date);
    }
    if (column.format === 'status' && typeof value === 'string') {
      const text = value.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
      return text.replace(/^./, (letter) => letter.toUpperCase());
    }
    return String(value);
  }

  recordDetailLink(row: unknown): (string | number)[] | null {
    const id = this.recordNumber(row);
    if (!id) return null;
    switch (this.routePath) {
      case 'disclosures': return ['/disclosures', id];
      case 'assessments': return ['/assessments', id];
      case 'patents': return ['/patents/cases', id];
      case 'patents/renewals': return ['/patents/renewals', id];
      case 'pbr': return ['/pbr/applications', id];
      default: return null;
    }
  }

  recordFields(row: unknown): Array<{ label: string; value: string }> {
    const hidden = new Set(['id', 'fileData', 'storagePath', 'createdBy', 'updatedAt']);
    return Object.entries(this.displayRecord(row))
      .filter(([key, value]) => !hidden.has(key) && !key.endsWith('Json') && value !== null && value !== undefined && typeof value !== 'object')
      .slice(0, 5)
      .map(([key, value]) => ({
        label: key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (letter) => letter.toUpperCase()),
        value: typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)
      }));
  }

  private displayRecord(row: unknown): Record<string, unknown> {
    const record = this.asRecord(row);
    return this.routePath === `patents/cases/${this.recordId}` ? this.asRecord(record['patentCase']) : record;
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

  loadProtectionMechanisms(): void {
    this.loading = true;
    this.error = '';
    this.api.get<ProtectionMechanism[]>('/protection-mechanisms').subscribe({
      next: (mechanisms) => {
        this.protectionMechanisms = mechanisms;
        if (this.isNewDisclosure && this.workflowProtectionCode) {
          const mechanism = mechanisms.find((item) => item.code === this.workflowProtectionCode);
          this.selectedProtectionMechanismId = mechanism?.id ?? null;
          if (!mechanism) this.error = 'The protection type for this workflow is unavailable. Contact an administrator or retry.';
        }
        this.loaded = true;
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Protection mechanisms could not be loaded', error);
        this.error = 'Could not load protection mechanisms. Please retry.';
        this.loaded = true;
        this.loading = false;
        this.changeDetector.markForCheck();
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
    if (!this.recordId || !this.decision || !this.decisionComments.trim() || !this.hasRequiredComments
      || this.assessmentStatus !== 'SUBMITTED' || this.loading) return;
    this.loading = true;
    this.assessments.signOff(this.recordId, {
      decision: this.decision,
      comments: this.decisionComments
    }).subscribe({
      next: () => { this.loading = false; this.load(); },
      error: (error: unknown) => {
        console.error('Assessment sign-off failed', error);
        const detail: unknown = error instanceof HttpErrorResponse ? error.error : null;
        const message = detail && typeof detail === 'object' && 'error' in detail
          ? (detail as { error?: { message?: unknown } }).error?.message : null;
        this.error = typeof message === 'string' && !message.includes('Required comments are missing for:')
          ? message : 'Could not record the decision. Check that the assessment is submitted and all required comments in every assessment section are complete.';
        this.loading = false;
      }
    });
  }

  savePbr(): void {
    if (!this.recordId || !this.assessmentEditable || this.loading) return;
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
