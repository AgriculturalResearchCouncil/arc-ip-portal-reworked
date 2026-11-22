import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonButton
} from '@ionic/angular/standalone';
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
    introduction: 'The PBR workflow starts with the shared ARC IP Disclosure Form and an IP-office assessment before senior-manager review.',
    steps: [
      'Submit the disclosure and select PBR during assessment.',
      'Assess the variety, strategic rationale, ownership and protectability.',
      'For a suitable recommendation, select protection countries and close the assessment report.',
      'The senior manager comments and signs off; notify the manager and disclosure creator.',
      'Use the shared disclosure as the originating record for the PBR matter; filing-specific requirements remain to be confirmed.'
    ],
    links: [
      { label: 'View disclosures', path: '/disclosures' },
      { label: 'View assessments', path: '/assessments', roles: managers },
      { label: 'View PBR records', path: '/pbr' }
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
  imports: [
    CommonModule,
    RouterLink,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardSubtitle,
    IonCardContent,
    IonButton
  ],
  template: `
    <ion-content>
      <main class="page-content">
        <ion-card>
          <ion-card-header class="workflow-header">
            <div class="workflow-heading">
              <span class="workflow-eyebrow">Protection workflow</span>
              <ion-card-title>{{ workflow.title }}</ion-card-title>
              <ion-card-subtitle class="workflow-status">{{ workflow.status }}</ion-card-subtitle>
            </div>
            <ion-button class="start-button" [routerLink]="['/workflows', workflowKey, 'disclosures', 'new']">
              Start a shared disclosure
            </ion-button>
          </ion-card-header>
          <ion-card-content>
            <div class="workflow-intro">
              <p class="introduction">{{ workflow.introduction }}</p>
              <p>One disclosure can support multiple protection types. The IP office can create a separate assessment for each applicable type from the same submitted disclosure; researchers do not need to submit the disclosure again.</p>
            </div>
            <section class="workflow-section" *ngIf="workflow.steps.length" aria-labelledby="workflow-steps-heading">
              <div class="section-heading">
                <h2 id="workflow-steps-heading">Workflow overview</h2>
                <p>The steps below describe the supplied workflow; not every step is yet available as an operational form.</p>
              </div>
              <ol class="workflow-steps">
                <li *ngFor="let step of workflow.steps; let i = index">
                  <span class="step-number" aria-hidden="true">{{ i + 1 }}</span>
                  <span>{{ step }}</span>
                </li>
              </ol>
            </section>
            <section class="workflow-section" aria-labelledby="workflow-records-heading">
              <div class="section-heading">
                <h2 id="workflow-records-heading">Related records</h2>
                <p>Browse records available to your role.</p>
              </div>
              <div class="workflow-links">
                <ion-button *ngFor="let link of visibleLinks" fill="outline" [routerLink]="link.path">{{ link.label }}</ion-button>
              </div>
            </section>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `,
  styles: [`
    .workflow-header { display:flex; flex-direction:row; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px; }
    .workflow-heading { min-width:0; }
    .workflow-eyebrow { display:block; margin-bottom:7px; color:var(--ion-color-primary); font-size:11px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; }
    .workflow-header ion-card-title { font-size:20px; }
    .workflow-status { display:inline-block; margin-top:8px; color:var(--app-text-secondary); font-size:12px; }
    .start-button { margin:0; }
    ion-card-content { line-height:1.55; }
    .workflow-intro { max-width:860px; color:var(--app-text-secondary); font-size:13px; }
    .workflow-intro p { margin:0 0 10px; }
    .workflow-intro .introduction { color:var(--app-text); font-size:14px; }
    .workflow-section { margin-top:24px; padding-top:22px; border-top:1px solid var(--app-border-light); }
    .section-heading h2 { margin:0; color:var(--app-text); font-size:15px; font-weight:650; }
    .section-heading p { margin:5px 0 0; color:var(--app-text-muted); font-size:12px; }
    .workflow-steps { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; margin:16px 0 0; padding:0; list-style:none; }
    .workflow-steps li { display:flex; align-items:flex-start; gap:12px; padding:14px; background:var(--app-background-secondary); border:1px solid var(--app-border-light); color:var(--app-text-secondary); font-size:13px; }
    .step-number { display:grid; place-items:center; flex:none; width:26px; height:26px; border-radius:50%; background:rgba(44,122,77,.1); color:var(--ion-color-primary); font-size:12px; font-weight:700; }
    .workflow-links { display:flex; flex-wrap:wrap; gap:8px; margin-top:16px; }
    .workflow-links ion-button { margin:0; }
    @media (max-width:640px) { .workflow-header { align-items:flex-start; } .start-button { width:100%; } .workflow-steps { grid-template-columns:1fr; } }
  `]
})
export class ProtectionWorkflowComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  readonly workflowKey = String(this.route.snapshot.data['workflow']);
  readonly workflow: WorkflowInfo = protectionWorkflows[this.workflowKey];

  get visibleLinks(): WorkflowLink[] {
    const roles = this.auth.user?.roles ?? [];
    return this.workflow.links.filter((link) => !link.roles || link.roles.some((role) => roles.includes(role)));
  }
}