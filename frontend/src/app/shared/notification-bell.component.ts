import { ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonButton, IonIcon } from '@ionic/angular/standalone';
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
  imports: [CommonModule, IonButton, IonIcon],
  template: `
    <ion-button fill="clear" (click)="openNotifications()"
      [attr.aria-label]="unreadCount ? 'Notifications: ' + unreadCount + ' unread' : 'Notifications'">
      <span class="bell-container">
        <ion-icon name="notifications-outline" aria-hidden="true"></ion-icon>
        <span *ngIf="unreadCount > 0" class="bell-count" aria-hidden="true">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
      </span>
    </ion-button>
  `,
  styles: [`
    .bell-container { position:relative; display:grid; place-items:center; width:38px; height:38px; }
    .bell-container ion-icon { width:38px; height:38px; --ionicon-stroke-width:20px; }
    .bell-count { position:absolute; top:54%; left:50%; transform:translate(-50%,-50%); min-width:19px; text-align:center; font-size:10px; font-weight:700; line-height:1; color:inherit; }
  `]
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