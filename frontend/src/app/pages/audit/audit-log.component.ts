import { ChangeDetectorRef, Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonButton,
  IonIcon,
  IonText
} from '@ionic/angular/standalone';
import { ApiService } from '../../core/api/api.service';
import { commentWindowLabels } from '../../shared/window-commenter.component';

interface AuditEvent {
  id: number;
  userName: string | null;
  email: string;
  action: string;
  resourceType: string;
  resourceId: number | null;
  resourceName: string | null;
  disclosureId: number | null;
  disclosureName: string | null;
  detailsJson?: string | null;
  createdAt: string;
}

interface AuditPage {
  events: AuditEvent[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

const actionLabels: Record<string, string> = {
  'assessment.create': 'Created assessment',
  'assessment.comment.create': 'Added assessment comment',
  'assessment.update': 'Updated assessment',
  'assessment.submit': 'Submitted assessment',
  'assessment.senior.signoff': 'Recorded assessment sign-off',
  'disclosure.create': 'Created disclosure',
  'disclosure.inventor.create': 'Added inventor',
  'disclosure.inventor.delete': 'Removed inventor',
  'disclosure.inventors.update': 'Updated inventors',
  'disclosure.external_party.create': 'Added external party',
  'disclosure.external_party.delete': 'Removed external party',
  'disclosure.description.attach': 'Attached disclosure description',
  'disclosure.update': 'Updated disclosure',
  'disclosure.sign': 'Signed disclosure',
  'disclosure.submit': 'Submitted disclosure',
  'disclosure.status.update': 'Updated disclosure status',
  'disclosure.assignment.update': 'Assigned disclosure manager',
  'disclosure.assignment.accept': 'Accepted disclosure assignment',
  'disclosure.officer.assignment': 'Assigned disclosure officer',
  'document.upload': 'Uploaded document',
  'document.delete': 'Deleted document',
  'notification.create': 'Created notification',
  'notification.read': 'Marked notification read',
  'patent.assessment.save': 'Saved patent assessment',
  'patent.prior_art.upload': 'Uploaded prior-art document',
  'patent.strategy.create': 'Created patent strategy',
  'patent.case.create': 'Created patent case',
  'patent.case.update': 'Updated patent case',
  'patent.case.assign_attorney': 'Assigned patent attorney',
  'patent.case.review': 'Reviewed patent specification',
  'patent.document.upload': 'Uploaded patent document',
  'patent.renewal.instruct': 'Instructed attorney on renewal',
  'patent.renewal.paid': 'Recorded renewal payment',
  'patent.case.child.create': 'Created related patent case',
  'patent.case.file': 'Recorded patent filing',
  'patent.office_action.create': 'Recorded office action',
  'patent.office_action.respond': 'Responded to office action',
  'patent.office_action.close': 'Closed office action',
  'patent.grant': 'Recorded patent grant',
  'patent.renewal.create': 'Created patent renewal',
  'patent.specification.create': 'Uploaded specification version',
  'patent.specification.review': 'Updated specification status',
  'patent.office_action.decision': 'Recorded office-action decision',
  'patent.case.close': 'Closed patent case',
  'pbr.application.submit': 'Submitted PBR application',
  'pbr.assessment.save': 'Saved PBR assessment',
  'pbr.strategy.create': 'Created PBR strategy',
  'pbr.countries.update': 'Updated PBR countries',
  'pbr.close': 'Closed PBR assessment',
  'pbr.create': 'Created PBR record',
  'pbr.strategy.update': 'Updated PBR strategy',
  'pbr.application.create': 'Created PBR application',
  'user.create': 'Created user',
  'user.roles.replace': 'Updated user roles',
  'user.role.assign': 'Assigned user role',
  'user.role.remove': 'Removed user role',
  'user.admin.update': 'Updated user'
};

const resourceLabels: Record<string, string> = {
  disclosure: 'Disclosure', assessment: 'Assessment', document: 'Document',
  patent_case: 'Patent case', patent_strategy: 'Patent strategy', patent_renewal: 'Patent renewal',
  pbr: 'PBR record', pbr_assessment: 'PBR assessment', pbr_strategy: 'PBR strategy',
  pbr_application: 'PBR application', user: 'User', notification: 'Notification'
};

const fieldLabels: Record<string, string> = {
  
  filingDate: 'Filing date',
  priorityDate: 'Priority date',
  jurisdictionId: 'Jurisdiction',
  title: 'Title', abstract: 'Abstract', description: 'Description',
  applicationNumber: 'Application number', isActive: 'Active status', roles: 'Roles'
};

const numericDetails: Record<string, string> = {
  inventorId: 'Inventor ID', partyId: 'External party ID', documentId: 'Document ID',
  disclosureId: 'Disclosure ID', assessmentId: 'Assessment ID', strategyId: 'Strategy ID',
  patentCaseId: 'Patent case ID', attorneyUserId: 'Attorney user ID', parentId: 'Parent case ID',
  actionId: 'Office action ID', pbrId: 'PBR ID', applicationId: 'Application ID', managerId: 'Manager user ID',
  inventorCount: 'Inventor count', count: 'Strategy count', year: 'Year',
  selectionMask: 'Selection mask', fileSize: 'File size (bytes)'
};

const codedDetails: Record<string, string> = {
  status: 'Status', decision: 'Decision', conclusion: 'Conclusion', caseType: 'Case type', role: 'Role'
};

@Component({
  standalone: true,
  imports: [
    CommonModule,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardSubtitle,
    IonCardContent,
    IonButton,
    IonIcon,
    IonText
  ],
  template: `
    <ion-content>
      <main class="page-content">
        <ion-card>
          <ion-card-header class="page-card-header">
            <div class="page-card-heading resource-heading">
              <span class="resource-eyebrow">Resources</span>
              <ion-card-title>Audit log</ion-card-title>
              <ion-card-subtitle>Recorded actions, people and times</ion-card-subtitle>
            </div>
            <div class="page-card-actions">
              <ion-button fill="outline" (click)="load(page)" [disabled]="loading">
                <ion-icon name="refresh-outline" slot="start"></ion-icon>Refresh
              </ion-button>
            </div>
          </ion-card-header>
          <ion-card-content>
            <p class="audit-intro">Record names reflect their current names; deleted or unavailable records are identified by reference.</p>
            <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
            <p *ngIf="loading" role="status">Loading audit events…</p>
            <div class="table-wrap data-table-container" *ngIf="events.length">
              <table>
                <caption class="visually-hidden">Audit events, newest first</caption>
                <thead><tr><th scope="col">Date and time</th><th scope="col">Record</th><th scope="col">Action</th><th scope="col">Performed by</th></tr></thead>
                <tbody>
                  <tr *ngFor="let event of events">
                    <td><time [attr.datetime]="event.createdAt">{{ event.createdAt | date:'dd/MM/yyyy HH:mm:ss' }}</time></td>
                    <td><strong>{{ event.resourceName || 'Name unavailable' }}</strong><small>{{ recordReference(event) }}</small>
                      <small *ngIf="disclosureReference(event) as disclosure">{{ disclosure }}</small></td>
                    <td><strong>{{ actionLabel(event.action) }}</strong><small *ngFor="let detail of actionDetails(event.detailsJson)">{{ detail }}</small></td>
                    <td><strong>{{ event.userName || event.email }}</strong><small *ngIf="event.userName && event.email">{{ event.email }}</small></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p class="empty" *ngIf="loaded && !loading && !error && !events.length">No audit events found on this page.</p>
            <nav class="pagination" aria-label="Audit log pages" *ngIf="loaded && (events.length || page > 1)">
              <ion-button fill="outline" size="small" (click)="load(page - 1)" [disabled]="loading || page <= 1">Previous</ion-button>
              <span>Page {{ page }}</span>
              <ion-button fill="outline" size="small" (click)="load(page + 1)" [disabled]="loading || !hasMore">Next</ion-button>
            </nav>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `,
  styles: [`
    .audit-intro { margin:0; color:var(--app-text-secondary); font-size:13px; }
    .table-wrap { overflow-x:auto; border:1px solid var(--app-border-light); border-radius:8px; }
    table { width:100%; border-collapse:collapse; text-align:left; font-size:13px; }
    th { background:var(--app-background-secondary); color:var(--app-text-secondary); font-size:12px; font-weight:650; white-space:nowrap; }
    th,td { padding:14px 16px; border-bottom:1px solid var(--app-border-light); vertical-align:middle; }
    tbody tr:hover { background:var(--app-background-secondary); }
    tbody tr:last-child td { border-bottom:0; }
    td { color:var(--app-text); overflow-wrap:anywhere; }
    td:first-child { white-space:nowrap; }
    td strong { font-weight:600; }
    td small { display:block; margin-top:4px; color:var(--app-text-muted); font-size:12px; }
    .pagination { display:flex; justify-content:flex-end; align-items:center; flex-wrap:wrap; gap:12px; margin-top:16px; color:var(--app-text-secondary); font-size:13px; }
    .empty { color:var(--app-text-secondary); }
    .visually-hidden { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }
  `]
})
export class AuditLogComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  events: AuditEvent[] = [];
  page = 1;
  hasMore = false;
  loading = false;
  loaded = false;
  error = '';
  

  ngOnInit(): void { this.load(1); }

  load(page: number): void {
    if (this.loading || page < 1 || page > 1000) return;
    this.loading = true;
    this.error = '';
    this.api.get<AuditPage>(`/audit?page=${page}&pageSize=50`).subscribe({
      next: (result) => {
        this.events = result.events;
        this.page = result.page;
        this.hasMore = result.hasMore;
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Audit log could not be loaded', error);
        this.error = 'Could not load the audit log. Please retry.';
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
      }
    });
  }

  actionLabel(action: string): string {
    return actionLabels[action] ?? action.replace(/[._]+/g, ' ');
  }

  actionDetails(detailsJson: string | null | undefined): string[] {
    if (!detailsJson) return ['No additional details recorded'];
    let details: unknown;
    try {
      details = JSON.parse(detailsJson);
    } catch {
      return ['Recorded details are invalid and cannot be displayed'];
    }
    if (details === null || typeof details !== 'object' || Array.isArray(details)) {
      return ['Recorded details are invalid and cannot be displayed'];
    }
    const entries = Object.entries(details);
    if (!entries.length) return ['No additional details recorded'];
    const result: string[] = [];
    let omitted = false;
    for (const [key, value] of entries) {
      if (Object.hasOwn(numericDetails, key) && typeof value === 'number' && Number.isFinite(value)) {
        result.push(`${numericDetails[key]}: ${value}`);
      } else if (Object.hasOwn(codedDetails, key) && typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value)) {
        result.push(`${codedDetails[key]}: ${value.replace(/_/g, ' ')}`);
      } else if (key === 'windowKey' && typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value)) {
        result.push(`Section: ${commentWindowLabels[value] ?? value}`);
      } else if (key === 'fieldsSubmitted' && Array.isArray(value) && value.every((field) => typeof field === 'string' && Object.hasOwn(fieldLabels, field))) {
        result.push(`Fields submitted: ${value.map((field: string) => fieldLabels[field]).join(', ') || 'None'}`);
      } else if (key === 'roles' && Array.isArray(value) && value.every((role) => typeof role === 'string' && /^[A-Za-z0-9_-]+$/.test(role))) {
        result.push(`Roles: ${value.map((role: string) => role.replace(/_/g, ' ')).join(', ') || 'None'}`);
      } else if (key === 'countryIds' && Array.isArray(value) && value.every((id) => typeof id === 'number' && Number.isInteger(id))) {
        result.push(`Country IDs: ${value.join(', ') || 'None'}`);
      } else if (key === 'isActive' && typeof value === 'boolean') {
        result.push(`Active: ${value ? 'Yes' : 'No'}`);
      } else if ((key === 'fileName' || key === 'mimeType') && typeof value === 'string') {
        result.push(`${key === 'fileName' ? 'File name' : 'File type'}: ${value}`);
      } else {
        omitted = true;
      }
    }
    if (omitted) result.push('Some recorded details are not displayed');
    return result;
  }

  recordReference(event: AuditEvent): string {
    const type = resourceLabels[event.resourceType] ?? event.resourceType.replace(/_/g, ' ');
    return event.resourceId === null ? type : `${type} #${event.resourceId}`;
  }

  disclosureReference(event: AuditEvent): string | null {
    if (event.resourceType === 'disclosure' || event.disclosureId == null) return null;
    return `Disclosure #${event.disclosureId}: ${event.disclosureName || 'Name unavailable'}`;
  }
}