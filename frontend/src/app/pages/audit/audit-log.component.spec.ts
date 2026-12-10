import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api/api.service';
import { AuditLogComponent } from './audit-log.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

function componentWith(get: ReturnType<typeof vi.fn>): AuditLogComponent {
  const injector = Injector.create({ providers: [
    { provide: ApiService, useValue: { get } },
    { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
  ] });
  return runInInjectionContext(injector, () => new AuditLogComponent());
}

describe('audit log', () => {
  it('loads events, presents labels and requests the next page', () => {
    const event = { id: 1, userName: 'Test User', email: 'test@example.invalid',
      action: 'disclosure.submit', resourceType: 'disclosure', resourceId: 7,
      resourceName: 'Research project', createdAt: '2026-01-01T10:00:00Z' };
    const get = vi.fn().mockReturnValueOnce(of({ events: [event], page: 1, pageSize: 50, hasMore: true }))
      .mockReturnValueOnce(of({ events: [], page: 2, pageSize: 50, hasMore: false }));
    const component = componentWith(get);
    component.ngOnInit();
    expect(get).toHaveBeenCalledWith('/audit?page=1&pageSize=50');
    expect(component.events).toEqual([event]);
    expect(component.actionLabel(event.action)).toBe('Submitted disclosure');
    expect(component.recordReference(event)).toBe('Disclosure #7');
    expect(component.hasMore).toBe(true);
    component.load(2);
    expect(get).toHaveBeenLastCalledWith('/audit?page=2&pageSize=50');
    expect(component.page).toBe(2);
    expect(component.hasMore).toBe(false);
  });

  it('retains the current page and shows errors on a failed request', () => {
    const get = vi.fn().mockReturnValueOnce(of({ events: [], page: 1, pageSize: 50, hasMore: true }))
      .mockReturnValueOnce(throwError(() => new Error('unavailable')));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const component = componentWith(get);
    component.ngOnInit();
    component.load(2);
    expect(component.page).toBe(1);
    expect(component.error).toContain('Could not load');
    expect(component.loading).toBe(false);
    expect(component.actionLabel('other.custom_action')).toBe('other custom action');
    log.mockRestore();
  });

  it('shows supported details without exposing arbitrary recorded values', () => {
    const component = componentWith(vi.fn());
    expect(component.actionDetails(JSON.stringify({
      windowKey: 'PBR_COMMERCIAL', decision: 'APPROVED', countryIds: [1, 2],
      fieldsSubmitted: ['title', 'description'], confidentialText: 'private'
    }))).toEqual([
      'Section: Commercial potential', 'Decision: APPROVED', 'Country IDs: 1, 2',
      'Fields submitted: Title, Description', 'Some recorded details are not displayed'
    ]);
    expect(component.actionDetails(JSON.stringify({ isActive: false, roles: ['MANAGER_IP'], inventorId: 7 })))
      .toEqual(['Active: No', 'Roles: MANAGER IP', 'Inventor ID: 7']);
  });

  it('distinguishes missing, malformed and unsupported details', () => {
    const component = componentWith(vi.fn());
    expect(component.actionDetails(null)).toEqual(['No additional details recorded']);
    expect(component.actionDetails('{}')).toEqual(['No additional details recorded']);
    expect(component.actionDetails('{')).toEqual(['Recorded details are invalid and cannot be displayed']);
    expect(component.actionDetails('[]')).toEqual(['Recorded details are invalid and cannot be displayed']);
    expect(component.actionDetails('{"fieldsSubmitted":["secret"]}')).toEqual(['Some recorded details are not displayed']);
  });

  it('shows the associated disclosure for related records without duplicating direct disclosures', () => {
    const component = componentWith(vi.fn());
    const event = { id: 1, userName: 'Test User', email: 'test@example.invalid',
      action: 'document.upload', resourceType: 'document', resourceId: 9, resourceName: 'file.pdf',
      disclosureId: 7, disclosureName: 'Research project', createdAt: '2026-01-01T10:00:00Z' };
    expect(component.disclosureReference(event)).toBe('Disclosure #7: Research project');
    expect(component.disclosureReference({ ...event, disclosureName: null })).toBe('Disclosure #7: Name unavailable');
    expect(component.disclosureReference({ ...event, disclosureId: null })).toBeNull();
    expect(component.disclosureReference({ ...event, resourceType: 'disclosure' })).toBeNull();
  });
});
