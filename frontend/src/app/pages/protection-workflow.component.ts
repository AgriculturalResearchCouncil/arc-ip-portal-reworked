import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { AuthService } from '../core/auth/auth.service';
import { AppRole } from '../core/auth/auth.models';

interface WorkflowLink {
  label: string;
  path: string;
  roles?: AppRole[];
}

interface WorkflowInfo {
  title: string;
  status: string;
  introduction: string;
  steps: string[];
  links: WorkflowLink[];
}

const managers: AppRole[] = ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'];
const patentReaders: AppRole[] = [...managers, 'PATENT_ATTORNEY'];

export const protectionWorkflows: Record<string, WorkflowInfo> = {
  patent: {
    title: 'Patent',
    status: 'Workflow partially implemented',
    introduction: 'The supplied workflow begins with disclosure and assessment, followed by patentability review, filing and prosecution.',
    steps: [
      'Submit the disclosure and select a protection mechanism during assessment.',
      'Assess prior art and decide whether to prepare a filing strategy.',
      'Create a provisional case, appoint an attorney and review the specification with researchers.',
      'Record filing details and manage international and national cases.',
      'Review office actions, decide whether to proceed or stop, and record responses or grant.',
      'Instruct the attorney on renewal fees after grant.'
    ],
    links: [
      { label: 'View disclosures', path: '/disclosures' },
      { label: 'View assessments', path: '/assessments', roles: managers },
      { label: 'View patent cases', path: '/patents', roles: patentReaders },
      { label: 'View patent renewals', path: '/patents/renewals', roles: patentReaders }
    ]
  },
  pbr: {
    title: 'Plant Breeder’s Rights (PBR)',
    status: 'Workflow partially implemented',
    introduction: 'The supplied PBR workflow starts with a disclosure and IP-office assessment before senior-manager review and an application.',
    steps: [
      'Submit the disclosure and select PBR during assessment.',
      'Assess the variety, strategic rationale, ownership and protectability.',
      'For a suitable recommendation, select protection countries and close the assessment report.',
      'The senior manager comments and signs off; notify the manager and disclosure creator.',
      'The disclosure creator completes the PBR application when available.'
    ],
    links: [
      { label: 'View disclosures', path: '/disclosures' },
      { label: 'View assessments', path: '/assessments', roles: managers },
      { label: 'View PBR applications', path: '/pbr' }
    ]
  },
  'registered-design': {
    title: 'Registered Design',
    status: 'Detailed workflow not yet provided',
    introduction: 'Registered Design is available as a protection mechanism during assessment. Its dedicated workflow has not yet been defined.',
    steps: [], links: [{ label: 'View disclosures', path: '/disclosures' }, { label: 'View assessments', path: '/assessments', roles: managers }]
  },
  trademark: {
    title: 'Trademark',
    status: 'Detailed workflow not yet provided',
    introduction: 'Trademark is available as a protection mechanism during assessment. Its dedicated workflow has not yet been defined.',
    steps: [], links: [{ label: 'View disclosures', path: '/disclosures' }, { label: 'View assessments', path: '/assessments', roles: managers }]
  },
  copyright: {
    title: 'Copyright',
    status: 'Detailed workflow not yet provided',
    introduction: 'Copyright is available as a protection mechanism during assessment. Its dedicated workflow has not yet been defined.',
    steps: [], links: [{ label: 'View disclosures', path: '/disclosures' }, { label: 'View assessments', path: '/assessments', roles: managers }]
  }
};

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink, IonicModule],
  template: `
    <ion-content>
      <main class="workflow-overview">
        <ion-card>
          <ion-card-header>
            <ion-card-title>{{ workflow.title }}</ion-card-title>
            <ion-card-subtitle>{{ workflow.status }}</ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <p>{{ workflow.introduction }}</p>
            <p>One disclosure can support multiple protection types. The IP office can create a separate assessment for each applicable type from the same submitted disclosure; researchers do not need to submit the disclosure again.</p>
            <p *ngIf="workflow.steps.length">The steps below describe the supplied workflow; not every step is yet available as an operational form.</p>
            <ol *ngIf="workflow.steps.length"><li *ngFor="let step of workflow.steps">{{ step }}</li></ol>
            <div class="workflow-links">
              <ion-button *ngFor="let link of visibleLinks" fill="outline" [routerLink]="link.path">{{ link.label }}</ion-button>
            </div>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `,
  styles: [`
    .workflow-overview { max-width:1000px; margin:0 auto; }
    ion-card-content { line-height:1.55; }
    li { margin:0 0 12px; }
    .workflow-links { display:flex; flex-wrap:wrap; gap:8px; margin-top:20px; }
  `]
})
export class ProtectionWorkflowComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  readonly workflow: WorkflowInfo = protectionWorkflows[String(this.route.snapshot.data['workflow'])];

  get visibleLinks(): WorkflowLink[] {
    const roles = this.auth.user?.roles ?? [];
    return this.workflow.links.filter((link) => !link.roles || link.roles.some((role) => roles.includes(role)));
  }
}
