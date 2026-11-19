import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { AppShellComponent } from './app-shell.component';
import { routes } from './app.routes';
import { authGuard } from './core/auth/auth.guard';
import { LoginComponent } from './pages/auth/login.component';
import { SessionExpiredComponent } from './pages/auth/session-expired.component';
import { WorkflowPageComponent } from './pages/workflow-page.component';
import { UserRolesComponent } from './pages/admin/user-roles.component';
import { roleGuard } from './core/auth/role.guard';
import { readFileSync } from 'node:fs';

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

  it('uses exact matching for the dashboard while retaining nested section highlighting', () => {
    const shellSource = readFileSync(new URL('./app-shell.component.ts', import.meta.url), 'utf8');
    expect(shellSource).toContain("[routerLinkActiveOptions]=\"{ exact: item.path === '/' }\"");
  });

  it('exposes all protection types and lets administrators start assessments', () => {
    for (const type of ['patent', 'pbr', 'registered-design', 'trademark', 'copyright']) {
      expect(shell?.children?.find((route) => route.path === `workflows/${type}`)?.data?.['workflow']).toBe(type);
    }
    expect(shell?.children?.find((route) => route.path === 'disclosures/:id/assessments/new')?.data?.['roles']).toContain('ADMIN');
  });

  it('restricts the user role editor to administrators', () => {
    const route = shell?.children?.find((item) => item.path === 'admin/users');
    expect(route?.component).toBe(UserRolesComponent);
    expect(route?.canActivate).toContain(roleGuard);
    expect(route?.data?.['roles']).toEqual(['ADMIN']);
  });
});
