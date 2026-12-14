import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { roleGuard } from './core/auth/role.guard';
import { LoginComponent } from './pages/auth/login.component';
import { SessionExpiredComponent } from './pages/auth/session-expired.component';
import { WorkflowPageComponent } from './pages/workflow-page.component';
import { DocumentViewerComponent } from './pages/documents/document-viewer.component';
import { NotificationListComponent } from './pages/notifications/notification-list.component';
import { SearchResultsComponent } from './pages/search/search-results.component';
import { AppShellComponent } from './app-shell.component';
import { ProtectionWorkflowComponent } from './pages/protection-workflow.component';
import { UserRolesComponent } from './pages/admin/user-roles.component';
import { protectionTypes } from './pages/protection-types';
import { AuditLogComponent } from './pages/audit/audit-log.component';
import { AssetRecordDetailComponent } from './pages/asset-record-detail.component';
import { AssignmentListComponent } from './pages/disclosures/assignment-list.component';
import { LegacyAssetsComponent } from './pages/legacy-assets.component';

const userRoles = ['USER', 'MANAGER_IP', 'SENIOR_MANAGER', 'PATENT_ATTORNEY', 'ADMIN'];
const disclosureReaderRoles = [...userRoles, 'IP_OFFICER', 'SUPER_ADMIN'];
const managerRoles = ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'];
const recordReaderRoles = ['IP_OFFICER', ...managerRoles, 'SUPER_ADMIN'];
const patentReaderRoles = [...recordReaderRoles, 'PATENT_ATTORNEY'];

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  { path: 'session-expired', component: SessionExpiredComponent },
  {
    path: '',
    component: AppShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', component: WorkflowPageComponent, data: { title: 'Dashboard', endpoint: '/dashboard', dashboard: true } },
      { path: 'forbidden', component: WorkflowPageComponent, data: { title: 'Access denied', description: 'Your account does not have permission to view this page.' } },
      { path: 'search', component: SearchResultsComponent },
      { path: 'asset-register', component: LegacyAssetsComponent, canActivate: [roleGuard], data: { title: 'IP Asset Register', roles: recordReaderRoles } },
      { path: 'legacy-assets', redirectTo: 'asset-register', pathMatch: 'full' },
      { path: 'assignments', component: AssignmentListComponent, canActivate: [roleGuard], data: { title: 'Disclosure assignments', roles: managerRoles } },
      ...Object.keys(protectionTypes).map((workflow) => ({
        path: `workflows/${workflow}/disclosures/new`, component: WorkflowPageComponent,
        canActivate: [roleGuard], data: { title: 'Create disclosure', endpoint: '/disclosures', method: 'POST', roles: userRoles, workflow }
      })),
      ...Object.keys(protectionTypes).map((workflow) => ({
        path: `workflows/${workflow}`, component: ProtectionWorkflowComponent, data: { workflow }
      })),
      { path: 'disclosures', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Disclosures', endpoint: '/disclosures', roles: disclosureReaderRoles } },
      { path: 'disclosures/new', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Create disclosure', endpoint: '/disclosures', method: 'POST', roles: userRoles } },
      { path: 'disclosures/:id/edit', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Edit disclosure', endpoint: '/disclosures/:id', appendId: false, method: 'PUT', roles: userRoles } },
      { path: 'disclosures/:id/submit', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Submit disclosure', endpoint: '/disclosures/:id/submit', appendId: false, method: 'POST', roles: userRoles } },
      { path: 'disclosures/:id/attach-description', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Attach detailed description', endpoint: '/disclosures/:id/attach-description', appendId: false, method: 'POST', uploadPath: '/disclosures/:id/attach-description', roles: userRoles } },
      { path: 'disclosures/:id/assessments/new', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Create assessment', endpoint: '/disclosures/:id/assessments', appendId: false, method: 'POST', roles: managerRoles } },
      { path: 'disclosures/:id', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Disclosure details', endpoint: '/disclosures', roles: disclosureReaderRoles } },
      { path: 'assessments', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Assessments', endpoint: '/assessments', roles: recordReaderRoles } },
      { path: 'assessments/new', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Create assessment', endpoint: '/assessments', method: 'POST', roles: managerRoles } },
      { path: 'assessments/:id/submit', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Submit assessment for sign-off', endpoint: '/assessments/:id/submit', appendId: false, method: 'POST', roles: managerRoles } },
      { path: 'assessments/:id', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Assessment details', endpoint: '/assessments', roles: recordReaderRoles } },
      { path: 'pbr', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Plant Breeder’s Rights', endpoint: '/pbr/applications', roles: ['USER', ...patentReaderRoles] } },
      { path: 'pbr/applications/:id', component: AssetRecordDetailComponent, canActivate: [roleGuard], data: { kind: 'application', roles: [...userRoles, 'IP_OFFICER', 'SUPER_ADMIN'] } },
      { path: 'pbr/application-form/:id', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'PBR application form', endpoint: '/pbr/applications/:id/submit-form', appendId: false, method: 'POST', roles: ['USER'] } },
      { path: 'pbr/strategy/:id/create', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Create PBR protection strategy', endpoint: '/assessments/:id/pbr/strategy', appendId: false, method: 'POST', roles: managerRoles } },
      { path: 'pbr/strategy/:id/countries', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Select protection countries', endpoint: '/pbr/strategy/:id/countries', appendId: false, method: 'PUT', roles: managerRoles } },
      { path: 'pbr/strategy/:id/close', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Close PBR strategy', endpoint: '/pbr/strategy/:id/close', appendId: false, method: 'POST', roles: managerRoles } },
      { path: 'pbr/assessment/:id', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'PBR assessment', endpoint: '/assessments', roles: recordReaderRoles } },
      { path: 'patents', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Patent cases', endpoint: '/patent/cases', roles: patentReaderRoles } },
      { path: 'patents/assessment/:id', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Prior-art assessment', endpoint: '/assessments/:id/patent', appendId: false, method: 'PUT', uploadPath: '/assessments/:id/patent/priorart-doc', roles: managerRoles } },
      // NEW: the strategy page now uses a dedicated structured form and is the
      // only place the recommendation + jurisdictionIds are collected.
      { path: 'patents/strategy/:id', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Patent filing strategy', endpoint: '/assessments/:id/patent/strategy', appendId: false, method: 'POST', roles: managerRoles } },
      { path: 'patents/strategy/:id/cases', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Create provisional patent case', endpoint: '/patent/strategy/:id/cases', appendId: false, method: 'POST', roles: managerRoles } },
      { path: 'patents/cases/:id/children', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Create PCT or national-phase case', endpoint: '/patent/cases/:id/children', appendId: false, method: 'POST', roles: managerRoles } },
      { path: 'patents/cases/:id/attorney', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Assign patent attorney', endpoint: '/patent/cases/:id/attorney', appendId: false, method: 'POST', roles: managerRoles } },
      { path: 'patents/cases/:id/documents', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Patent documents', endpoint: '/patent/cases/:id/documents', appendId: false, method: 'POST', uploadPath: '/patent/cases/:id/documents', roles: [...managerRoles, 'PATENT_ATTORNEY'] } },
      { path: 'patents/cases/:id/review', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Review patent specification', endpoint: '/patent/cases/:id/review', appendId: false, method: 'POST', roles: managerRoles } },
      { path: 'patents/cases/:id/office-actions', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Patent office actions', endpoint: '/patent/cases/:id/office-actions', appendId: false, method: 'POST', uploadPath: '/patent/cases/:id/office-actions', roles: [...managerRoles, 'PATENT_ATTORNEY'] } },
      { path: 'patents/cases/:id/office-actions/:oaId/respond', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Respond to office action', endpoint: '/patent/cases/:id/office-actions/:oaId/respond', appendId: false, method: 'POST', roles: ['PATENT_ATTORNEY', ...managerRoles] } },
      { path: 'patents/cases/:id/office-actions/:oaId/close', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Close office action', endpoint: '/patent/cases/:id/office-actions/:oaId/close', appendId: false, method: 'POST', roles: managerRoles } },
      // NEW: office-action decision. The card on the case page calls this
      // route, and this route exists so the WorkflowPageComponent template
      // can also be reached directly if needed.
      { path: 'patents/cases/:id/office-actions/:actionId/decision', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Record office-action decision', endpoint: '/patent/cases/:id/office-actions/:actionId/decision', appendId: false, method: 'POST', roles: [...managerRoles, 'PATENT_ATTORNEY', 'ADMIN'] } },
      { path: 'patents/cases/:id/grant', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Record patent grant', endpoint: '/patent/cases/:id/grant', appendId: false, method: 'POST', roles: managerRoles } },
      { path: 'patents/renewals', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Patent renewals', endpoint: '/patent/renewals', roles: patentReaderRoles } },
      { path: 'patents/renewals/:id/instruct-attorney', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Instruct patent attorney', endpoint: '/patent/renewals/:id/instruct-attorney', appendId: false, method: 'POST', roles: [...managerRoles, 'PATENT_ATTORNEY'] } },
      { path: 'patents/renewals/:id/mark-paid', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Mark renewal paid', endpoint: '/patent/renewals/:id/mark-paid', appendId: false, method: 'POST', roles: managerRoles } },
      { path: 'patents/renewals/:id', component: AssetRecordDetailComponent, canActivate: [roleGuard], data: { kind: 'renewal', roles: patentReaderRoles } },
      // NEW: file, specification versions, close, and the case detail page.
      { path: 'patents/cases/:id/file', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'File patent case', endpoint: '/patent/cases/:id/file', appendId: false, method: 'POST', roles: [...managerRoles, 'PATENT_ATTORNEY', 'ADMIN'] } },
      { path: 'patents/cases/:id/specification-versions', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Upload specification version', endpoint: '/patent/cases/:id/specification-versions', appendId: false, method: 'POST', uploadPath: '/patent/cases/:id/specification-versions', roles: [...managerRoles, 'PATENT_ATTORNEY', 'ADMIN'] } },
      { path: 'patents/cases/:id/specification-versions/:versionId', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Update specification status', endpoint: '/patent/cases/:id/specification-versions/:versionId', appendId: false, method: 'PATCH', roles: [...managerRoles, 'PATENT_ATTORNEY', 'ADMIN'] } },
      { path: 'patents/cases/:id/close', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Close patent case', endpoint: '/patent/cases/:id/close', appendId: false, method: 'POST', roles: [...managerRoles, 'PATENT_ATTORNEY', 'ADMIN'] } },
      { path: 'patents/cases/:id', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Patent case', endpoint: '/patent/cases', roles: patentReaderRoles } },
      { path: 'documents', component: WorkflowPageComponent, data: { title: 'Documents', endpoint: '/documents' } },
      { path: 'documents/:id/view', component: DocumentViewerComponent },
      { path: 'documents/:id', component: WorkflowPageComponent, data: { title: 'Document details', endpoint: '/documents' } },
      { path: 'notifications', component: NotificationListComponent },
      { path: 'audit', component: AuditLogComponent, canActivate: [roleGuard], data: { roles: ['ADMIN', 'SENIOR_MANAGER'] } },
      { path: 'admin/users', component: UserRolesComponent, canActivate: [roleGuard], data: { roles: ['ADMIN'] } },
      { path: 'admin/users/assign', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Assign user roles', endpoint: '/users', method: 'POST', roles: ['ADMIN'] } },
      { path: 'admin/users/:id', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Update user', endpoint: '/users', method: 'PATCH', roles: ['ADMIN'] } },
      { path: 'admin/external-attorney', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Create external attorney account', endpoint: '/users/external-attorney', appendId: false, method: 'POST', roles: ['ADMIN'] } },
      { path: 'admin/roles', component: UserRolesComponent, canActivate: [roleGuard], data: { roles: ['ADMIN'] } },
      { path: 'admin/master-data', component: WorkflowPageComponent, canActivate: [roleGuard], data: { title: 'Master data', endpoint: '/countries', roles: ['ADMIN'] } },
      { path: '**', redirectTo: '' }
    ]
  }
];