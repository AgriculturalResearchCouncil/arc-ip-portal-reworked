import { ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timer, switchMap, catchError, of } from 'rxjs';
import { ApiService } from '../core/api/api.service';

interface NotificationPage {
  items?: Array<{ isRead?: boolean }>;
  unreadCount?: number;
}

type NotificationResponse = NotificationPage | Array<{ isRead?: boolean }>;

@Component({
  selector: 'app-notification-bell',
  standalone: true,
  imports: [CommonModule, IonicModule],
  template: `
    <ion-button fill="clear" (click)="openNotifications()" aria-label="Notifications">
      <ion-icon name="notifications-outline" slot="icon-only"></ion-icon>
      <ion-badge *ngIf="unreadCount > 0" color="danger">{{ unreadCount }}</ion-badge>
    </ion-button>
  `
})
export class NotificationBellComponent {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  unreadCount = 0;

  openNotifications(): void {
    void this.router.navigate(['/notifications']);
  }

  constructor() {
    timer(0, 60_000).pipe(
      switchMap(() => this.api.get<NotificationResponse>('/notifications', { unread: true }).pipe(
        catchError((error: unknown) => {
          console.error('Could not refresh notification count', error);
          return of(null);
        })
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((response) => {
      if (!response) return;
      this.unreadCount = Array.isArray(response)
        ? response.filter((item) => !item.isRead).length
        : response.unreadCount ?? response.items?.filter((item) => !item.isRead).length ?? 0;
      this.changeDetector.markForCheck();
    });
  }
}
