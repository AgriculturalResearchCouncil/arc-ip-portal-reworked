import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';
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

  it('reports an incompatible assignments API instead of claiming automation is disabled', () => {
    const { component, get } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    get.mockReturnValue(of({ assignments: [], managers: [] }));
    component.load();
    expect(component.error).toContain('server API may be out of date');
    expect(component.loaded).toBe(false);
    expect(component.loading).toBe(false);
    vi.restoreAllMocks();
  });

  it('distinguishes a failed history request from an empty history and allows retry', () => {
    const { component, assignment, get } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    get.mockReturnValueOnce(throwError(() => new Error('unavailable')))
      .mockReturnValueOnce(of({ history: [], managerHistory: [] }));
    component.toggleHistory(assignment);
    expect(component.historyErrors[7]).toContain('Could not load');
    expect(component.history[7]).toBeUndefined();
    expect(component.historyLoading[7]).toBe(false);
    component.loadHistory(7);
    expect(get).toHaveBeenLastCalledWith('/assignments/7/history');
    expect(component.historyErrors[7]).toBeUndefined();
    expect(component.history[7]).toEqual([]);
    expect(component.managerHistory[7]).toEqual([]);
    vi.restoreAllMocks();
  });

  it('refreshes expanded manager and officer history after an assignment update and ignores stale responses', () => {
    const { component, assignment, get } = setup();
    const initialRequest = new Subject<{ history: never[]; managerHistory: never[] }>();
    const listResponse = get.mock.results[0].value;
    const managerEvent = { id: 1, action: 'disclosure.assignment.accept', occurredAt: '2026-01-01',
      actorName: 'Manager', managerId: 4, managerName: 'Manager' };
    get.mockReturnValueOnce(initialRequest)
      .mockReturnValueOnce(listResponse)
      .mockReturnValueOnce(of({ history: [], managerHistory: [managerEvent] }));
    component.toggleHistory(assignment);
    component.selectedManager[7] = 5;
    component.assignManager(assignment);
    expect(component.managerHistory[7]).toEqual([managerEvent]);
    initialRequest.next({ history: [], managerHistory: [] });
    expect(component.managerHistory[7]).toEqual([managerEvent]);
  });

  it('reports an incompatible history API instead of displaying an empty history', () => {
    const { component, assignment, get } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    get.mockReturnValueOnce(of({ history: [] }));
    component.toggleHistory(assignment);
    expect(component.historyErrors[7]).toContain('server API may be out of date');
    expect(component.history[7]).toBeUndefined();
    vi.restoreAllMocks();
  });
});
