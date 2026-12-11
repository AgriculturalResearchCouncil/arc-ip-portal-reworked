import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ApiService } from '../core/api/api.service';
import { AuthService } from '../core/auth/auth.service';
import { AssessmentService } from '../core/services/assessment.service';
import { AssessmentDisclosureOption } from '../core/services/assessment.service';
import { PatentService, PatentAssessmentRecommendation, PatentAssessmentRecommendationInput } from '../core/services/patent.service';
import { FileUploadComponent } from '../shared/file-upload.component';
import { SignaturePadComponent } from '../shared/signature-pad.component';
import { ArcUserPickerComponent } from '../shared/arc-user-picker.component';
import { CountryPickerComponent } from '../shared/country-picker.component';
import { commentWindowLabels, WindowCommenterComponent } from '../shared/window-commenter.component';
import { DocumentService } from '../core/services/document.service';
import { DocumentUploadComponent } from './documents/document-upload.component';
import { DisclosureAssessmentsComponent } from './disclosures/disclosure-assessments.component';
import { DisclosureContextComponent } from './disclosures/disclosure-context.component';
import { firstValueFrom, Observable } from 'rxjs';
import { iso31661 } from 'iso-3166';
import { isProtectionWorkflow, protectionTypes } from './protection-types';
import {
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonButton,
  IonIcon,
  IonText,
  IonNote,
  IonAccordionGroup,
  IonAccordion,
  IonItem,
  IonLabel,
  IonTextarea,
  IonSelect,
  IonSelectOption,
  IonInput,
  IonCheckbox
} from '@ionic/angular/standalone';

// Interfaces for the Dashboard layout
interface PortfolioStat {
  category: string;
  count: number;
  activeCount?: number;
}

interface DashboardMetrics {
  dashboardScope?: 'full' | 'personal';
  totalIpAssets: number;
  activeIpAssets: number;
  activeLicences: number;
  grantedPatents: number;
  pendingDisclosures: number;
  /** Total disclosures across the system, distinct from the pending count. */
  totalDisclosures: number;
  activeResearchers: number;
  commercialisations: number;
  portfolioBreakdown: PortfolioStat[];
}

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

interface AssessmentDecision {
  id: number;
  createdAt: string;
  decidedBy: string;
  decision: string | null;
  comments: string | null;
}

interface DisclosureInventor {
  fullName: string;
  arcUsername?: string;
  campusCompany: string;
  idPassport?: string;
  nationality: string;
  contributionPercent: number;
  signatureDataUrl: string;
  signatureDate?: string;
  signaturePlace?: string;
}

interface RecordTableColumn {
  key: string;
  label: string;
  format?: 'date' | 'status';
}

interface DisclosureExternalParty {
  fullName: string;
  company: string;
  capacity: string;
  idPassport: string;
  nationality: string;
  contributionPercent: number;
}

