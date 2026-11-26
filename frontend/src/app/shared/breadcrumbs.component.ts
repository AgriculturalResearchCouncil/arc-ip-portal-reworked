import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Data, NavigationEnd, Params, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../core/auth/auth.service';
import { AppRole } from '../core/auth/auth.models';

interface Breadcrumb {
  label: string;
  url?: string;
}

const workflows: Record<string, string> = {
  patent: 'Patent',
  pbr: 'Plant Breeder’s Rights',
  'registered-design': 'Registered Design',
  trademark: 'Trademark',
  copyright: 'Copyright'
};

const pageLabels: Record<string, string> = {
  search: 'Search results',
  notifications: 'Notifications',
  audit: 'Audit log',
  'admin/users': 'Administration',
  'admin/roles': 'User roles',
  'documents/:id/view': 'Preview document',
  'pbr': 'PBR applications',
  'pbr/applications/:id': 'PBR application',
  'patents/renewals/:id': 'Patent renewal'
};

export function buildBreadcrumbs(path: string, params: Params, data: Data, roles: AppRole[]): Breadcrumb[] {
  const crumbs: Breadcrumb[] = [{ label: 'Home', url: '/' }];

  // Root / dashboard: mirror the two-crumb pattern used by every other page.
  if (!path) {
    const rootLabel = typeof data['title'] === 'string' && data['title'].trim()
      ? data['title'].trim()
      : 'Dashboard';
    crumbs.push({ label: rootLabel });
    return crumbs;
  }

  const hasManagerAccess = roles.some((role) => ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'].includes(role));
  const hasPatentAccess = hasManagerAccess || roles.includes('PATENT_ATTORNEY');
  const id = typeof params['id'] === 'string' ? encodeURIComponent(params['id']) : '';
  const add = (label: string, url: string): void => { crumbs.push({ label, url }); };

  if (path.startsWith('workflows/')) {
    const workflow = path.split('/')[1];
    if (path.endsWith('/disclosures/new') && workflows[workflow]) {
      add(workflows[workflow], `/workflows/${workflow}`);
    }
  } else if (path.startsWith('disclosures/')) {
    add('IP disclosures', '/disclosures');
    if (id && path !== 'disclosures/:id') add(`Disclosure #${params['id']}`, `/disclosures/${id}`);
  } else if (path.startsWith('assessments/')) {
    if (hasManagerAccess) add('Assessments', '/assessments');
    if (id && path !== 'assessments/:id' && hasManagerAccess) add(`Assessment #${params['id']}`, `/assessments/${id}`);
  } else if (path === 'pbr' || path.startsWith('pbr/')) {
    add(workflows['pbr'], '/workflows/pbr');
    if (path.startsWith('pbr/applications/')) add('PBR applications', '/pbr');
  } else if (path === 'patents' || path.startsWith('patents/')) {
    add(workflows['patent'], '/workflows/patent');
    if (path.startsWith('patents/cases/') && hasPatentAccess) {
      add('Patent cases', '/patents');
      if (id && path !== 'patents/cases/:id') add(`Patent case #${params['id']}`, `/patents/cases/${id}`);
    } else if (path.startsWith('patents/renewals/') && hasPatentAccess) {
      add('Patent renewals', '/patents/renewals');
      if (id && path !== 'patents/renewals/:id') add(`Renewal #${params['id']}`, `/patents/renewals/${id}`);
    }
  } else if (path.startsWith('documents/')) {
    add('Documents', '/documents');
    if (id && path === 'documents/:id/view') add(`Document #${params['id']}`, `/documents/${id}`);
  } else if (path.startsWith('admin/') && path !== 'admin/users') {
    add('Administration', '/admin/users');
  }

  const workflow = path.startsWith('workflows/') ? path.split('/')[1] : '';
  const label = pageLabels[path] ?? (path === `workflows/${workflow}` ? workflows[workflow] : undefined)
    ?? (typeof data['title'] === 'string' ? data['title'] : path);
  crumbs.push({ label });
  return crumbs;
}

@Component({
  selector: 'app-breadcrumbs',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <nav aria-label="Breadcrumb" class="breadcrumbs">
      <ol>
        <li *ngFor="let crumb of crumbs; let last = last">
          <a *ngIf="crumb.url && !last; else current" [routerLink]="crumb.url">{{ crumb.label }}</a>
          <ng-template #current><span [attr.aria-current]="last ? 'page' : null">{{ crumb.label }}</span></ng-template>
        </li>
      </ol>
    </nav>
  `,
  styles: [`
    :host { display:block; flex:none; }
    .breadcrumbs { max-width:1400px; margin:0 auto; padding:16px 24px 0; color:var(--app-text-muted); font-size:13px; }
    ol { display:flex; flex-wrap:wrap; align-items:center; gap:6px; list-style:none; margin:0; padding:0; }
    li { display:flex; align-items:center; min-width:0; overflow-wrap:anywhere; }
    li + li::before { content:'/'; padding-right:6px; color:var(--app-text-muted); }
    a { color:var(--ion-color-primary); text-decoration:none; }
    a:hover { text-decoration:underline; }
    a:focus-visible { outline:2px solid var(--ion-color-primary); outline-offset:3px; }
    [aria-current] { color:var(--app-text); font-weight:600; }
    @media (max-width:768px) { .breadcrumbs { padding:12px 16px 0; } }
  `]
})
export class BreadcrumbsComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  crumbs: Breadcrumb[] = [];

  ngOnInit(): void {
    this.update();
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => this.update());
  }

  private update(): void {
    let route = this.router.routerState.snapshot.root;
    while (route.firstChild) route = route.firstChild;
    this.crumbs = buildBreadcrumbs(route.routeConfig?.path ?? '', route.params, route.data, this.auth.user?.roles ?? []);
    this.changeDetector.markForCheck();
  }
}
