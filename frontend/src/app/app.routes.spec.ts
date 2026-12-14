import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { AppShellComponent } from './app-shell.component';
import { routes } from './app.routes';
import { authGuard } from './core/auth/auth.guard';
import { LoginComponent } from './pages/auth/login.component';
import { SessionExpiredComponent } from './pages/auth/session-expired.component';
import { WorkflowPageComponent } from './pages/workflow-page.component';
import { UserRolesComponent } from './pages/admin/user-roles.component';
import { AuditLogComponent } from './pages/audit/audit-log.component';
import { LegacyAssetsComponent } from './pages/legacy-assets.component';
import { roleGuard } from './core/auth/role.guard';
import { Injector, runInInjectionContext } from '@angular/core';
import { Router } from '@angular/router';
import { MenuController } from '@ionic/angular';
import { AuthService } from './core/auth/auth.service';

vi.mock('@ionic/angular', () => ({
  IonicModule: class IonicModule {},
  MenuController: class MenuController {}
}));

describe('application layout routes', () => {
  const shell = routes.find((route) => route.component === AppShellComponent);

  it('renders the dashboard and protected pages inside the authenticated shell', () => {
    expect(shell?.path).toBe('');
    expect(shell?.canActivate).toContain(authGuard);
    expect(shell?.children?.find((route) => route.path === '')?.component).toBe(WorkflowPageComponent);
    expect(shell?.children?.find((route) => route.path === 'disclosures')?.component).toBe(WorkflowPageComponent);
    expect(shell?.children?.find((route) => route.path === 'forbidden')?.component).toBe(WorkflowPageComponent);
  });

  it('keeps sign-in and session-expired pages outside the shell', () => {
    expect(routes.find((route) => route.path === 'login')?.component).toBe(LoginComponent);
    expect(routes.find((route) => route.path === 'session-expired')?.component).toBe(SessionExpiredComponent);
  });

  it('selects only the nested sidebar destination while retaining section highlighting on record pages', () => {
    const router = { url: '/disclosures/new' };
    const injector = Injector.create({ providers: [
      { provide: AuthService, useValue: { user: { roles: ['MANAGER_IP'] } } },
      { provide: Router, useValue: router },
      { provide: MenuController, useValue: {} }
    ] });
    const component = runInInjectionContext(injector, () => new AppShellComponent());

    for (const [parentPath, nestedPath] of [
      ['/disclosures', '/disclosures/new'],
      ['/assessments', '/assessments/new'],
      ['/patents', '/patents/renewals']
    ]) {
      router.url = nestedPath;
      expect(component.routerLinkActiveOptions(component.menuItems.find((item) => item.path === parentPath)!))
        .toEqual({ exact: true });
      expect(component.routerLinkActiveOptions(component.menuItems.find((item) => item.path === nestedPath)!))
        .toEqual({ exact: false });
    }

    router.url = '/disclosures/17';
    expect(component.routerLinkActiveOptions(component.menuItems.find((item) => item.path === '/disclosures')!))
      .toEqual({ exact: false });
  });

  it('exposes all protection types and lets administrators start assessments', () => {
    for (const type of ['patent', 'pbr', 'registered-design', 'trademark', 'copyright']) {
      expect(shell?.children?.find((route) => route.path === `workflows/${type}`)?.data?.['workflow']).toBe(type);
    }
    expect(shell?.children?.find((route) => route.path === 'disclosures/:id/assessments/new')?.data?.['roles']).toContain('ADMIN');
  });

  it('keeps supported protection workflows routed without exposing separate sidebar entries', () => {
    const injector = Injector.create({ providers: [
      { provide: AuthService, useValue: { user: { roles: ['USER'] } } },
      { provide: Router, useValue: {} },
      { provide: MenuController, useValue: {} }
    ] });
    const component = runInInjectionContext(injector, () => new AppShellComponent());
    for (const type of ['registered-design', 'trademark', 'copyright']) {
      expect(component.visibleMenu.find((item) => item.path === `/workflows/${type}`)).toBeUndefined();
    }
    for (const type of ['patent', 'pbr']) {
      expect(component.visibleMenu.find((item) => item.path === `/workflows/${type}`)).toBeUndefined();
      expect(shell?.children?.find((route) => route.path === `workflows/${type}`)).toBeDefined();
    }
    expect(component.visibleMenu.map((item) => item.path)).toContain('/disclosures/new');
    expect(component.visibleMenu.map((item) => item.path)).not.toContain('/assessments');
    expect(component.visibleMenu.map((item) => item.path)).not.toContain('/assessments/new');
    expect(shell?.children?.find((route) => route.path === 'assessments/new')?.data?.['roles']).toContain('ADMIN');
    const managerInjector = Injector.create({ providers: [
      { provide: AuthService, useValue: { user: { roles: ['MANAGER_IP'] } } },
      { provide: Router, useValue: {} },
      { provide: MenuController, useValue: {} }
    ] });
    const managerMenu = runInInjectionContext(managerInjector, () => new AppShellComponent()).visibleMenu;
    expect(managerMenu.map((item) => item.path)).toContain('/assessments');
  });

  it('toggles the desktop sidebar and delegates mobile toggling to Ionic', () => {
    const toggle = vi.fn().mockResolvedValue(true);
    const injector = Injector.create({ providers: [
      { provide: AuthService, useValue: { user: { roles: ['USER'] } } },
      { provide: Router, useValue: {} },
      { provide: MenuController, useValue: { toggle } }
    ] });
    const component = runInInjectionContext(injector, () => new AppShellComponent());
    const matchMedia = vi.fn().mockReturnValue({ matches: true });
    vi.stubGlobal('window', { matchMedia });
    try {
      component.toggleSidebar();
      expect(component.sidebarCollapsed).toBe(true);
      component.toggleSidebar();
      expect(component.sidebarCollapsed).toBe(false);
      matchMedia.mockReturnValue({ matches: false });
      component.toggleSidebar();
      expect(toggle).toHaveBeenCalledWith('main-menu');
      expect(component.sidebarCollapsed).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('restricts the user role editor to administrators', () => {
    const route = shell?.children?.find((item) => item.path === 'admin/users');
    expect(route?.component).toBe(UserRolesComponent);
    expect(route?.canActivate).toContain(roleGuard);
    expect(route?.data?.['roles']).toEqual(['ADMIN']);
  });

  it('restricts the audit log to the roles allowed by the API', () => {
    const route = shell?.children?.find((item) => item.path === 'audit');
    expect(route?.component).toBe(AuditLogComponent);
    expect(route?.data?.['roles']).toEqual(['ADMIN', 'SENIOR_MANAGER']);
  });

  it('restricts the IP Asset Register in the route and sidebar to the roles allowed by the API', () => {
    const route = shell?.children?.find((item) => item.path === 'asset-register');
    expect(route?.component).toBe(LegacyAssetsComponent);
    expect(route?.canActivate).toContain(roleGuard);
    expect(route?.data?.['roles']).toEqual(['IP_OFFICER', 'MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN', 'SUPER_ADMIN']);
    for (const role of ['MANAGER_IP', 'IP_OFFICER', 'SENIOR_MANAGER', 'ADMIN', 'SUPER_ADMIN', 'USER', 'PATENT_ATTORNEY']) {
      const injector = Injector.create({ providers: [
        { provide: AuthService, useValue: { user: { roles: [role] } } },
        { provide: Router, useValue: {} },
        { provide: MenuController, useValue: {} }
      ] });
      const component = runInInjectionContext(injector, () => new AppShellComponent());
      expect(!!component.visibleMenu.find((item) => item.path === '/asset-register'))
        .toBe(['IP_OFFICER', 'MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN', 'SUPER_ADMIN'].includes(role));
    }
  });

  it('grants record-reader roles read pages without granting assessment creation', () => {
    for (const path of ['disclosures', 'assessments', 'patents', 'patents/renewals', 'pbr']) {
      const route = shell?.children?.find((item) => item.path === path);
      expect(route?.data?.['roles']).toContain('IP_OFFICER');
      expect(route?.data?.['roles']).toContain('SUPER_ADMIN');
    }
    expect(shell?.children?.find((item) => item.path === 'assessments/new')?.data?.['roles'])
      .not.toContain('IP_OFFICER');
  });
});