const recordTableColumns: Record<string, RecordTableColumn[]> = {
  disclosures: [
    { key: 'projectName', label: 'Project' }, { key: 'requestedProtectionMechanismName', label: 'Requested protection' },
    { key: 'status', label: 'Status', format: 'status' }, { key: 'createdByName', label: 'Created by' },
    { key: 'createdAt', label: 'Created', format: 'date' }
  ],
  assessments: [
    { key: 'discloserName', label: 'Discloser' },
    { key: 'requestedProtectionMechanismName', label: 'Requested protection' },
    { key: 'mechanismName', label: 'Assessment type' }, { key: 'assessorName', label: 'Assigned manager' },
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
    CommonModule,
    FormsModule,
    RouterLink,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardSubtitle,
    IonCardContent,
    IonButton,
    IonIcon,
    IonText,
    IonNote,
    IonAccordionGroup,
    IonAccordion,
    IonItem,
    IonLabel,
    IonTextarea,
    IonSelect,
    IonSelectOption,
    IonInput,
    IonCheckbox,
    FileUploadComponent,
    SignaturePadComponent,
    ArcUserPickerComponent,
    CountryPickerComponent,
    WindowCommenterComponent,
    DocumentUploadComponent,
    DisclosureAssessmentsComponent,
    DisclosureContextComponent
  ],
  template: `
    <!-- No <ion-content> / <main class="page-content"> wrapper.
         The app shell (.main-content-wrapper, padding:24px) is the page column
         for every route, dashboard included, exactly as on other pages. -->
    <ion-card>
      <!-- ============================================================= -->
      <!-- STANDARD HEADER (shared by dashboard and all other pages)      -->
      <!-- ============================================================= -->
      <ion-card-header class="page-card-header">
        <div class="page-card-heading" [class.resource-heading]="isDocuments">
          <span class="resource-eyebrow" *ngIf="isDocuments">Resources</span>
          <ion-card-title>{{ dashboard ? 'Dashboard' : pageTitle }}</ion-card-title>
          <ion-card-subtitle *ngIf="dashboard">
            {{ dashboardMetrics?.dashboardScope === 'personal' ? 'Overview of linked records you are involved in' : 'Overview of Intellectual Property' }}
          </ion-card-subtitle>
          <ion-card-subtitle *ngIf="!dashboard && assetSubtitle as subtitle">[{{ subtitle }}]</ion-card-subtitle>
          <ion-card-subtitle *ngIf="!dashboard && isDocuments">Supporting documents for your IP records</ion-card-subtitle>
        </div>
        <div class="page-card-actions" *ngIf="!dashboard && endpoint && !canCreate">
          <ion-button *ngIf="routePath === 'disclosures'" [routerLink]="['/disclosures/new']">New disclosure</ion-button>
          <ion-button *ngIf="routePath === 'assessments'" [routerLink]="['/assessments/new']">Create Assessment</ion-button>
          <ion-button fill="outline" (click)="load()" [disabled]="loading">
            <ion-icon name="refresh-outline" slot="start"></ion-icon>
            {{ loading ? 'Loading…' : 'Refresh' }}
          </ion-button>
        </div>
      </ion-card-header>

      <ion-card-content>

        <!-- ========================================================= -->
        <!-- DASHBOARD VIEW                                             -->
        <!-- ========================================================= -->
        <ng-container *ngIf="dashboard">
          <div *ngIf="loadingDashboard" class="dashboard-loading">
            <ion-icon name="refresh-outline" class="spin"></ion-icon> Loading metrics...
          </div>

          <ng-container *ngIf="!loadingDashboard && dashboardMetrics">
            <!-- Top Stat Cards -->
            <div class="stat-grid">
              <div class="stat-card">
                <span class="stat-label">TOTAL IP ASSETS</span>
                <span class="stat-value">{{ dashboardMetrics.totalIpAssets }}</span>
              </div>
              <div class="stat-card">
                <span class="stat-label">ACTIVE IP ASSETS</span>
                <span class="stat-value">{{ dashboardMetrics.activeIpAssets }}</span>
              </div>
              <div class="stat-card">
                <span class="stat-label">ACTIVE LICENCES</span>
                <span class="stat-value">{{ dashboardMetrics.activeLicences }}</span>
              </div>
              <div class="stat-card">
                <span class="stat-label">GRANTED PATENTS</span>
                <span class="stat-value">{{ dashboardMetrics.grantedPatents }}</span>
              </div>
            </div>

            <!-- Portfolio Breakdown Chart -->
            <div class="breakdown-section">
              <div class="breakdown-header">
                <h2>IP Portfolio Breakdown</h2>
                <span class="total-badge">Total: {{ dashboardMetrics.totalIpAssets }}</span>
              </div>
              <div class="breakdown-list">
                <div class="breakdown-item" *ngFor="let item of dashboardMetrics.portfolioBreakdown">
                  <div class="breakdown-labels">
                    <span class="breakdown-name">{{ item.category | uppercase }}</span>
                    <span class="breakdown-count">
                      {{ item.count }}
                      <small class="breakdown-percent">{{ portfolioPercent(item.count) }}%</small>
                    </span>
                  </div>
                  <div class="bar-bg">
                    <div class="bar-fill" [style.width.%]="portfolioPercent(item.count)"></div>
                  </div>
                  <div class="active-labels" *ngIf="item.activeCount !== undefined && item.activeCount > 0">
                    <span class="active-pill">Active: {{ item.activeCount }}</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Key Metrics -->
            <div class="key-metrics-section">
              <h2>Key Metrics</h2>
              <div class="stat-grid key-grid">
                <div class="stat-card small">
                  <span class="stat-label">Total Disclosures</span>
                  <span class="stat-value">{{ dashboardMetrics.totalDisclosures }}</span>
                </div>
                <div class="stat-card small">
                  <span class="stat-label">Pending Disclosures</span>
                  <span class="stat-value">{{ dashboardMetrics.pendingDisclosures }}</span>
                </div>
                <div class="stat-card small" *ngIf="dashboardMetrics.dashboardScope !== 'personal'">
                  <span class="stat-label">Active Researchers</span>
                  <span class="stat-value">{{ dashboardMetrics.activeResearchers }}</span>
                </div>
                <div class="stat-card small" *ngIf="dashboardMetrics.dashboardScope !== 'personal'">
                  <span class="stat-label">Commercialisations</span>
                  <span class="stat-value">{{ dashboardMetrics.commercialisations }}</span>
                </div>
              </div>
            </div>
          </ng-container>

          <!-- Quick Links Grid -->
          <section class="dashboard-links" aria-label="Portal sections">
            <ion-card *ngFor="let link of links" class="dashboard-card" [routerLink]="link.path" button="true">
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

        <!-- ========================================================= -->
        <!-- NON-DASHBOARD VIEWS                                        -->
        <!-- ========================================================= -->
        <ng-container *ngIf="!dashboard">
          <p *ngIf="description">{{ description }}</p>

          <div class="page-toolbar" *ngIf="!canCreate && (isDocuments || routePath === 'disclosures')">
            <p *ngIf="isDocuments">Browse and download files linked to disclosures you created or contributed to as an inventor, including their assessments and patent cases. PDF files can also be previewed.</p>
            <p *ngIf="routePath === 'disclosures'">Use one ARC IP Disclosure Form for all applicable protection types.</p>
          </div>
          <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>

          <ng-container *ngIf="rows.length && !canCreate">
            <!-- Document Library -->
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
                            [queryParams]="{ returnUrl: currentUrl }"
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

            <!-- General Record Table -->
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

          <!-- Generic Create JSON Accordion -->
          <ion-accordion-group *ngIf="canCreate && !isCountrySelection && !isPbrStrategyClose && !isNewDisclosure && !isAssessmentCreation && !isAssessmentSubmit && !isPatentStrategy && (!isPatentAssessment || assessmentEditable)">
            <ion-accordion value="create">
              <ion-item slot="header"><ion-label>Create record</ion-label></ion-item>
              <div slot="content" class="ion-padding">
                <ion-textarea label="Request data (JSON)" labelPlacement="stacked"
                  [(ngModel)]="payloadText" [autoGrow]="true"></ion-textarea>
                <ion-button (click)="create()" [disabled]="loading">Submit</ion-button>
              </div>
            </ion-accordion>
          </ion-accordion-group>

          <!-- Assessment Creation Form -->
          <ion-card *ngIf="canCreate && isAssessmentCreation">
            <ion-card-header><ion-card-title>Create assessment</ion-card-title></ion-card-header>
            <ion-card-content>
              <p>An assessment must be linked to a submitted disclosure. Select one or more mechanisms; each creates a separate assessment and independent workflow. The discloser's requested protection remains unchanged.</p>
              <ion-item *ngIf="canChooseAssessmentDisclosure">
                <ion-select label="Select disclosure" labelPlacement="stacked" placeholder="Choose a submitted disclosure"
                  [(ngModel)]="selectedAssessmentDisclosureId" (ionChange)="onAssessmentDisclosureChange()">
                  <ion-select-option *ngFor="let disclosure of eligibleAssessmentDisclosures" [value]="disclosure.id">
                    {{ disclosure.title }} · {{ disclosure.discloserName }}
                  </ion-select-option>
                </ion-select>
              </ion-item>
              <p *ngIf="assessmentDisclosureLoading" role="status">Loading submitted disclosures…</p>
              <ion-text color="danger" *ngIf="assessmentDisclosureError"><p role="alert">{{ assessmentDisclosureError }}</p></ion-text>
              <ng-container *ngIf="selectedAssessmentDisclosure as disclosure">
                <dl class="assessment-disclosure-details">
                  <dt>Disclosure title</dt><dd>{{ disclosure.title }}</dd>
                  <dt>Discloser</dt><dd>{{ disclosure.discloserName }}</dd>
                  <dt>Original requested protection</dt><dd>{{ disclosure.requestedProtectionMechanismName || 'Not specified' }}</dd>
                  <dt>Screened protection mechanism</dt><dd>{{ disclosure.screeningProtectionMechanismName }}</dd>
                  <dt *ngIf="disclosure.protectionMechanismChangeReason">Screening change reason</dt>
                  <dd *ngIf="disclosure.protectionMechanismChangeReason">{{ disclosure.protectionMechanismChangeReason }}</dd>
                  <dt>Existing assessments</dt><dd>{{ existingAssessmentTypes(disclosure) }}</dd>
                </dl>
              </ng-container>
              <ion-item>
                <ion-select label="Assessment protection mechanisms" labelPlacement="stacked" placeholder="Select one or more mechanisms"
                  [multiple]="true" [(ngModel)]="selectedAssessmentProtectionMechanismIds">
                  <ion-select-option *ngFor="let mechanism of protectionMechanisms" [value]="mechanism.id"
                    [disabled]="selectedAssessmentDisclosure && hasExistingAssessment(selectedAssessmentDisclosure, mechanism.id)">
                    {{ mechanism.name }}
                  </ion-select-option>
                </ion-select>
              </ion-item>
              <ion-item *ngIf="assessmentProtectionOverride">
                <ion-textarea label="Reason for adding or changing protection mechanisms" labelPlacement="stacked"
                  [(ngModel)]="assessmentProtectionChangeReason" [maxlength]="2000" [autoGrow]="true"></ion-textarea>
              </ion-item>
              <ion-note *ngIf="!protectionMechanisms.length && loaded && !error">No active protection mechanisms are available.</ion-note>
              <ion-note *ngIf="assessmentProtectionOverride && !assessmentProtectionChangeReason.trim()" color="warning">
                A reason is required when the assessment mechanism differs from screening.
              </ion-note>
              <ion-button (click)="createAssessment()"
                [disabled]="loading || !selectedAssessmentDisclosureId || !selectedAssessmentProtectionMechanismIds.length
                  || (assessmentProtectionOverride && !assessmentProtectionChangeReason.trim())
                  || assessmentSelectionHasExisting">
                Create {{ selectedAssessmentProtectionMechanismIds.length || '' }} assessment{{ selectedAssessmentProtectionMechanismIds.length === 1 ? '' : 's' }}
              </ion-button>
            </ion-card-content>
          </ion-card>

          <!-- Disclosure Specific Logic -->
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
                <p class="form-intro">Scroll through the form for project details, contributors, the attachment, declaration and technical specification questions 2.1–2.14.</p>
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
                    <app-arc-user-picker label="Senior research manager / equivalent" [(value)]="disclosure.seniorResearchManagerName"></app-arc-user-picker>
                    <ion-item><ion-input label="1. Title of the invention" labelPlacement="stacked" [(ngModel)]="disclosure.title" required></ion-input></ion-item>
                    <ion-item><ion-input label="Name of research project" labelPlacement="stacked" [(ngModel)]="disclosure.projectName" required></ion-input></ion-item>
                    <ion-item><ion-input label="Research project code" labelPlacement="stacked" [(ngModel)]="disclosure.projectCode"></ion-input></ion-item>
                  </div>
                  <ion-item><ion-textarea label="Broad project description" labelPlacement="stacked" [(ngModel)]="disclosure.broadDescription" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="Summary of new IP" labelPlacement="stacked" [(ngModel)]="disclosure.summaryNewIP" [autoGrow]="true"></ion-textarea></ion-item>
                </section>

                <section class="form-section">
                  <div class="section-heading">
                    <div><h3>Inventors and enablers</h3><p>Add each contributor and their share of the work. Select your own ARC account from the suggestions to sign here; other ARC inventors sign after the draft is saved.</p></div>
                    <ion-button fill="outline" size="small" (click)="addInventor()">Add inventor</ion-button>
                  </div>
                  <ion-card *ngFor="let inventor of inventors; let i = index" class="contributor-card">
                    <ion-card-content>
                      <div class="form-grid">
                        <app-arc-user-picker label="Full name" [value]="inventor.fullName"
                          (valueChange)="setInventorName(i, $event)" (selected)="setInventorAccount(i, $event?.username)"></app-arc-user-picker>
                        <ion-item><ion-input label="Campus / company" labelPlacement="stacked" [(ngModel)]="inventor.campusCompany"></ion-input></ion-item>
                        <ion-item><ion-input label="ID / passport number" labelPlacement="stacked" maxlength="100" [(ngModel)]="inventor.idPassport"></ion-input></ion-item>
                        <ion-item>
                          <ion-select label="Nationality" labelPlacement="stacked" placeholder="Select nationality"
                            [(ngModel)]="inventor.nationality">
                            <ion-select-option value="">Not specified</ion-select-option>
                            <ion-select-option *ngFor="let country of nationalities" [value]="country.alpha2">
                              {{ country.name }} ({{ country.alpha2 }})
                            </ion-select-option>
                          </ion-select>
                        </ion-item>
                        <ion-item><ion-input type="number" label="Contribution percentage" labelPlacement="stacked"
                          [(ngModel)]="inventor.contributionPercent" min="0" max="100" step="0.01"></ion-input></ion-item>
                      </div>
                      <ion-note *ngIf="inventor.arcUsername && !isOwnInventor(inventor)">After saving the draft, this ARC inventor must log in and sign on the disclosure details page.</ion-note>
                      <ion-note *ngIf="isOwnInventor(inventor)">You can sign your own entry now, or save the draft and sign later.</ion-note>
                      <ion-note *ngIf="!inventor.arcUsername">For a contributor without an ARC account, collect their signature in person.</ion-note>
                      <ng-container *ngIf="!inventor.arcUsername || isOwnInventor(inventor)">
                        <div class="form-grid">
                          <ion-item><ion-input type="date" label="Signature date" labelPlacement="stacked" [(ngModel)]="inventor.signatureDate"></ion-input></ion-item>
                          <ion-item><ion-input label="Signature place" labelPlacement="stacked" maxlength="250" [(ngModel)]="inventor.signaturePlace"></ion-input></ion-item>
                        </div>
                        <app-signature-pad (signature)="setInventorSignature(i, $event)"></app-signature-pad>
                      </ng-container>
                      <div class="contributor-actions" *ngIf="inventors.length > 1">
                        <ion-button size="small" color="medium" fill="clear" (click)="removeInventor(i)">Remove inventor</ion-button>
                      </div>
                    </ion-card-content>
                  </ion-card>
                </section>

                <section class="form-section">
                  <div class="section-heading">
                    <div><h3>External parties</h3><p>Include external collaborators and their share of the same 100% contribution total.</p></div>
                    <ion-button fill="outline" size="small" (click)="addExternalParty()">Add external party</ion-button>
                  </div>
                  <ion-card *ngFor="let party of externalParties; let i = index" class="contributor-card">
                    <ion-card-content>
                      <div class="form-grid">
                        <ion-item><ion-input label="Name" labelPlacement="stacked" [(ngModel)]="party.fullName"></ion-input></ion-item>
                        <ion-item><ion-input label="Company" labelPlacement="stacked" [(ngModel)]="party.company"></ion-input></ion-item>
                        <ion-item><ion-input label="Capacity" labelPlacement="stacked" [(ngModel)]="party.capacity"></ion-input></ion-item>
                        <ion-item><ion-input label="ID / passport number" labelPlacement="stacked" maxlength="100" [(ngModel)]="party.idPassport"></ion-input></ion-item>
                        <ion-item>
                          <ion-select label="Nationality" labelPlacement="stacked" placeholder="Select nationality" [(ngModel)]="party.nationality">
                            <ion-select-option value="">Not specified</ion-select-option>
                            <ion-select-option *ngFor="let country of nationalities" [value]="country.alpha2">
                              {{ country.name }} ({{ country.alpha2 }})
                            </ion-select-option>
                          </ion-select>
                        </ion-item>
                        <ion-item><ion-input type="number" label="Contribution percentage" labelPlacement="stacked"
                          [(ngModel)]="party.contributionPercent" min="0" max="100" step="0.01"></ion-input></ion-item>
                      </div>
                      <div class="contributor-actions">
                        <ion-button size="small" color="medium" fill="clear" (click)="removeExternalParty(i)">Remove party</ion-button>
                      </div>
                    </ion-card-content>
                  </ion-card>
                  <ion-note>Combined contribution total: {{ contributionTotal }}% (must equal 100%).</ion-note>
                </section>

                <section class="form-section">
                  <h3>Attach detailed IP description</h3>
                  <p class="section-description">Optional: select a PDF, Word document, PNG or JPEG (up to 25 MB). It will be attached when the draft is saved. You can also attach files to the saved draft.</p>
                  <app-file-upload [deferred]="true" [disabled]="loading" [allowedMimeTypes]="uploadMimeTypes"
                    accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                    (selectionChange)="setDisclosureAttachment($event)"
                    (descriptionChange)="disclosureAttachmentDescription = $event"></app-file-upload>
                </section>

                <section class="form-section declaration-section">
                  <h3>Declaration and signatures</h3>
                  <p class="section-description">By confirming, the inventors and enablers declare that this is a full and complete disclosure of the IP developed in the project in the course and scope of their ARC employment.</p>
                  <p class="section-description">Each inventor's signature, date and place are entered in the Inventors and enablers section above. Other ARC inventors sign their own entries after the draft is saved.</p>
                  <div class="form-grid">
                    <ion-item><ion-input type="date" label="Declaration date" labelPlacement="stacked" [(ngModel)]="disclosure.declarationDate"></ion-input></ion-item>
                    <ion-item><ion-input label="Place" labelPlacement="stacked" [(ngModel)]="disclosure.declarationPlace"></ion-input></ion-item>
                  </div>
                  <ion-item lines="none" class="declaration-check">
                    <ion-checkbox slot="start" [(ngModel)]="disclosure.declarationConfirmed"></ion-checkbox>
                    <ion-label>I confirm the declaration on behalf of the listed inventors and enablers.</ion-label>
                  </ion-item>
                </section>

                <section class="form-section">
                  <h3>2. Technical specification guideline</h3>
                  <p class="section-description">Describe the invention for the IP team and a patent or PBR specialist. The invention title is in Project details above; use these questions for the technical description.</p>
                  <ion-item><ion-textarea label="2.1 Prior art description and its limitations" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.priorArtDescription" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="2.2 Purpose of the invention and advantages over prior art" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.purposeOfInvention" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="2.3 Description of the invention, process, method or system" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.inventionDescription" [autoGrow]="true"></ion-textarea></ion-item>
                  <p class="section-description">Include novel aspects, alternative forms and possible modifications.</p>
                  <ion-item><ion-textarea label="2.4 Examples and experimental data" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.examples" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="2.5 Drawings, diagrams or schematics to include" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.drawingsDiagrams" [autoGrow]="true"></ion-textarea></ion-item>
                  <p class="section-description">Select a supporting file above or add more files to the saved draft.</p>
                  <div class="form-grid">
                    <ion-item><ion-textarea label="2.6 Estimated South African market size (R)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.marketSize" [autoGrow]="true"></ion-textarea></ion-item>
                    <ion-item><ion-textarea label="2.7 Who needs the invention? Include potential customers, five companies with similar products and why they need it" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.potentialUsers" [autoGrow]="true"></ion-textarea></ion-item>
                  </div>
                  <ion-item><ion-textarea label="2.8 Further work required to prove the invention" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.furtherWork" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="2.9 Previous disclosure (type, date and supporting copy, if available)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.priorDisclosure" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="2.10 Planned publication or disclosure in the next six months (type and date)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.plannedDisclosure" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="2.11 Public use or sale, including tests or experiments (describe and date)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.publicUseOrSale" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="2.12 Related developments by others (include citations)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.relatedDevelopments" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="2.13 Other persons or companies who may claim to have supported the research" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.otherResearchSupport" [autoGrow]="true"></ion-textarea></ion-item>
                  <ion-item><ion-textarea label="2.14 Agreements that may affect commercial use (research, material transfer, NDA or funding)" labelPlacement="stacked" [(ngModel)]="disclosure.technicalDetails.relevantAgreements" [autoGrow]="true"></ion-textarea></ion-item>
                </section>
                <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
                <ion-note color="warning" *ngIf="!disclosureFormValid">Select a protection type, add an invention title and project name, complete the declaration, and ensure each ARC inventor is unique, manual contributors have signatures, external parties have names, and all contributions total 100% with at most two decimal places.</ion-note>
                <div class="form-actions">
                  <ion-button class="primary-form-action" (click)="createDisclosure()" [disabled]="loading || !disclosureFormValid">
                    {{ loading ? 'Saving…' : 'Save draft' }}
                  </ion-button>
                </div>
              </ion-card-content>
            </ion-card>
            <h3 *ngIf="recordId">Attach detailed IP description or drawings</h3>
            <app-file-upload *ngIf="recordId" [endpointMetadata]="uploadMetadata"
              [uploadPath]="uploadPath" [allowedMimeTypes]="uploadMimeTypes"
              accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"></app-file-upload>
          </section>

          <!-- Assessment Specific Logic -->
          <section *ngIf="isAssessment && recordId">
            <p *ngIf="routePath === 'assessments/' + recordId && assessmentStatus" class="assessment-completion">
              {{ assessmentStatus === 'SIGNED_OFF' ? 'Assessment complete (signed off)' : 'Assessment not complete' }}
            </p>
            <app-disclosure-context [assessmentId]="recordId"></app-disclosure-context>
            <div *ngIf="routePath === 'assessments/' + recordId" class="workflow-actions">
              <p *ngIf="assessmentStatus === 'IN_PROGRESS'">In progress: the IP team should complete the relevant assessment before submitting it for senior review.</p>
              <p *ngIf="assessmentStatus === 'SUBMITTED'">Submitted and locked for editing while awaiting senior-manager review.</p>
              <p *ngIf="assessmentStatus === 'SIGNED_OFF'">
                Signed off: {{ asRecord(rows[0])['decision'] }}.
                {{ asRecord(rows[0])['decision'] === 'Suitable'
                  ? 'Start the approved Phase 2 workflow below.'
                  : 'No Phase 2 filing actions are available for this decision.' }}
              </p>
              <ion-button *ngIf="assessmentStatus === 'SIGNED_OFF' && asRecord(rows[0])['decision'] === 'Suitable'
                  && assessmentMechanism === 'PATENT' && canManageAssessments"
                [routerLink]="['/patents/strategy', recordId]">
                Start patent filing strategy
              </ion-button>
              <ion-button *ngIf="assessmentStatus === 'SIGNED_OFF' && asRecord(rows[0])['decision'] === 'Suitable'
                  && assessmentMechanism === 'PBR' && canManageAssessments"
                [routerLink]="['/pbr/strategy', recordId, 'create']">
                Create PBR protection strategy
              </ion-button>
              <p *ngIf="returnedAssessmentComments">Returned for correction by the senior manager: {{ returnedAssessmentComments }}. Update the assessment and submit it again.</p>
              <ion-button *ngIf="assessmentStatus === 'IN_PROGRESS'" fill="outline" (click)="submitAssessment()" [disabled]="loading">Submit for senior review</ion-button>
            </div>
            <ion-card *ngIf="routePath === 'assessments/' + recordId">
              <ion-card-header><ion-card-title>Senior decision history</ion-card-title></ion-card-header>
              <ion-card-content>
                <ion-text color="danger" *ngIf="decisionHistoryError"><p role="alert">{{ decisionHistoryError }}</p></ion-text>
                <ion-button *ngIf="decisionHistoryError" fill="clear" (click)="loadDecisionHistory()">Retry</ion-button>
                <p *ngFor="let entry of decisionHistory">
                  {{ entry.decision }} · {{ entry.decidedBy }} · {{ entry.createdAt | date:'medium' }}<br>
                  {{ entry.comments || 'Comments were not captured in this historical event.' }}
                </p>
              </ion-card-content>
            </ion-card>
            <ion-card *ngIf="routePath === 'assessments/' + recordId">
              <ion-card-header>
                <ion-card-title>{{ asRecord(rows[0])['mechanismName'] || 'Protection mechanism' }} assessment · Phase 1</ion-card-title>
              </ion-card-header>
              <div class="patent-assessment-tabs" role="tablist" aria-label="Protection mechanism assessment sections">
                <button type="button" role="tab" [attr.aria-selected]="patentAssessmentTab === 'priorArt'"
                  [class.active]="patentAssessmentTab === 'priorArt'" (click)="patentAssessmentTab = 'priorArt'">Prior Art</button>
                <button type="button" role="tab" [attr.aria-selected]="patentAssessmentTab === 'fto'"
                  [class.active]="patentAssessmentTab === 'fto'" (click)="patentAssessmentTab = 'fto'">FTO</button>
                <button type="button" role="tab" [attr.aria-selected]="patentAssessmentTab === 'searchReport'"
                  [class.active]="patentAssessmentTab === 'searchReport'" (click)="patentAssessmentTab = 'searchReport'">Search Report</button>
                <button type="button" role="tab" [attr.aria-selected]="patentAssessmentTab === 'recommendation'"
                  [class.active]="patentAssessmentTab === 'recommendation'" (click)="patentAssessmentTab = 'recommendation'">Assessment Recommendation</button>
              </div>
              <ion-card-content *ngIf="patentAssessmentTab === 'priorArt'">
                <p>Record the search, relevant prior art and its implications for the subject matter being assessed.</p>
                <p *ngIf="priorArtLoading">Loading prior-art assessment…</p>
                <ion-text color="danger" *ngIf="priorArtError"><p role="alert">{{ priorArtError }}</p></ion-text>
                <ion-textarea *ngIf="priorArtReady" label="Written prior-art review" labelPlacement="stacked"
                  [(ngModel)]="priorArtReview" [maxlength]="10000" [autoGrow]="true" [disabled]="!assessmentEditable"></ion-textarea>
                <div *ngIf="priorArtLegacyFields">
                  <h3>Previously recorded prior-art information</h3>
                  <pre>{{ priorArtLegacyFields | json }}</pre>
                </div>
                <ion-button *ngIf="assessmentEditable && priorArtReady" (click)="savePriorArt()"
                  [disabled]="loading || !priorArtReview.trim()">Save prior-art review</ion-button>
                <p *ngIf="priorArtSaved">Prior-art review saved.</p>
                <h3>Supporting document (optional)</h3>
                <app-file-upload *ngIf="assessmentEditable" [uploadPath]="'/assessments/' + recordId + '/patent/priorart-doc'"
                  [endpointMetadata]="uploadMetadata" [allowedMimeTypes]="['application/pdf']" accept=".pdf"></app-file-upload>
                <app-window-commenter *ngFor="let window of patentWindows"
                  [assessmentId]="recordId" [windowKey]="window" [readOnly]="!assessmentEditable"
                  (commentAdded)="markCommented($event)"></app-window-commenter>
              </ion-card-content>
              <ion-card-content *ngIf="patentAssessmentTab === 'fto'">
                <h3>FTO <small>(Freedom to Operate)</small></h3>
                <ion-textarea label="Freedom to Operate assessment" labelPlacement="stacked"
                  [(ngModel)]="freedomToOperateAssessment" [maxlength]="10000" [autoGrow]="true"
                  [disabled]="!assessmentEditable"></ion-textarea>
                <ion-textarea label="Comments" labelPlacement="stacked"
                  [(ngModel)]="freedomToOperateComments" [maxlength]="10000" [autoGrow]="true"
                  [disabled]="!assessmentEditable"></ion-textarea>
                <ion-text color="danger" *ngIf="freedomToOperateError"><p role="alert">{{ freedomToOperateError }}</p></ion-text>
                <ion-button *ngIf="assessmentEditable" (click)="saveFreedomToOperate()"
                  [disabled]="loading || !freedomToOperateAssessment.trim()">Save FTO assessment</ion-button>
              </ion-card-content>
              <ion-card-content *ngIf="patentAssessmentTab === 'searchReport'">
                <h3>Search Report</h3>
                <p *ngIf="searchReportDocumentId">
                  Uploaded {{ searchReportUploadedAt ? (searchReportUploadedAt | date:'medium') : '' }}.
                  <a [routerLink]="['/documents', searchReportDocumentId, 'view']" [queryParams]="{ returnUrl: currentUrl }">Open report</a>
                </p>
                <p *ngIf="!searchReportDocumentId">No search report has been uploaded.</p>
                <ion-textarea label="Comments" labelPlacement="stacked" [(ngModel)]="searchReportComments"
                  [maxlength]="10000" [autoGrow]="true" [disabled]="!assessmentEditable"></ion-textarea>
                <ion-checkbox [(ngModel)]="searchReportVisibleToDiscloser" [disabled]="!assessmentEditable">
                  Show report to discloser
                </ion-checkbox>
                <label class="search-report-upload" *ngIf="assessmentEditable">
                  Upload Search Report (PDF)
                  <input type="file" accept="application/pdf,.pdf" (change)="uploadSearchReport($event)">
                </label>
                <ion-text color="danger" *ngIf="searchReportError"><p role="alert">{{ searchReportError }}</p></ion-text>
                <p *ngIf="searchReportSaved">Search report and visibility setting saved.</p>
                <ion-button *ngIf="searchReportDocumentId && assessmentEditable" fill="outline"
                  (click)="saveSearchReportVisibility()" [disabled]="loading">
                  Save visibility setting
                </ion-button>
              </ion-card-content>
              <ion-card-content *ngIf="patentAssessmentTab === 'recommendation'">
                <h3>Assessment Recommendation</h3>
                <ion-item>
                  <ion-select label="Manager recommendation" labelPlacement="stacked" [(ngModel)]="patentRecommendation">
                    <ion-select-option value="PROCEED">Proceed</ion-select-option>
                    <ion-select-option value="MORE_INFORMATION_REQUIRED">More Information Required</ion-select-option>
                    <ion-select-option value="REJECT">Reject</ion-select-option>
                  </ion-select>
                </ion-item>
                <ion-textarea label="Recommendation comments" labelPlacement="stacked" [(ngModel)]="patentRecommendationComments"
                  [maxlength]="4000" [autoGrow]="true"></ion-textarea>
                <ng-container *ngIf="patentRecommendation === 'PROCEED'">
                  <ion-input label="Law firm name" labelPlacement="stacked" [(ngModel)]="patentLawFirmName"></ion-input>
                  <ion-input label="Attorney name" labelPlacement="stacked" [(ngModel)]="patentAttorneyName"></ion-input>
                  <ion-input type="email" label="Attorney email" labelPlacement="stacked" [(ngModel)]="patentAttorneyEmail"></ion-input>
                  <ion-input label="Attorney telephone" labelPlacement="stacked" [(ngModel)]="patentAttorneyTelephone"></ion-input>
                  <p>Phase 2 remains unavailable until the required Senior Manager sign-off is recorded.</p>
                </ng-container>
                <ion-textarea *ngIf="patentRecommendation === 'MORE_INFORMATION_REQUIRED'"
                  label="Information required from the discloser" labelPlacement="stacked"
                  [(ngModel)]="patentInformationRequired" [maxlength]="4000" [autoGrow]="true"></ion-textarea>
                <ion-text color="danger" *ngIf="patentRecommendationError"><p role="alert">{{ patentRecommendationError }}</p></ion-text>
                <ion-button *ngIf="assessmentEditable" (click)="savePatentRecommendation()"
                  [disabled]="loading || !patentRecommendation || !patentRecommendationComments.trim()
                    || (patentRecommendation === 'MORE_INFORMATION_REQUIRED' && !patentInformationRequired.trim())
                    || (patentRecommendation === 'PROCEED' && (!patentLawFirmName.trim() || !patentAttorneyName.trim()
                      || !patentAttorneyEmail.trim() || !patentAttorneyTelephone.trim()))">Record recommendation</ion-button>
                <h4>Recommendation history</h4>
                <p *ngIf="recommendationLoading" role="status">Loading recommendations…</p>
                <p *ngIf="recommendationError" role="alert">{{ recommendationError }}</p>
                <article *ngFor="let item of patentRecommendations" class="recommendation-entry">
                  <strong>{{ recommendationLabel(item.recommendation) }}</strong>
                  · {{ item.createdBy }} · {{ item.createdAt | date:'medium' }}
                  <p>{{ item.comments }}</p>
                  <p *ngIf="item.informationRequired">Information required: {{ item.informationRequired }}</p>
                  <p *ngIf="item.lawFirmName || item.attorneyName">
                    {{ item.lawFirmName }} · {{ item.attorneyName }} · {{ item.attorneyEmail }} · {{ item.attorneyTelephone }}
                  </p>
                </article>
              </ion-card-content>
            </ion-card>
            <ion-card *ngIf="assessmentAwaitingSignOff && (auth.user?.roles?.includes('SENIOR_MANAGER') || auth.user?.roles?.includes('ADMIN'))">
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
                <p *ngIf="decision !== 'AdditionalInfoRequired' && missingCommentLabels.length">Comments required on this page: {{ missingCommentLabels.join(', ') }}. Other assessment sections may also require comments.</p>
                <p *ngIf="!decisionComments.trim()">Enter decision comments before sign-off.</p>
                <ion-button (click)="signOff()" [disabled]="!decision || !decisionComments.trim() || loading || (decision !== 'AdditionalInfoRequired' && !hasRequiredComments) || assessmentStatus !== 'SUBMITTED'">Record decision</ion-button>
              </ion-card-content>
            </ion-card>
            <h2>Assessment window comments</h2>
            <app-window-commenter *ngFor="let window of assessmentWindows"
              [assessmentId]="recordId" [windowKey]="window" [readOnly]="!assessmentEditable"
              (commentAdded)="markCommented($event)"></app-window-commenter>
            <app-file-upload *ngIf="assessmentEditable" [endpointMetadata]="uploadMetadata" [allowedMimeTypes]="uploadMimeTypes"></app-file-upload>
          </section>

          <!-- PBR Specific Logic -->
          <section *ngIf="recordId && (isPbrAssessment || (routePath === 'assessments/' + recordId && assessmentMechanism === 'PBR'))">
            <p *ngIf="isPbrAssessment && assessmentStatus" class="assessment-completion">
              {{ assessmentStatus === 'SIGNED_OFF' ? 'Assessment complete (signed off)' : 'Assessment not complete' }}
            </p>
            <app-disclosure-context *ngIf="isPbrAssessment" [assessmentId]="recordId"></app-disclosure-context>
            <p *ngIf="pbrLoading">Loading PBR assessment…</p>
            <ion-text color="danger" *ngIf="pbrLoadError"><p role="alert">{{ pbrLoadError }}</p></ion-text>
            <ion-card *ngIf="pbrReady">
              <ion-card-header><ion-card-title>Protectability assessment</ion-card-title></ion-card-header>
              <ion-card-content>
                <ion-item><ion-textarea label="Variety overview (max 200 words)" labelPlacement="stacked"
                  [(ngModel)]="pbr.varietyOverview" [maxlength]="2000" [autoGrow]="true" [disabled]="!assessmentEditable"></ion-textarea></ion-item>
                <ion-item><ion-textarea label="Innovation and novelty" labelPlacement="stacked"
                  [(ngModel)]="pbr.innovationNovelty" [maxlength]="1500" [autoGrow]="true" [disabled]="!assessmentEditable"></ion-textarea></ion-item>
                <ion-item><ion-textarea label="Commercial potential" labelPlacement="stacked"
                  [(ngModel)]="pbr.commercialPotential" [maxlength]="1500" [autoGrow]="true" [disabled]="!assessmentEditable"></ion-textarea></ion-item>
                <ion-item><ion-textarea label="Strategic alignment" labelPlacement="stacked"
                  [(ngModel)]="pbr.strategicAlignment" [maxlength]="1500" [autoGrow]="true" [disabled]="!assessmentEditable"></ion-textarea></ion-item>
                <ion-item><ion-textarea label="Ownership confirmation (max 1500 characters)" labelPlacement="stacked"
                  [(ngModel)]="pbr.ownershipConfirmation" [maxlength]="1500" [autoGrow]="true" [disabled]="!assessmentEditable"></ion-textarea></ion-item>
                <ion-item><ion-textarea label="Collaborator and third-party rights (max 1500 characters)" labelPlacement="stacked"
                  [(ngModel)]="pbr.collaboratorRights" [maxlength]="1500" [autoGrow]="true" [disabled]="!assessmentEditable"></ion-textarea></ion-item>
                <ion-item><ion-textarea label="Funding, MTA, research, ABS and employment review (max 1500 characters)" labelPlacement="stacked"
                  [(ngModel)]="pbr.fundingAgreements" [maxlength]="1500" [autoGrow]="true" [disabled]="!assessmentEditable"></ion-textarea></ion-item>
                <ion-item>
                  <ion-select label="Conclusion" labelPlacement="stacked" [(ngModel)]="pbr.conclusion" [disabled]="!assessmentEditable">
                    <ion-select-option value="Suitable">Suitable</ion-select-option>
                    <ion-select-option value="AdditionalData">Additional data</ion-select-option>
                    <ion-select-option value="NotRecommended">Not recommended</ion-select-option>
                  </ion-select>
                </ion-item>
                <ion-item *ngFor="let property of pbrProperties">
                  <ion-select [label]="property.label" labelPlacement="stacked" [(ngModel)]="pbr[property.key]" [disabled]="!assessmentEditable">
                    <ion-select-option [value]="true">Yes</ion-select-option>
                    <ion-select-option [value]="false">No</ion-select-option>
                  </ion-select>
                </ion-item>
                <p *ngIf="pbrMissingAnswers.length">No recorded answer: {{ pbrMissingAnswers.join(', ') }}.</p>
                <ion-note color="warning" *ngIf="assessmentEditable && !pbrValid">
                  Check the 200-word overview limit, 150-word strategic limits, 1500-character ownership limits, and four protectability answers.
                </ion-note>
                <ion-button *ngIf="assessmentEditable" (click)="savePbr()" [disabled]="loading || !pbrValid">Save PBR assessment</ion-button>
              </ion-card-content>
            </ion-card>
            <p>Record a written review of relevant prior varieties or developments, including sources and their implications. Supporting documents are optional.</p>
            <app-window-commenter *ngFor="let window of pbrWindows"
              [assessmentId]="recordId" [windowKey]="window" [readOnly]="!assessmentEditable"
              (commentAdded)="markCommented($event)"></app-window-commenter>
            <ion-card *ngIf="isPbrAssessment">
              <ion-card-header><ion-card-title>Protection strategy countries</ion-card-title></ion-card-header>
              <ion-card-content>
                <app-country-picker [(selectedIds)]="selectedCountryIds"></app-country-picker>
                <ion-note *ngIf="selectedCountryIds.length === 0" color="warning">Select at least one country before closing the report.</ion-note>
              </ion-card-content>
            </ion-card>
          </section>

          <!-- Country Selection Specific Logic -->
          <section *ngIf="isCountrySelection">
            <app-country-picker [(selectedIds)]="selectedCountryIds"></app-country-picker>
            <ion-button (click)="create()" [disabled]="!selectedCountryIds.length || loading">
              Save selected countries
            </ion-button>
            <p *ngIf="countrySelectionSaved" role="status">Selected countries are saved.</p>
            <ion-button *ngIf="countrySelectionSaved && routePath.startsWith('pbr/strategy/')"
              [routerLink]="['/pbr/strategy', recordId, 'close']">
              Continue to PBR application
            </ion-button>
          </section>

          <section *ngIf="isPbrStrategyClose">
            <h2>Complete PBR strategy</h2>
            <p *ngIf="closedPbrApplicationId" role="status">
              The PBR application request was created (application #{{ closedPbrApplicationId }}).
            </p>
            <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
            <ion-button *ngIf="!closedPbrApplicationId" (click)="closePbrStrategy()" [disabled]="loading">
              {{ loading ? 'Creating request…' : 'Create PBR application request' }}
            </ion-button>
          </section>

          <!-- Patent Prior Art Assessment (Existing) -->
          <section *ngIf="isPatent && recordId && !isPatentStrategy">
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

          <!-- Patent Filing Strategy Form (New) -->
          <section *ngIf="isPatentStrategy && recordId">
            <ion-card>
              <ion-card-header>
                <ion-card-title>Patent filing strategy</ion-card-title>
                <ion-card-subtitle>Recommendation (max 200 words) and target jurisdictions</ion-card-subtitle>
              </ion-card-header>
              <ion-card-content>
                <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
                <ion-item>
                  <ion-textarea label="Filing recommendation (max 200 words)" labelPlacement="stacked"
                    [(ngModel)]="patentStrategy.recommendation" [maxlength]="4000" [autoGrow]="true"></ion-textarea>
                </ion-item>
                <ion-note color="warning" *ngIf="strategyWordCount > 200">
                  {{ strategyWordCount }} words — the recommendation must be 200 words or fewer.
                </ion-note>
                <ion-note *ngIf="strategyWordCount <= 200 && strategyWordCount > 0">
                  {{ strategyWordCount }} words.
                </ion-note>
                <h3>Target jurisdictions</h3>
                <app-country-picker [(selectedIds)]="patentStrategy.jurisdictionIds"></app-country-picker>
                <ion-note *ngIf="patentStrategy.jurisdictionIds.length === 0" color="warning">
                  Select at least one jurisdiction.
                </ion-note>
                <ion-note *ngIf="patentStrategy.jurisdictionIds.length > 0">
                  {{ patentStrategy.jurisdictionIds.length }} jurisdiction(s) selected.
                </ion-note>
                <div class="form-actions">
                  <ion-button (click)="savePatentStrategy()" [disabled]="loading || !strategyValid">
                    {{ loading ? 'Saving…' : 'Save strategy' }}
                  </ion-button>
                </div>
              </ion-card-content>
            </ion-card>
          </section>

          <!-- Patent Case Page Cards (File, Specification, Close, Office Action Decision) -->
          <ion-card *ngIf="routePath === 'patents/cases/' + recordId">
            <ion-card-header><ion-card-title>File patent case</ion-card-title></ion-card-header>
            <ion-card-content>
              <ion-item><ion-input label="Application number" labelPlacement="stacked" [(ngModel)]="patentFiling.applicationNumber"></ion-input></ion-item>
              <ion-item><ion-input type="date" label="Filing date" labelPlacement="stacked" [(ngModel)]="patentFiling.filingDate"></ion-input></ion-item>
              <ion-item><ion-input type="date" label="Priority date" labelPlacement="stacked" [(ngModel)]="patentFiling.priorityDate"></ion-input></ion-item>
              <ion-item>
                <ion-select label="Jurisdiction" labelPlacement="stacked" [(ngModel)]="patentFiling.jurisdictionId">
                  <ion-select-option *ngFor="let j of jurisdictions" [value]="j.id">{{ j.name }}</ion-select-option>
                </ion-select>
              </ion-item>
              <ion-button (click)="filePatentCase()"
                [disabled]="loading || !patentFiling.applicationNumber || !patentFiling.filingDate || !patentFiling.priorityDate || !patentFiling.jurisdictionId">
                File case
              </ion-button>
            </ion-card-content>
          </ion-card>

          <ion-card *ngIf="routePath === 'patents/cases/' + recordId">
            <ion-card-header><ion-card-title>Specification versions</ion-card-title></ion-card-header>
            <ion-card-content>
              <app-file-upload [uploadPath]="'/patent/cases/' + recordId + '/specification-versions'"
                [endpointMetadata]="{ patentCaseId: recordId }"
                [allowedMimeTypes]="['application/pdf']" accept=".pdf"
                (uploaded)="load()"></app-file-upload>
              <ion-item *ngFor="let v of specificationVersions">
                <ion-label>v{{ v.versionNumber }} · {{ v.status }}</ion-label>
                <ion-button size="small" fill="clear" (click)="updateSpecificationStatus(v)">Update</ion-button>
              </ion-item>
            </ion-card-content>
          </ion-card>

          <ion-card *ngIf="routePath === 'patents/cases/' + recordId">
            <ion-card-header>
              <ion-card-title>Office-action decisions</ion-card-title>
              <ion-card-subtitle>Record PROCEED, ABANDON or ACCEPTANCE against an office action</ion-card-subtitle>
            </ion-card-header>
            <ion-card-content>
              <p *ngIf="loadingOfficeActions" role="status">Loading office actions…</p>
              <ion-text color="danger" *ngIf="officeActionsError"><p role="alert">{{ officeActionsError }}</p></ion-text>
              <p *ngIf="!loadingOfficeActions && !officeActionsError && !officeActions.length">
                No office actions recorded for this case.
              </p>
              <div *ngFor="let action of officeActions" class="office-action-block">
                <ion-item lines="none">
                  <ion-label>
                    <h3>Office action #{{ action.id }}</h3>
                    <p>Due {{ action.dueDate | date:'mediumDate' }} · {{ action.status }}</p>
                    <p *ngIf="action.description">{{ action.description }}</p>
                  </ion-label>
                </ion-item>
                <ion-item>
                  <ion-select label="Decision" labelPlacement="stacked" [(ngModel)]="officeActionDecision[action.id]">
                    <ion-select-option value="PROCEED">Proceed (send to attorney for response)</ion-select-option>
                    <ion-select-option value="ABANDON">Abandon (close the case)</ion-select-option>
                    <ion-select-option value="ACCEPTANCE">Acceptance / grant</ion-select-option>
                  </ion-select>
                </ion-item>
                <ion-item>
                  <ion-textarea label="Comments" labelPlacement="stacked" [(ngModel)]="officeActionComments[action.id]" [autoGrow]="true"></ion-textarea>
                </ion-item>
                <ion-item>
                  <ion-textarea label="Instructions to attorney (optional)" labelPlacement="stacked" [(ngModel)]="officeActionInstructions[action.id]" [autoGrow]="true"></ion-textarea>
                </ion-item>
                <ion-button size="small" fill="outline" (click)="recordOfficeActionDecision(action)"
                  [disabled]="loading || !officeActionDecision[action.id]">
                  Record decision
                </ion-button>
              </div>
            </ion-card-content>
          </ion-card>

          <ion-card *ngIf="routePath === 'patents/cases/' + recordId">
            <ion-card-header><ion-card-title>Close patent case</ion-card-title></ion-card-header>
            <ion-card-content>
              <ion-textarea label="Reason" labelPlacement="stacked" [(ngModel)]="closeReason"></ion-textarea>
              <ion-button color="danger" (click)="closePatentCase()" [disabled]="loading">Close case</ion-button>
            </ion-card-content>
          </ion-card>

          <!-- Document Upload Logic -->
          <section *ngIf="routePath === 'documents'">
            <div class="section-heading upload-heading">
              <div><h2>Upload a document</h2><p>Choose an IP record and add a supporting document.</p></div>
            </div>
            <app-document-upload class="document-upload" (uploaded)="load()"></app-document-upload>
          </section>

        </ng-container>
      </ion-card-content>
    </ion-card>
  `,
  styles: [`
    /* No page-column rules here. The app shell (.main-content-wrapper, padding:24px)
       is the single source of the page column and horizontal padding for every
       route, dashboard included, so card edges line up with the breadcrumbs. */

    /* Dashboard */
    .dashboard-loading { display: flex; align-items: center; gap: 8px; color: var(--app-text-muted); font-size: 14px; }
    .spin { animation: spin 1s linear infinite; }
    @keyframes spin { 100% { transform: rotate(360deg); } }

    .stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 32px; }
    .stat-card { background: #fff; border: 1px solid var(--app-border); border-radius: 8px; padding: 20px; display: flex; flex-direction: column; box-shadow: 0 2px 8px rgba(0,0,0,.02); }
    .stat-label { font-size: 11px; font-weight: 600; color: var(--app-text-muted); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; }
    .stat-value { font-size: 32px; font-weight: 700; color: var(--app-text); line-height: 1; }
    .key-grid .stat-card { padding: 16px; }
    .key-grid .stat-value { font-size: 24px; }

    .breakdown-section { background: #fff; border: 1px solid var(--app-border); border-radius: 8px; padding: 24px; margin-bottom: 32px; box-shadow: 0 2px 8px rgba(0,0,0,.02); }
    .breakdown-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
    .breakdown-header h2 { margin: 0; font-size: 16px; font-weight: 650; color: var(--app-text); }
    .total-badge { font-size: 12px; color: var(--app-text-muted); font-weight: 600; }

    .breakdown-list { display: flex; flex-direction: column; gap: 20px; }
    .breakdown-item { display: flex; flex-direction: column; gap: 6px; }
    .breakdown-labels { display: flex; justify-content: space-between; align-items: flex-end; }
    .breakdown-name { font-size: 12px; color: var(--app-text); text-transform: uppercase; font-weight: 500; }
    .breakdown-count { display:flex; align-items:baseline; gap:6px; font-size: 14px; font-weight: 600; color: var(--app-text); }
    .breakdown-percent { color:var(--app-text-muted); font-size:11px; font-weight:500; }

    .bar-bg { width: 100%; height: 6px; background: var(--app-background-secondary); border-radius: 3px; overflow: hidden; }
    .bar-fill { height: 100%; background: var(--ion-color-primary); border-radius: 3px; }

    .active-labels { display: flex; margin-top: 2px; }
    .active-pill { font-size: 10px; color: var(--ion-color-primary); font-weight: 500; }

    .key-metrics-section h2 { margin: 0 0 16px; font-size: 16px; font-weight: 650; color: var(--app-text); }

    .dashboard-links { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:16px; margin-top:20px; }
    .dashboard-card { margin:0; cursor:pointer; transition:background-color 160ms ease, box-shadow 160ms ease, transform 160ms ease; }
    .dashboard-card:hover { background:var(--app-surface-hover); box-shadow:var(--app-shadow-md); transform:translateY(-2px); }
    .dashboard-card ion-card-content { display:flex; align-items:center; gap:16px; min-height:92px; }
    .dashboard-card ion-card-content > ion-icon:first-child { color:var(--ion-color-primary); font-size:26px; }
    .dashboard-card-copy { flex:1; min-width:0; overflow-wrap:anywhere; }
    .dashboard-card-copy h2 { margin:0; color:var(--app-text); font-size:15px; font-weight:650; }
    .dashboard-card-copy p { margin:6px 0 0; color:var(--app-text-muted); font-size:12px; line-height:1.45; }
    .dashboard-card .dashboard-card-arrow { color:var(--app-text-muted); font-size:18px; }

    /* Non-Dashboard Styles */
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
    .patent-assessment-tabs { display:flex; flex-wrap:wrap; gap:4px; padding:0 16px; border-bottom:1px solid var(--app-border); }
    .patent-assessment-tabs button { border:0; border-bottom:3px solid transparent; padding:10px 12px; background:transparent; color:var(--app-text-secondary); cursor:pointer; }
    .patent-assessment-tabs button.active { border-bottom-color:var(--ion-color-primary); color:var(--ion-color-primary); font-weight:650; }
    .patent-assessment-tabs button:focus-visible { outline:2px solid var(--ion-color-primary); outline-offset:2px; }
    .search-report-upload { display:block; margin:16px 0; color:var(--app-text-secondary); }
    .search-report-upload input { display:block; margin-top:8px; max-width:100%; }
    .recommendation-entry { margin:12px 0; padding:12px; border:1px solid var(--app-border-light); border-radius:6px; overflow-wrap:anywhere; }
    .recommendation-entry p { margin:6px 0 0; white-space:pre-wrap; }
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
    .office-action-block { border:1px solid var(--app-border-light); border-radius:8px; padding:12px; margin-bottom:12px; background:var(--app-background-secondary); }
    .office-action-block ion-button { margin-top:8px; }

    @media (max-width:1100px) { .dashboard-links { grid-template-columns:repeat(2,minmax(0,1fr)); } }
    @media (max-width:640px) { .dashboard-links { grid-template-columns:1fr; } .form-grid { grid-template-columns:1fr; gap:0; } .section-heading { align-items:flex-start; flex-direction:column; } .section-heading ion-button { align-self:flex-end; } .form-actions ion-button { width:100%; } .record-list { grid-template-columns:1fr; } }
  `]
})
export class WorkflowPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ApiService);
  private readonly assessments = inject(AssessmentService);
  private readonly patent = inject(PatentService);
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
  readonly currentUrl = this.router.url;
  readonly workflowKey = String(this.route.snapshot.data['workflow'] ?? '');
  readonly workflowProtectionCode = isProtectionWorkflow(this.workflowKey) ? protectionTypes[this.workflowKey] : '';
  readonly isNewDisclosure = this.routePath === 'disclosures/new'
    || (!!this.workflowProtectionCode && this.routePath === `workflows/${this.workflowKey}/disclosures/new`);
  readonly isDisclosure = this.routePath.startsWith('disclosures') || this.isNewDisclosure;
  readonly isAssessment = this.routePath.startsWith('assessments');
  readonly isAssessmentSubmit = /^assessments\/\d+\/submit$/.test(this.routePath);
  readonly isAssessmentCreation = this.routePath === 'assessments/new' || this.routePath.endsWith('/assessments/new');
  readonly canChooseAssessmentDisclosure = this.routePath === 'assessments/new';
  readonly isPbrAssessment = this.routePath.startsWith('pbr/assessment');
  readonly isPbrStrategyClose = /^pbr\/strategy\/\d+\/close$/.test(this.routePath);
  readonly isCountrySelection = this.routePath.endsWith('/countries');
  readonly isPatent = this.routePath.startsWith('patents');
  readonly isPatentAssessment = /^patents\/assessment\/\d+$/.test(this.routePath);
  readonly isPatentStrategy = /^patents\/strategy\/\d+$/.test(this.routePath);
  readonly isDocuments = this.routePath === 'documents';

  // Dashboard state
  dashboardMetrics: DashboardMetrics | null = null;
  loadingDashboard = false;

  get canManageAssessments(): boolean {
    return this.auth.user?.roles.some((role) => ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'].includes(role)) ?? false;
  }
  readonly pbrWindows = ['PBR_PRIOR_VARIETY', 'PBR_OVERVIEW', 'PBR_INNOVATION', 'PBR_COMMERCIAL', 'PBR_ALIGNMENT', 'PBR_OWNERSHIP', 'PBR_COLLABORATORS', 'PBR_AGREEMENTS'];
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
    : this.isDisclosure ? [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/png',
      'image/jpeg'
    ] : [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];
  decision = '';
  decisionComments = '';
  decisionHistory: AssessmentDecision[] = [];
  decisionHistoryError = '';
  protectionMechanisms: ProtectionMechanism[] = [];
  selectedProtectionMechanismId: number | null = null;
  selectedAssessmentProtectionMechanismIds: number[] = [];
  selectedAssessmentDisclosureId: number | null = null;
  eligibleAssessmentDisclosures: AssessmentDisclosureOption[] = [];
  assessmentDisclosureLoading = false;
  assessmentDisclosureError = '';
  assessmentProtectionChangeReason = '';
  readonly nationalities = [...iso31661].sort((a, b) => a.name.localeCompare(b.name));
  private readonly commentedWindowKeys = new Set<string>();
  signatureData = '';
  selectedCountryIds: number[] = [];
  countrySelectionSaved = false;
  closedPbrApplicationId: number | null = null;
  pbr = {
    varietyOverview: '',
    innovationNovelty: '',
    commercialPotential: '',
    strategicAlignment: '',
    conclusion: '',
    ownershipConfirmation: '',
    collaboratorRights: '',
    fundingAgreements: '',
    isClarity: null as boolean | null,
    isUniformity: null as boolean | null,
    isStability: null as boolean | null,
    isNovelty: null as boolean | null
  };
  pbrReady = false;
  pbrLoading = false;
  pbrLoadError = '';
  disclosure = {
    date: new Date().toISOString().slice(0, 10),
    campusId: '',
    seniorResearchManagerId: '',
    campusName: this.auth.user?.campus ?? '',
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
  inventors: DisclosureInventor[] = [this.newInventor()];
  externalParties: DisclosureExternalParty[] = [];
  disclosureAttachment: File | null = null;
  disclosureAttachmentDescription = '';
  disclosureAttachmentError = '';
  readonly links = [
    { path: '/disclosures', label: 'Disclosures', description: 'View and manage submitted IP disclosures.', icon: 'document-text-outline' },
    { path: '/disclosures/new', label: 'Create disclosure', description: 'Record a new invention or research output.', icon: 'create-outline' },
    { path: '/assessments', label: 'Assessments', description: 'Review IP assessments and recommendations.', icon: 'shield-checkmark-outline' },
    { path: '/workflows/pbr', label: 'Plant Breeder’s Rights', description: 'Review the PBR workflow and available records.', icon: 'ribbon-outline' },
    { path: '/workflows/patent', label: 'Patents', description: 'Review the patent workflow and available records.', icon: 'folder-open-outline' },
    { path: '/patents', label: 'Patent cases & strategies', description: 'File cases, manage specifications, record office-action decisions.', icon: 'ribbon-outline' },
    { path: '/patents/renewals', label: 'Patent renewals', description: 'Instruct the attorney and record renewal payments.', icon: 'time-outline' },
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
  priorArtReview = '';
  patentAssessmentTab: 'priorArt' | 'fto' | 'searchReport' | 'recommendation' = 'priorArt';
  freedomToOperateAssessment = '';
  freedomToOperateComments = '';
  freedomToOperateError = '';
  searchReportDocumentId: number | null = null;
  searchReportUploadedAt = '';
  searchReportVisibleToDiscloser = false;
  searchReportComments = '';
  searchReportError = '';
  searchReportSaved = false;
  patentRecommendation: PatentAssessmentRecommendation['recommendation'] | '' = '';
  patentRecommendationComments = '';
  patentInformationRequired = '';
  patentLawFirmName = '';
  patentAttorneyName = '';
  patentAttorneyEmail = '';
  patentAttorneyTelephone = '';
  patentRecommendations: PatentAssessmentRecommendation[] = [];
  recommendationLoading = false;
  recommendationError = '';
  patentRecommendationError = '';
  priorArtLegacyFields: Record<string, unknown> | null = null;
  priorArtLoading = false;
  priorArtReady = false;
  priorArtSaved = false;
  priorArtError = '';
  payloadText = '{}';
  downloadingId: number | null = null;

  // Patent Filing / Strategy
  patentStrategy = {
    recommendation: '',
    jurisdictionIds: [] as number[]
  };
  patentFiling = {
    applicationNumber: '',
    filingDate: '',
    priorityDate: '',
    jurisdictionId: null as number | null
  };
  closeReason = '';
  specificationVersions: Array<{ id: number; versionNumber: number; status: string }> = [];
  jurisdictions: Array<{ id: number; name: string }> = [];

  // Office Actions
  officeActions: Array<{ id: number; dueDate: string; description: string; status: string }> = [];
  officeActionDecision: Record<number, 'PROCEED' | 'ABANDON' | 'ACCEPTANCE' | null> = {};
  officeActionComments: Record<number, string> = {};
  officeActionInstructions: Record<number, string> = {};
  officeActionsError = '';
  loadingOfficeActions = false;

  constructor() {
    if (this.dashboard) {
      this.loadDashboardMetrics();
    } else {
      if (this.endpoint && !this.canCreate) this.load();
      if (this.isAssessmentCreation || this.isNewDisclosure) this.loadProtectionMechanisms();
      if (this.isAssessmentCreation) this.loadEligibleAssessmentDisclosures();
      if (this.isPatentAssessment || this.isAssessmentSubmit) this.loadAssessmentHeading();
    }
  }

  /**
   * Loads the dashboard metrics from the backend.
   *
   * The `/dashboard` route returns the full DashboardMetrics payload
   * (plus the legacy per-user counters, which are ignored here).
   * Any field missing from the response is defaulted so the template cannot
   * receive `undefined` for a numeric field.
   */
  private loadDashboardMetrics(): void {
    this.loadingDashboard = true;
    this.error = '';
    this.api.get<Partial<DashboardMetrics>>('/dashboard').subscribe({
      next: (payload) => {
        // 1. Map the breakdown and ensure numbers are valid
        const breakdown = (payload.portfolioBreakdown ?? []).map((row) => ({
          category: String(row.category ?? 'UNKNOWN'),
          count: Number(row.count ?? 0),
          activeCount: typeof row.activeCount === 'number' ? row.activeCount : undefined
        }));

        // 2. Sum the counts to get the TRUE total (including legacy assets)
        const calculatedTotal = breakdown.reduce((sum, item) => sum + item.count, 0);
        
        // 3. Use the API's total if it's valid and > 0. Otherwise, fall back to our sum.
        const totalIpAssets = (payload.totalIpAssets && payload.totalIpAssets > 0) 
          ? payload.totalIpAssets 
          : calculatedTotal;

        this.dashboardMetrics = {
          dashboardScope: payload.dashboardScope ?? 'full',
          totalIpAssets: totalIpAssets,
          activeIpAssets: payload.activeIpAssets ?? 0,
          activeLicences: payload.activeLicences ?? 0,
          grantedPatents: payload.grantedPatents ?? 0,
          pendingDisclosures: payload.pendingDisclosures ?? 0,
          totalDisclosures: payload.totalDisclosures ?? 0,
          activeResearchers: payload.activeResearchers ?? 0,
          commercialisations: payload.commercialisations ?? 0,
          portfolioBreakdown: breakdown
        };

        this.loadingDashboard = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Dashboard metrics could not be loaded', error);
        this.error = 'Could not load dashboard metrics.';
        this.loadingDashboard = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  closePbrStrategy(): void {
    if (!this.recordId || this.loading || this.closedPbrApplicationId) return;
    this.loading = true;
    this.error = '';
    this.api.post<{ application: { id: number } }>(`/pbr/strategy/${this.recordId}/close`, {}).subscribe({
      next: (result) => {
        this.closedPbrApplicationId = result.application.id;
        this.loading = false;
        this.load();
      },
      error: (error: unknown) => {
        console.error('PBR strategy could not be completed', error);
        this.error = 'Could not create the PBR application request.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  /** Each portfolio bar is this category's share of the total IP assets tracked by the portal. */
  portfolioPercent(count: number): number {
    const total = this.dashboardMetrics?.totalIpAssets ?? 0;
    if (!Number.isFinite(total) || total <= 0) return 0;
    const value = (Number(count) / total) * 100;
    return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value * 10) / 10)) : 0;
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
    return status === 'IN_PROGRESS';
  }

  get assessmentAwaitingSignOff(): boolean {
    return this.assessmentStatus === 'SUBMITTED' || this.patentAssessmentStatus === 'SUBMITTED';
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

  get selectedAssessmentDisclosure(): AssessmentDisclosureOption | null {
    return this.eligibleAssessmentDisclosures.find((item) => item.id === this.selectedAssessmentDisclosureId) ?? null;
  }

  get assessmentProtectionOverride(): boolean {
    const screenedId = this.selectedAssessmentDisclosure?.screeningProtectionMechanismId ?? null;
    return screenedId !== null
      && this.selectedAssessmentProtectionMechanismIds.some((id) => id !== screenedId);
  }

  get assessmentSelectionHasExisting(): boolean {
    const disclosure = this.selectedAssessmentDisclosure;
    return disclosure !== null
      && this.selectedAssessmentProtectionMechanismIds.some((id) => this.hasExistingAssessment(disclosure, id));
  }

  private loadEligibleAssessmentDisclosures(): void {
    this.assessmentDisclosureLoading = true;
    this.assessmentDisclosureError = '';
    this.assessments.eligibleDisclosures().subscribe({
      next: (disclosures) => {
        this.eligibleAssessmentDisclosures = disclosures;
        if (this.recordId) this.selectedAssessmentDisclosureId = this.recordId;
        this.selectRequestedAssessmentMechanism();
        this.assessmentDisclosureLoading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Eligible disclosures could not be loaded for assessment creation', error);
        this.assessmentDisclosureError = 'Could not load submitted disclosures. Retry the page before creating an assessment.';
        this.assessmentDisclosureLoading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  onAssessmentDisclosureChange(): void {
    this.assessmentProtectionChangeReason = '';
    this.selectRequestedAssessmentMechanism();
  }

  private selectRequestedAssessmentMechanism(): void {
    const screenedId = this.selectedAssessmentDisclosure?.screeningProtectionMechanismId ?? null;
    this.selectedAssessmentProtectionMechanismIds = screenedId !== null
      && (!this.selectedAssessmentDisclosure || !this.hasExistingAssessment(this.selectedAssessmentDisclosure, screenedId))
      ? [screenedId]
      : [];
  }

  existingAssessmentTypes(disclosure: AssessmentDisclosureOption): string {
    const ids = disclosure.existingAssessmentMechanismIds.split(',').filter(Boolean);
    if (!ids.length) return 'None';
    return ids.map((id) => this.protectionMechanisms.find((mechanism) => mechanism.id === Number(id))?.name ?? 'Unknown')
      .join(', ');
  }

  hasExistingAssessment(disclosure: AssessmentDisclosureOption, mechanismId: number): boolean {
    return disclosure.existingAssessmentMechanismIds.split(',').includes(String(mechanismId));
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

  get contributionTotal(): number {
    return [...this.inventors, ...this.externalParties]
      .reduce((sum, person) => sum + Number(person.contributionPercent), 0);
  }

  private validContribution(value: number): boolean {
    if (value === null || value === undefined || String(value).trim() === '') return false;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 && number <= 100
      && Math.abs(number * 100 - Math.round(number * 100)) < 1e-8;
  }

  get disclosureFormValid(): boolean {
    const usernames = this.inventors.flatMap((inventor) => inventor.arcUsername ? [inventor.arcUsername.toLowerCase()] : []);
    return Boolean(this.protectionMechanisms.find((item) => item.id === this.selectedProtectionMechanismId
      && (!this.workflowProtectionCode || item.code === this.workflowProtectionCode)))
      && this.disclosure.projectName.trim().length > 0
      && this.disclosure.title.trim().length > 0
      && this.disclosure.declarationConfirmed
      && this.disclosure.declarationPlace.trim().length > 0
      && !this.disclosureAttachmentError
      && this.inventors.length > 0
      && new Set(usernames).size === usernames.length
      && this.inventors.every((inventor) =>
        inventor.fullName.trim().length > 0
        && Boolean(inventor.arcUsername || inventor.signatureDataUrl)
        && (!inventor.arcUsername || !inventor.signatureDataUrl || this.isOwnInventor(inventor))
        && this.validContribution(inventor.contributionPercent)
      )
      && this.externalParties.every((party) => party.fullName.trim().length > 0 && this.validContribution(party.contributionPercent))
      && Math.abs(this.contributionTotal - 100) < 0.001;
  }

  addInventor(): void {
    this.inventors.push(this.newInventor());
  }

  isOwnInventor(inventor: DisclosureInventor): boolean {
    const username = this.auth.user?.username;
    return Boolean(username && inventor.arcUsername
      && username.toLowerCase() === inventor.arcUsername.toLowerCase());
  }

  removeInventor(index: number): void {
    this.inventors.splice(index, 1);
  }

  setInventorSignature(index: number, signatureDataUrl: string): void {
    const inventor = this.inventors[index];
    if (inventor) inventor.signatureDataUrl = signatureDataUrl;
  }

  setInventorName(index: number, name: string): void {
    const inventor = this.inventors[index];
    if (inventor && inventor.fullName !== name) {
      inventor.fullName = name;
      inventor.signatureDataUrl = '';
      inventor.signatureDate = '';
      inventor.signaturePlace = '';
    }
  }

  setInventorAccount(index: number, username?: string): void {
    const inventor = this.inventors[index];
    if (inventor) {
      inventor.arcUsername = username;
      inventor.signatureDataUrl = '';
      inventor.signatureDate = '';
      inventor.signaturePlace = '';
    }
  }

  addExternalParty(): void {
    this.externalParties.push({ fullName: '', company: '', capacity: '', idPassport: '', nationality: '', contributionPercent: 0 });
  }

  removeExternalParty(index: number): void {
    this.externalParties.splice(index, 1);
  }

  setDisclosureAttachment(selection: { file: File | null; error: string }): void {
    this.disclosureAttachment = selection.file;
    this.disclosureAttachmentError = selection.error;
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

      const ownSignatures: Array<{ inventorId: number; inventor: DisclosureInventor }> = [];
      for (const inventor of this.inventors) {
        const added = await firstValueFrom(this.api.post<{ inventor?: { id: number } }>(`/disclosures/${disclosureId}/inventors`, {
          fullName: inventor.fullName,
          campusCompany: inventor.campusCompany,
          idPassport: inventor.idPassport ?? '',
          nationality: inventor.nationality,
          contributionPercent: Number(inventor.contributionPercent),
          ...(inventor.arcUsername ? { arcUsername: inventor.arcUsername } : {
            signatureBase64: inventor.signatureDataUrl.replace(/^data:image\/png;base64,/, ''),
            signatureContentType: 'image/png',
            ...(inventor.signatureDate ? { signatureDate: inventor.signatureDate } : {}),
            ...(inventor.signaturePlace?.trim() ? { signaturePlace: inventor.signaturePlace.trim() } : {})
          })
        }));
        if (inventor.arcUsername && inventor.signatureDataUrl) {
          const inventorId = added.inventor?.id;
          if (!Number.isInteger(inventorId) || !inventorId || inventorId < 1) {
            throw new Error('The backend did not return the inventor identifier.');
          }
          ownSignatures.push({ inventorId, inventor });
        }
      }
      for (const party of this.externalParties) {
        await firstValueFrom(this.api.post(`/disclosures/${disclosureId}/external-parties`, {
          ...party, contributionPercent: Number(party.contributionPercent)
        }));
      }
      if (this.disclosureAttachment) {
        await firstValueFrom(this.documents.upload(this.disclosureAttachment, {
          documentDescription: this.disclosureAttachmentDescription.trim()
        }, `/disclosures/${disclosureId}/attach-description`));
      }
      for (const { inventorId, inventor } of ownSignatures) {
        await firstValueFrom(this.api.post(`/disclosures/${disclosureId}/inventors/${inventorId}/sign`, {
          signatureBase64: inventor.signatureDataUrl.replace(/^data:image\/png;base64,/, ''),
          signatureContentType: 'image/png',
          ...(inventor.signatureDate ? { signatureDate: inventor.signatureDate } : {}),
          ...(inventor.signaturePlace?.trim() ? { signaturePlace: inventor.signaturePlace.trim() } : {})
        }));
      }
      await this.router.navigate(['/disclosures', disclosureId]);
    } catch (error: unknown) {
      console.error('Disclosure draft could not be saved', error);
      this.error = 'The draft, a contributor or the selected attachment could not be saved. A partial draft may exist; check the disclosure list before retrying.';
    } finally {
      this.loading = false;
    }
  }

  private newInventor() {
    return {
      fullName: '',
      campusCompany: '',
      idPassport: '',
      nationality: '',
      contributionPercent: 100,
      signatureDataUrl: ''
    };
  }

  get missingCommentLabels(): string[] {
    const required = this.routePath === `assessments/${this.recordId}`
      ? [...this.assessmentWindows, ...this.patentWindows.filter((window) => window !== 'PATENT_OA_SUMMARY'),
        ...(this.assessmentMechanism === 'PBR' ? this.pbrWindows : [])]
      : this.isPbrAssessment
        ? [...this.assessmentWindows, ...this.patentWindows.filter((window) => window !== 'PATENT_OA_SUMMARY'), ...this.pbrWindows]
        : this.isPatent
          ? [...this.assessmentWindows, ...this.patentWindows.filter((window) => window !== 'PATENT_OA_SUMMARY')]
          : this.assessmentWindows;
    return required.filter((window) => !this.commentedWindowKeys.has(window))
      .map((window) => commentWindowLabels[window] ?? window);
  }

  get hasRequiredComments(): boolean {
    return this.missingCommentLabels.length === 0;
  }

  get pbrMissingAnswers(): string[] {
    return this.pbrProperties.filter((property) => this.pbr[property.key] === null).map((property) => property.label);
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
      && protectability.every((value) => typeof value === 'boolean')
      && (this.pbr.conclusion !== 'Suitable' || protectability.every(Boolean));
  }

  get strategyWordCount(): number {
    return this.wordCount(this.patentStrategy.recommendation);
  }
  get strategyValid(): boolean {
    return this.patentStrategy.recommendation.trim().length > 0
      && this.strategyWordCount <= 200
      && this.patentStrategy.jurisdictionIds.length > 0;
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
          ?? (this.isDisclosure && this.recordId && result['disclosure'] ? [result['disclosure']]
            : this.isPbrStrategyClose && result['pbr'] ? [result['pbr']] : [result]);
        this.loaded = true;
        this.loading = false;
        if (this.isCountrySelection && this.routePath.startsWith('pbr/strategy/')) {
          this.selectedCountryIds = this.rows.map((row) => this.asRecord(row)['id'])
            .filter((id): id is number => typeof id === 'number' && Number.isInteger(id));
          this.countrySelectionSaved = this.selectedCountryIds.length > 0;
        }
        if (this.isPbrStrategyClose) {
          const applicationId = this.asRecord(this.rows[0])['applicationId'];
          this.closedPbrApplicationId = typeof applicationId === 'number' ? applicationId : null;
        }
        if (this.routePath === `assessments/${this.recordId}` && this.assessmentMechanism) {
          this.loadPriorArt();
          this.loadPatentRecommendations();
        }
        if (this.isPbrAssessment || (this.routePath === `assessments/${this.recordId}` && this.assessmentMechanism === 'PBR')) this.loadPbr();
        if (this.recordId && this.routePath === `assessments/${this.recordId}`) this.loadDecisionHistory();
        if (this.routePath === `patents/cases/${this.recordId}`) this.loadPatentContext();
        if (this.isPatentStrategy) this.loadPatentStrategy();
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

  private loadPatentStrategy(): void {
    if (!this.recordId) return;
    this.api.get<Array<{ strategyJson: string }>>(`/assessments/${this.recordId}/patent/strategy`).subscribe({
      next: (rows) => {
        const latest = rows[rows.length - 1];
        if (!latest?.strategyJson) return;
        try {
          const parsed = JSON.parse(latest.strategyJson) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const record = parsed as Record<string, unknown>;
            if (typeof record['recommendation'] === 'string') {
              this.patentStrategy.recommendation = record['recommendation'];
            }
            if (Array.isArray(record['jurisdictionIds'])) {
              this.patentStrategy.jurisdictionIds = record['jurisdictionIds']
                .filter((value): value is number => typeof value === 'number' && Number.isInteger(value));
            }
          }
        } catch (error) {
          console.error('Saved patent strategy could not be parsed', error);
        }
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status !== 404) {
          console.error('Patent strategy could not be loaded', error);
        }
      }
    });
  }

  private loadPatentContext(): void {
    if (!this.recordId) return;
    this.api.get<{ patentCase: { jurisdictionId: number | null } }>(`/patent/cases/${this.recordId}`)
      .subscribe({
        next: (ctx) => {
          if (ctx.patentCase.jurisdictionId) this.patentFiling.jurisdictionId = ctx.patentCase.jurisdictionId;
          this.changeDetector.markForCheck();
        }
      });
    this.api.get<Array<{ id: number; versionNumber: number; status: string }>>(
      `/patent/cases/${this.recordId}/specification-versions`)
      .subscribe({ next: (rows) => { this.specificationVersions = rows; this.changeDetector.markForCheck(); } });
    this.api.get<Array<{ id: number; name: string }>>('/countries')
      .subscribe({ next: (rows) => { this.jurisdictions = rows; this.changeDetector.markForCheck(); } });
    this.loadOfficeActions();
  }

  private loadOfficeActions(): void {
    if (!this.recordId) return;
    this.loadingOfficeActions = true;
    this.officeActionsError = '';
    this.api.get<Array<{ id: number; dueDate: string; description: string; status: string }>>(
      `/patent/cases/${this.recordId}/office-actions`)
      .subscribe({
        next: (rows) => {
          this.officeActions = rows;
          this.loadingOfficeActions = false;
          this.changeDetector.markForCheck();
        },
        error: (error: unknown) => {
          console.error('Office actions could not be loaded', error);
          this.officeActionsError = 'Could not load office actions for this case.';
          this.loadingOfficeActions = false;
          this.changeDetector.markForCheck();
        }
      });
  }

  savePatentStrategy(): void {
    if (!this.recordId || this.loading || !this.strategyValid) return;
    this.loading = true;
    this.error = '';
    this.api.post<{ strategy: { id: number } }>(`/assessments/${this.recordId}/patent/strategy`, {
      recommendation: this.patentStrategy.recommendation.trim(),
      jurisdictionIds: this.patentStrategy.jurisdictionIds
    }).subscribe({
      next: (result) => {
        this.loading = false;
        if (!Number.isInteger(result.strategy?.id) || result.strategy.id <= 0) {
          this.error = 'The filing strategy was saved, but the server did not return its identifier.';
          this.changeDetector.markForCheck();
          return;
        }
        void this.router.navigate(['/patents/strategy', result.strategy.id, 'cases']);
      },
      error: (error: unknown) => {
        console.error('Patent strategy could not be saved', error);
        const detail: unknown = error instanceof HttpErrorResponse ? error.error : null;
        const message = detail && typeof detail === 'object' && 'error' in detail
          ? (detail as { error?: { message?: unknown } }).error?.message : null;
        this.error = typeof message === 'string'
          ? message
          : 'Could not save the patent filing strategy. Check the recommendation length and selected jurisdictions.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  filePatentCase(): void {
    if (!this.recordId || this.loading || !this.patentFiling.jurisdictionId
      || !this.patentFiling.applicationNumber || !this.patentFiling.filingDate
      || !this.patentFiling.priorityDate) return;
    this.loading = true;
    this.error = '';
    this.api.post(`/patent/cases/${this.recordId}/file`, this.patentFiling).subscribe({
      next: () => { this.loading = false; this.load(); },
      error: (error: unknown) => {
        console.error('Patent case could not be filed', error);
        this.error = 'Could not file the patent case. Check the fields and retry.';
        this.loading = false;
      }
    });
  }

  updateSpecificationStatus(version: { id: number; status: string }): void {
    const status = window.prompt('New status?', version.status);
    if (!status) return;
    this.api.patch(`/patent/cases/${this.recordId}/specification-versions/${version.id}`, { status })
      .subscribe({
        next: () => this.load(),
        error: (error: unknown) => {
          console.error('Specification status could not be updated', error);
          this.error = 'Could not update the specification status.';
        }
      });
  }

  recordOfficeActionDecision(action: { id: number }): void {
    const decision = this.officeActionDecision[action.id];
    if (!this.recordId || this.loading || !decision) return;
    this.loading = true;
    this.error = '';
    this.api.post(`/patent/cases/${this.recordId}/office-actions/${action.id}/decision`, {
      decision,
      comments: this.officeActionComments[action.id]?.trim() || undefined,
      responseInstructions: this.officeActionInstructions[action.id]?.trim() || undefined
    }).subscribe({
      next: () => {
        this.loading = false;
        this.officeActionDecision[action.id] = null;
        this.officeActionComments[action.id] = '';
        this.officeActionInstructions[action.id] = '';
        this.load();
      },
      error: (error: unknown) => {
        console.error('Office-action decision could not be recorded', error);
        this.error = 'Could not record the office-action decision.';
        this.loading = false;
      }
    });
  }

  closePatentCase(): void {
    if (!this.recordId || this.loading) return;
    this.loading = true;
    this.api.post(`/patent/cases/${this.recordId}/close`, { comments: this.closeReason || undefined })
      .subscribe({
        next: () => { this.loading = false; this.load(); },
        error: (error: unknown) => {
          console.error('Patent case could not be closed', error);
          this.error = 'Could not close the patent case.';
          this.loading = false;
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

  get returnedAssessmentComments(): string {
    const assessment = this.asRecord(this.rows[0]);
    return this.assessmentStatus === 'IN_PROGRESS' && assessment['decision'] === 'AdditionalInfoRequired'
      && typeof assessment['decisionComments'] === 'string' ? assessment['decisionComments'] : '';
  }

  loadDecisionHistory(): void {
    if (!this.recordId) return;
    this.decisionHistoryError = '';
    this.api.get<AssessmentDecision[]>(`/assessments/${this.recordId}/decisions`).subscribe({
      next: (history) => {
        if (Array.isArray(history)) this.decisionHistory = history;
        else this.decisionHistoryError = 'Could not load senior decision history.';
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Senior decision history could not be loaded', error);
        this.decisionHistoryError = 'Could not load senior decision history.';
        this.changeDetector.markForCheck();
      }
    });
  }

  private loadPriorArt(): void {
    this.priorArtLoading = true;
    this.priorArtReady = false;
    this.priorArtSaved = false;
    this.priorArtError = '';
    this.api.get<{ assessment: {
      priorArtJson: string | null;
      freedomToOperateAssessment: string | null;
      freedomToOperateComments: string | null;
      searchReportDocumentId: number | null;
      searchReportVisibleToDiscloser: boolean;
      searchReportComments: string | null;
      searchReportUploadedAt: string | null;
    } }>(`/assessments/${this.recordId}/patent`).subscribe({
      next: (response) => {
        try {
          const raw = response.assessment.priorArtJson;
          this.freedomToOperateAssessment = response.assessment.freedomToOperateAssessment ?? '';
          this.freedomToOperateComments = response.assessment.freedomToOperateComments ?? '';
          this.searchReportDocumentId = response.assessment.searchReportDocumentId ?? null;
          this.searchReportVisibleToDiscloser = response.assessment.searchReportVisibleToDiscloser === true;
          this.searchReportComments = response.assessment.searchReportComments ?? '';
          this.searchReportUploadedAt = response.assessment.searchReportUploadedAt ?? '';
          const value: unknown = raw === null ? {} : JSON.parse(raw);
          if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid prior-art record');
          const record = value as Record<string, unknown>;
          if (record['writtenPriorArtReview'] !== undefined && typeof record['writtenPriorArtReview'] !== 'string') {
            throw new Error('Invalid prior-art review');
          }
          this.priorArtReview = typeof record['writtenPriorArtReview'] === 'string' ? record['writtenPriorArtReview'] : '';
          const legacy = Object.fromEntries(Object.entries(record).filter(([key]) => key !== 'writtenPriorArtReview'));
          this.priorArtLegacyFields = Object.keys(legacy).length ? legacy : null;
          this.priorArtReady = true;
        } catch (error: unknown) {
          console.error('Prior-art assessment data is invalid', error);
          this.priorArtError = 'The saved prior-art data could not be displayed. Contact an administrator.';
        }
        this.priorArtLoading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 404) {
          this.priorArtReview = '';
          this.priorArtLegacyFields = null;
          this.freedomToOperateAssessment = '';
          this.freedomToOperateComments = '';
          this.searchReportDocumentId = null;
          this.priorArtReady = true;
        } else {
          console.error('Prior-art assessment could not be loaded', error);
          this.priorArtError = 'Could not load the prior-art assessment. Retry before editing.';
        }
        this.priorArtLoading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  private loadPatentRecommendations(): void {
    this.recommendationLoading = true;
    this.recommendationError = '';
    this.patent.recommendations(this.recordId).subscribe({
      next: (recommendations) => {
        this.patentRecommendations = recommendations;
        this.recommendationLoading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Assessment recommendations could not be loaded', error);
        this.recommendationError = 'Could not load recommendation history.';
        this.recommendationLoading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  saveFreedomToOperate(): void {
    if (!this.recordId || !this.assessmentEditable || !this.freedomToOperateAssessment.trim() || this.loading) return;
    this.loading = true;
    this.freedomToOperateError = '';
    this.patent.saveFreedomToOperate(this.recordId, {
      assessment: this.freedomToOperateAssessment.trim(),
      comments: this.freedomToOperateComments.trim() || undefined
    }).subscribe({
      next: () => { this.loading = false; this.changeDetector.markForCheck(); },
      error: (error: unknown) => {
        console.error('Freedom to Operate assessment could not be saved', error);
        this.freedomToOperateError = 'Could not save the Freedom to Operate assessment.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  uploadSearchReport(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !this.recordId || !this.assessmentEditable || this.loading) return;
    this.loading = true;
    this.searchReportError = '';
    this.searchReportSaved = false;
    this.patent.uploadSearchReport(this.recordId, file, this.searchReportVisibleToDiscloser, this.searchReportComments)
      .subscribe({
        next: (response) => {
          this.searchReportDocumentId = response.document.id;
          this.searchReportUploadedAt = new Date().toISOString();
          this.loading = false;
          this.searchReportSaved = true;
          this.changeDetector.markForCheck();
        },
        error: (error: unknown) => {
          console.error('Patent search report could not be uploaded', error);
          this.searchReportError = 'Could not upload the search report. Use a valid PDF and retry.';
          this.loading = false;
          this.changeDetector.markForCheck();
        }
      });
  }

  saveSearchReportVisibility(): void {
    if (!this.recordId || !this.searchReportDocumentId || !this.assessmentEditable || this.loading) return;
    this.loading = true;
    this.searchReportError = '';
    this.patent.setSearchReportVisibility(this.recordId, this.searchReportVisibleToDiscloser).subscribe({
      next: () => { this.loading = false; this.searchReportSaved = true; this.changeDetector.markForCheck(); },
      error: (error: unknown) => {
        console.error('Search report visibility could not be updated', error);
        this.searchReportError = 'Could not update search report visibility.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  savePatentRecommendation(): void {
    if (!this.recordId || !this.assessmentEditable || !this.patentRecommendation
      || !this.patentRecommendationComments.trim() || this.loading) return;
    const payload: PatentAssessmentRecommendationInput = {
      recommendation: this.patentRecommendation,
      comments: this.patentRecommendationComments.trim()
    };
    if (this.patentRecommendation === 'MORE_INFORMATION_REQUIRED') {
      if (!this.patentInformationRequired.trim()) return;
      payload.informationRequired = this.patentInformationRequired.trim();
    }
    if (this.patentRecommendation === 'PROCEED') {
      if (!this.patentLawFirmName.trim() || !this.patentAttorneyName.trim()
        || !this.patentAttorneyEmail.trim() || !this.patentAttorneyTelephone.trim()) return;
      Object.assign(payload, {
        lawFirmName: this.patentLawFirmName.trim(),
        attorneyName: this.patentAttorneyName.trim(),
        attorneyEmail: this.patentAttorneyEmail.trim(),
        attorneyTelephone: this.patentAttorneyTelephone.trim()
      });
    }
    this.loading = true;
    this.patentRecommendationError = '';
    this.patent.addRecommendation(this.recordId, payload).subscribe({
      next: () => {
        this.patentRecommendationComments = '';
        this.patentInformationRequired = '';
        this.loading = false;
        this.load();
        this.loadPatentRecommendations();
      },
      error: (error: unknown) => {
        console.error('Patent assessment recommendation could not be saved', error);
        this.patentRecommendationError = 'Could not save the recommendation. Check the required fields and retry.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  recommendationLabel(value: PatentAssessmentRecommendation['recommendation']): string {
    switch (value) {
      case 'PROCEED': return 'Proceed';
      case 'MORE_INFORMATION_REQUIRED': return 'More Information Required';
      case 'REJECT': return 'Reject';
    }
  }

  private loadPbr(): void {
    this.pbrLoading = true;
    this.pbrReady = false;
    this.pbrLoadError = '';
    this.api.get<{ assessment: Record<string, unknown> }>(`/assessments/${this.recordId}/pbr`).subscribe({
      next: (response) => {
        const record = response?.assessment;
        const textKeys = ['varietyOverview', 'innovationNovelty', 'commercialPotential', 'strategicAlignment',
          'ownershipConfirmation', 'collaboratorRights', 'fundingAgreements', 'conclusion'] as const;
        const flagKeys = ['isClarity', 'isUniformity', 'isStability', 'isNovelty'] as const;
        if (!record || textKeys.some((key) => record[key] !== null && typeof record[key] !== 'string')
          || flagKeys.some((key) => record[key] !== null && typeof record[key] !== 'boolean')) {
          console.error('PBR assessment data is invalid');
          this.pbrLoadError = 'The saved PBR assessment could not be displayed. Contact an administrator.';
        } else {
          for (const key of textKeys) this.pbr[key] = typeof record[key] === 'string' ? record[key] : '';
          for (const key of flagKeys) this.pbr[key] = typeof record[key] === 'boolean' ? record[key] : null;
          this.pbrReady = true;
        }
        this.pbrLoading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 404) {
          this.pbrReady = true;
        } else {
          console.error('PBR assessment could not be loaded', error);
          this.pbrLoadError = 'Could not load the PBR assessment. Retry before editing.';
        }
        this.pbrLoading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  savePriorArt(): void {
    if (!this.recordId || !this.priorArtReady || !this.assessmentEditable || !this.priorArtReview.trim() || this.loading) return;
    this.loading = true;
    this.priorArtSaved = false;
    this.priorArtError = '';
    this.api.patch(`/assessments/${this.recordId}/patent/prior-art`, { review: this.priorArtReview.trim() }).subscribe({
      next: () => {
        this.loading = false;
        this.priorArtSaved = true;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Prior-art assessment could not be saved', error);
        this.priorArtError = 'Could not save the prior-art review. Check that the assessment is still editable and retry.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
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
    const inline = this.routePath === `assessments/${this.recordId}`;
    if ((!this.isAssessmentSubmit && !inline) || !this.recordId || this.loading
      || (inline && this.assessmentStatus !== 'IN_PROGRESS')) return;
    this.loading = true;
    this.error = '';
    this.api.post(`/assessments/${this.recordId}/submit`, {}).subscribe({
      next: () => {
        this.loading = false;
        if (inline) this.load();
        else void this.router.navigate(['/assessments', this.recordId]);
      },
      error: (error: unknown) => {
        console.error('Assessment submission failed', error);
        const detail: unknown = error instanceof HttpErrorResponse ? error.error : null;
        const message = detail && typeof detail === 'object' && 'error' in detail
          ? (detail as { error?: { message?: unknown } }).error?.message : null;
        this.error = typeof message === 'string' ? message : 'Could not submit the assessment. Please retry.';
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
      next: (result) => {
        this.loading = false;
        if (this.routePath.startsWith('pbr/strategy/') && this.routePath.endsWith('/create')) {
          const strategyId = this.asRecord(this.asRecord(result)['strategy'])['id'];
          if (typeof strategyId !== 'number' || !Number.isInteger(strategyId) || strategyId <= 0) {
            this.error = 'The PBR strategy was created, but the server did not return its identifier.';
            this.changeDetector.markForCheck();
            return;
          }
          void this.router.navigate(['/pbr/strategy', strategyId, 'countries']);
          return;
        }
        if (this.isCountrySelection && this.routePath.startsWith('pbr/strategy/')) {
          this.countrySelectionSaved = true;
        }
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
    const disclosureId = this.selectedAssessmentDisclosureId ?? (this.recordId || null);
    const protectionMechanismIds = [...new Set(this.selectedAssessmentProtectionMechanismIds)];
    if (!disclosureId || !protectionMechanismIds.length || protectionMechanismIds.length !== this.selectedAssessmentProtectionMechanismIds.length || this.loading
      || (this.assessmentProtectionOverride && !this.assessmentProtectionChangeReason.trim())
      || this.assessmentSelectionHasExisting) return;
    this.loading = true;
    this.error = '';
    try {
      const response = await firstValueFrom(this.assessments.createFromDisclosure({
        disclosureId,
        protectionMechanismIds,
        ...(this.assessmentProtectionOverride ? { reason: this.assessmentProtectionChangeReason.trim() } : {})
      }));
      const created = response.assessments ?? (response.assessment ? [response.assessment] : []);
      if (created.length !== protectionMechanismIds.length || created.some((assessment) => !assessment.id)) {
        throw new Error('The backend did not return all assessment identifiers.');
      }
      if (created.length === 1) {
        await this.router.navigate(['/assessments', created[0].id]);
      } else {
        await this.router.navigate(['/disclosures', disclosureId]);
      }
    } catch (error: unknown) {
      console.error('Assessment could not be created', error);
      this.error = 'Could not create the assessments. Confirm the disclosure is submitted, each mechanism is new, and any screening change has a reason.';
    } finally {
      this.loading = false;
    }
  }

  savePbr(): void {
    if (!this.recordId || !this.assessmentEditable || this.loading || !this.pbrValid) return;
    this.loading = true;
    this.error = '';
    this.api.patch(`/assessments/${this.recordId}/pbr`, this.pbr).subscribe({
      next: () => {
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('PBR assessment could not be saved', error);
        this.error = 'Could not save the PBR assessment. Check that the assessment is still editable and retry.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  signOff(): void {
    if (!this.recordId || this.loading || !this.decision || !this.decisionComments.trim()) return;
    this.loading = true;
    this.error = '';
    this.assessments.signOff(this.recordId, {
      decision: this.decision,
      comments: this.decisionComments.trim()
    }).subscribe({
      next: () => {
        this.loading = false;
        this.load();
        this.loadDecisionHistory();
      },
      error: (error: unknown) => {
        console.error('Senior decision could not be recorded', error);
        this.error = 'Could not record the senior decision. Check required comments and retry.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }
}