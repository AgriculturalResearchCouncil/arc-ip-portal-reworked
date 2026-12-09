import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../core/auth/auth.service';
import { BreadcrumbsComponent, buildBreadcrumbs } from './breadcrumbs.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {}, MenuController: class MenuController {} }));

describe('breadcrumbs', () => {
  const manager = ['MANAGER_IP'] as const;

  it('links disclosure actions to the list and the correct record', () => {
    expect(buildBreadcrumbs('disclosures/:id/edit', { id: '42' }, { title: 'Edit disclosure' }, [...manager])).toEqual([
      { label: 'Home', url: '/' },
      { label: 'IP disclosures', url: '/disclosures' },
      { label: 'Disclosure #42', url: '/disclosures/42' },
      { label: 'Edit disclosure' }
    ]);
    expect(buildBreadcrumbs('disclosures/new', {}, { title: 'Create disclosure' }, ['USER'])).toEqual([
      { label: 'Home', url: '/' }, { label: 'IP disclosures', url: '/disclosures' }, { label: 'Create disclosure' }
    ]);
  });

  it('preserves workflow and related record context without fabricating routes', () => {
    expect(buildBreadcrumbs('workflows/pbr/disclosures/new', {}, { title: 'Create disclosure' }, ['USER'])).toEqual([
      { label: 'Home', url: '/' },
      { label: 'Plant Breeder’s Rights', url: '/workflows/pbr' },
      { label: 'Create disclosure' }
    ]);
    expect(buildBreadcrumbs('patents/cases/:id/office-actions/:oaId/respond', { id: '3', oaId: '4' },
      { title: 'Respond to office action' }, [...manager])).toEqual([
      { label: 'Home', url: '/' }, { label: 'Patent', url: '/workflows/patent' },
      { label: 'Patent cases', url: '/patents' }, { label: 'Patent case #3', url: '/patents/cases/3' },
      { label: 'Respond to office action' }
    ]);
    expect(buildBreadcrumbs('patents/renewals/:id/mark-paid', { id: '5' }, { title: 'Mark renewal paid' }, [...manager]))
      .toContainEqual({ label: 'Renewal #5', url: '/patents/renewals/5' });
  });

  it('does not link to a patent list unavailable to the current role', () => {
    expect(buildBreadcrumbs('patents/cases/:id/documents', { id: '3' }, { title: 'Patent documents' }, ['USER']))
      .toEqual([{ label: 'Home', url: '/' }, { label: 'Patent', url: '/workflows/patent' }, { label: 'Patent documents' }]);
  });

  it('handles dashboard, resources, previews and application detail', () => {
    expect(buildBreadcrumbs('', {}, {}, ['USER'])).toEqual([
      { label: 'Home', url: '/' }, { label: 'Dashboard' }
    ]);
    expect(buildBreadcrumbs('documents/:id/view', { id: '8' }, {}, ['USER'])).toEqual([
      { label: 'Home', url: '/' }, { label: 'Documents', url: '/documents' },
      { label: 'Document #8', url: '/documents/8' }, { label: 'Preview document' }
    ]);
    expect(buildBreadcrumbs('pbr/applications/:id', { id: '8' }, {}, ['USER']).at(-1))
      .toEqual({ label: 'PBR application' });
    expect(buildBreadcrumbs('audit', {}, {}, ['ADMIN']).at(-1)).toEqual({ label: 'Audit log' });
  });

  it('updates after navigation and unsubscribes on destruction', () => {
    const events = new Subject<unknown>();
    const markForCheck = vi.fn();
    const route = { routeConfig: { path: 'disclosures' }, params: {}, data: { title: 'Disclosures' }, firstChild: null };
    const router = { events, routerState: { snapshot: { root: { firstChild: route } } } };
    const injector = Injector.create({ providers: [
      { provide: Router, useValue: router },
      { provide: AuthService, useValue: { user: { roles: ['USER'] } } },
      { provide: ChangeDetectorRef, useValue: { markForCheck } }
    ] });
    const component = runInInjectionContext(injector, () => new BreadcrumbsComponent());
    component.ngOnInit();
    expect(component.crumbs.at(-1)?.label).toBe('Disclosures');
    expect(markForCheck).toHaveBeenCalledTimes(1);
    route.routeConfig.path = 'notifications';
    route.data.title = '';
    events.next(new NavigationEnd(1, '/notifications', '/notifications'));
    expect(component.crumbs.at(-1)?.label).toBe('Notifications');
    expect(markForCheck).toHaveBeenCalledTimes(2);
    injector.destroy();
    expect(events.observed).toBe(false);
  });
});
