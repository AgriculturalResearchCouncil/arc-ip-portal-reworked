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
    const get = vi.fn().mockReturnValue(of([notification]));
    const patch = vi.fn().mockReturnValue(of({ read: true }));
    const markForCheck = vi.fn();
    const injector = Injector.create({ providers: [
      { provide: ApiService, useValue: { get, patch } },
      { provide: ChangeDetectorRef, useValue: { markForCheck } }
    ] });
    const component = runInInjectionContext(injector, () => new NotificationListComponent());
    component.ngOnInit();
    expect(component.notifications[0].message).toBe('Your disclosure is ready.');
    component.markRead(component.notifications[0]);
    expect(patch).toHaveBeenCalledWith('/notifications/7/read', {});
    expect(component.notifications[0].isRead).toBe(true);
    expect(markForCheck).toHaveBeenCalled();
  });

  it('refreshes the header bell after a failed poll and opens notifications', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const get = vi.fn().mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValueOnce(of([{ isRead: false }, { isRead: false }]));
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
    expect(get).toHaveBeenCalledWith('/notifications', { unread: true });
    component.openNotifications();
    expect(router.navigate).toHaveBeenCalledWith(['/notifications']);
  });
});
