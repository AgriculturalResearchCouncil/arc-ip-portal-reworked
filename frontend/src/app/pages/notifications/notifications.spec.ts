import '@angular/compiler';
import { ChangeDetectorRef, DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api/api.service';
import { NotificationBellComponent } from '../../shared/notification-bell.component';
import { NotificationListComponent } from './notification-list.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

describe('portal notifications', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('displays API message text and marks a notification as read', () => {
    const notification = { id: 7, title: 'Update', message: 'Your disclosure is ready.', isRead: false, createdAt: '2026-01-01' };
    const get = vi.fn().mockReturnValue(of({ items: [notification], page: 1, hasMore: false }));
    const patch = vi.fn().mockReturnValue(of({ read: true }));
    const markForCheck = vi.fn();
    const injector = Injector.create({ providers: [
      { provide: ApiService, useValue: { get, patch } },
      { provide: ChangeDetectorRef, useValue: { markForCheck } }
    ] });
    const component = runInInjectionContext(injector, () => new NotificationListComponent());
    component.ngOnInit();
    expect(get).toHaveBeenCalledWith('/notifications', { scope: 'active', page: 1 });
    expect(component.notifications[0].message).toBe('Your disclosure is ready.');
    component.markRead(component.notifications[0]);
    expect(patch).toHaveBeenCalledWith('/notifications/7/read', {});
    expect(component.notifications[0].isRead).toBe(true);
    expect(markForCheck).toHaveBeenCalled();
  });

  it('paginates the archive and reloads after archiving or restoring', () => {
    const notification = { id: 7, title: 'Update', message: 'Details', isRead: false, createdAt: '2026-01-01' };
    const page = (items: typeof notification[], number: number, hasMore = false) => of({ items, page: number, hasMore });
    const get = vi.fn().mockReturnValueOnce(page([notification], 1))
      .mockReturnValueOnce(page([], 1))
      .mockReturnValueOnce(page([notification], 1, true))
      .mockReturnValueOnce(page([notification], 2))
      .mockReturnValueOnce(page([], 2))
      .mockReturnValueOnce(page([], 1));
    const patch = vi.fn().mockReturnValue(of({}));
    const injector = Injector.create({ providers: [
      { provide: ApiService, useValue: { get, patch } },
      { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
    ] });
    const component = runInInjectionContext(injector, () => new NotificationListComponent());
    component.ngOnInit();
    component.move(notification);
    expect(patch).toHaveBeenCalledWith('/notifications/7/archive', {});
    expect(notification.isRead).toBe(false);
    component.showView('archive');
    expect(get).toHaveBeenLastCalledWith('/notifications', { scope: 'archive', page: 1 });
    expect(component.hasMore).toBe(true);
    component.load(2);
    expect(component.page).toBe(2);
    component.move(notification);
    expect(patch).toHaveBeenCalledWith('/notifications/7/restore', {});
    expect(get).toHaveBeenLastCalledWith('/notifications', { scope: 'archive', page: 1 });
    expect(component.page).toBe(1);
  });

  it('retains the notification and reports a failed archive request', () => {
    const notification = { id: 7, title: 'Update', message: 'Details', isRead: false, createdAt: '2026-01-01' };
    const get = vi.fn().mockReturnValue(of({ items: [notification], page: 1, hasMore: false }));
    const patch = vi.fn().mockReturnValue(throwError(() => new Error('offline')));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const injector = Injector.create({ providers: [
      { provide: ApiService, useValue: { get, patch } },
      { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
    ] });
    const component = runInInjectionContext(injector, () => new NotificationListComponent());
    component.ngOnInit();
    component.move(notification);
    expect(component.notifications).toEqual([notification]);
    expect(component.error).toContain('Could not archive');
    expect(component.busyId).toBeNull();
  });

  it('reports an incompatible notifications API response', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const injector = Injector.create({ providers: [
      { provide: ApiService, useValue: { get: vi.fn().mockReturnValue(of([])) } },
      { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
    ] });
    const component = runInInjectionContext(injector, () => new NotificationListComponent());
    component.ngOnInit();
    expect(component.error).toContain('server API may be out of date');
    expect(component.loading).toBe(false);
    expect(component.loaded).toBe(false);
  });

  it('refreshes the header bell after a failed poll and opens notifications', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const get = vi.fn().mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValueOnce(of({ unreadCount: 2 }));
    const router = { navigate: vi.fn() };
    const injector = Injector.create({ providers: [
      { provide: ApiService, useValue: { get } },
      { provide: Router, useValue: router },
      { provide: DestroyRef, useValue: { onDestroy: () => () => {} } },
      { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
    ] });
    const component = runInInjectionContext(injector, () => new NotificationBellComponent());
    await vi.advanceTimersByTimeAsync(0);
    expect(component.unreadCount).toBe(0);
    await vi.advanceTimersByTimeAsync(60000);
    expect(component.unreadCount).toBe(2);
    expect(get).toHaveBeenCalledWith('/notifications/unread-count');
    component.openNotifications();
    expect(router.navigate).toHaveBeenCalledWith(['/notifications']);
  });
});
