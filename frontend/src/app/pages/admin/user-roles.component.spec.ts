import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { UserRolesComponent } from './user-roles.component';
import { AppRole } from '../../core/auth/auth.models';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

function setup() {
  const users = [
    { id: 1, displayName: 'Administrator', email: 'admin@example.test', isActive: true, roles: ['USER', 'ADMIN'] as AppRole[] },
    { id: 2, displayName: 'Researcher', email: 'user@example.test', isActive: true, roles: ['USER'] as AppRole[] }
  ];
  const get = vi.fn().mockReturnValue(of(users));
  const put = vi.fn();
  const patch = vi.fn();
  const auth = { user: { id: 1 }, updateSessionRoles: vi.fn() };
  const router = { navigate: vi.fn() };
  const injector = Injector.create({ providers: [
    { provide: ApiService, useValue: { get, put, patch } },
    { provide: AuthService, useValue: auth },
    { provide: Router, useValue: router },
    { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
  ] });
  const component = runInInjectionContext(injector, () => new UserRolesComponent());
  component.ngOnInit();
  return { component, users, get, put, patch, auth, router };
}

describe('user role administration', () => {
  it('searches, selects and saves roles for the selected user', () => {
    const { component, users, get, put } = setup();
    component.search = 'Researcher';
    component.loadUsers();
    expect(get).toHaveBeenLastCalledWith('/users', { search: 'Researcher' });
    component.select(users[1]);
    component.setRole('MANAGER_IP', true);
    const result = new Subject<{ userId: number; roles: ('USER' | 'MANAGER_IP')[] }>();
    put.mockReturnValue(result);
    component.save();
    expect(put).toHaveBeenCalledWith('/users/2/roles', { roles: ['USER', 'MANAGER_IP'] });
    expect(component.saving).toBe(true);
    result.next({ userId: 2, roles: ['USER', 'MANAGER_IP'] });
    expect(component.saving).toBe(false);
    expect(component.changed).toBe(false);
    expect(component.success).toBe('Roles saved.');
  });

  it('prevents empty role sets and reports the last-administrator conflict', () => {
    const { component, users, put } = setup();
    component.select(users[0]);
    component.setRole('ADMIN', false);
    component.setRole('USER', false);
    component.save();
    expect(put).not.toHaveBeenCalled();
    component.setRole('USER', true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    put.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    component.save();
    expect(component.saveError).toContain('one active administrator');
    expect(component.selected?.roles).toEqual(['USER', 'ADMIN']);
    vi.restoreAllMocks();
  });

  it('updates the current session and leaves administration after self-demotion', () => {
    const { component, users, put, auth, router } = setup();
    component.select(users[0]);
    component.setRole('ADMIN', false);
    put.mockReturnValue(of({ userId: 1, roles: ['USER'] }));
    component.save();
    expect(auth.updateSessionRoles).toHaveBeenCalledWith(['USER']);
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('shows an explicit permission error if user listing is forbidden', () => {
    const { component, get } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    get.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    component.loadUsers();
    expect(component.listError).toContain('Administrator access');
    vi.restoreAllMocks();
  });

  it('deactivates and reactivates the selected account', () => {
    const { component, users, patch } = setup();
    component.select(users[1]);
    patch.mockReturnValueOnce(of({ user: { ...users[1], isActive: false } }))
      .mockReturnValueOnce(of({ user: { ...users[1], isActive: true } }));

    component.toggleAccountStatus();
    expect(patch).toHaveBeenLastCalledWith('/users/2', { isActive: false });
    expect(users[1].isActive).toBe(false);
    expect(component.accountSuccess).toBe('Account deactivated.');

    component.toggleAccountStatus();
    expect(patch).toHaveBeenLastCalledWith('/users/2', { isActive: true });
    expect(users[1].isActive).toBe(true);
    expect(component.accountSuccess).toBe('Account reactivated.');
  });

  it('reports the last-active-administrator conflict when deactivation is rejected', () => {
    const { component, users, patch } = setup();
    users[1].roles = ['USER', 'ADMIN'];
    component.select(users[1]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    patch.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

    component.toggleAccountStatus();

    expect(component.accountError).toContain('one active administrator');
    expect(users[1].isActive).toBe(true);
    vi.restoreAllMocks();
  });

  it('prevents an administrator from deactivating their own account', () => {
    const { component, users, patch } = setup();
    component.select(users[0]);

    expect(component.selfDeactivationBlocked).toBe(true);
    component.toggleAccountStatus();

    expect(patch).not.toHaveBeenCalled();
    expect(component.accountError).toContain('cannot deactivate their own account');
    expect(users[0].isActive).toBe(true);
  });

  it('restricts super administrator changes and deactivation to super administrators', () => {
    const { component, users, patch } = setup();
    users[1].roles = ['USER', 'ADMIN', 'SUPER_ADMIN'];
    component.select(users[1]);
    expect(component.roleChangeBlocked('SUPER_ADMIN')).toBe(true);
    expect(component.roleChangeBlocked('ADMIN')).toBe(true);
    component.setRole('SUPER_ADMIN', false);
    component.toggleAccountStatus();
    expect(component.selectedRoles).toContain('SUPER_ADMIN');
    expect(patch).not.toHaveBeenCalled();
    expect(component.accountError).toContain('Only super administrators');
  });

  it('adds administrator access when a super administrator assigns the role', () => {
    const { component, users, auth } = setup();
    Object.assign(auth.user, { roles: ['ADMIN', 'SUPER_ADMIN'] });
    component.select(users[1]);
    component.setRole('SUPER_ADMIN', true);
    expect(component.selectedRoles).toEqual(['USER', 'SUPER_ADMIN', 'ADMIN']);
    expect(component.roleChangeBlocked('ADMIN')).toBe(true);
    component.setRole('SUPER_ADMIN', false);
    expect(component.roleChangeBlocked('ADMIN')).toBe(false);
  });

  it('shows the specific self-deactivation error returned by the API', () => {
    const { component, users, patch } = setup();
    component.select(users[1]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    patch.mockReturnValue(throwError(() => new HttpErrorResponse({
      status: 403, error: { error: { code: 'self_deactivation_forbidden' } }
    })));

    component.toggleAccountStatus();

    expect(component.accountError).toContain('cannot deactivate their own account');
    vi.restoreAllMocks();
  });
});
