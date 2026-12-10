import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { AssignmentListComponent } from './assignment-list.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

function setup() {
  const assignment = { disclosureId: 7, title: 'Disclosure', status: 'SUBMITTED', managerId: 4,
    managerName: 'Manager', acceptedAt: null, nextReminderAt: '', escalatedAt: null, officerId: null,
    officerName: null, officerAssignmentMethod: null, officerAssignedAt: null };
  const get = vi.fn().mockReturnValue(of({
    assignments: [assignment], managers: [{ id: 4, displayName: 'Manager', email: 'm@example.test' }],
    officers: [{ id: 6, displayName: 'Officer', isAvailable: true, capacity: 1, activeWorkload: 0, normalizedWorkload: 0 }],
    automaticAssignmentEnabled: true
  }));
  const put = vi.fn().mockReturnValue(of({ assigned: true }));
  const post = vi.fn().mockReturnValue(of({ accepted: true }));
  const injector = Injector.create({ providers: [
    { provide: ApiService, useValue: { get, put, post } },
    { provide: AuthService, useValue: { user: { id: 4, roles: ['MANAGER_IP'] } } },
    { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
  ] });
  const component = runInInjectionContext(injector, () => new AssignmentListComponent());
  component.ngOnInit();
  return { component, assignment, get, put, post };
}

describe('disclosure assignments', () => {
  it('assigns and accepts the current manager assignment, then reloads', () => {
    const { component, assignment, get, put, post } = setup();
    component.selectedManager[7] = 5;
    component.assignManager(assignment);
    expect(put).toHaveBeenCalledWith('/assignments/7', { managerId: 5 });
    component.selectedOfficer[7] = 6;
    component.assignOfficer(assignment);
    expect(put).toHaveBeenCalledWith('/assignments/7/officer', { officerId: 6 });
    expect(component.canAccept(assignment)).toBe(true);
    component.accept(assignment);
    expect(post).toHaveBeenCalledWith('/assignments/7/accept', {});
    expect(get).toHaveBeenCalledTimes(4);
    expect(component.canAccept({ ...assignment, managerId: 5 })).toBe(false);
    expect(component.canAccept({ ...assignment, acceptedAt: '2026-01-01' })).toBe(false);
  });

  it('reports a failed assignment without claiming success', () => {
    const { component, assignment, put } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    put.mockReturnValue(throwError(() => new Error('conflict')));
    component.selectedManager[7] = 5;
    component.assignManager(assignment);
    expect(component.error).toContain('Could not update');
    expect(component.busyId).toBeNull();
    vi.restoreAllMocks();
  });

  it('does not present assignment status or stale data as loaded when a refresh fails', () => {
    const { component, get } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    get.mockReturnValue(throwError(() => new Error('load failed')));
    component.load();
    expect(component.error).toContain('Could not load assignments');
    expect(component.loading).toBe(false);
    expect(component.loaded).toBe(false);
    vi.restoreAllMocks();
  });
});
