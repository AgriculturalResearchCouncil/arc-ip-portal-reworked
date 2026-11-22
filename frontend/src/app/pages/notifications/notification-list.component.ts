import { ChangeDetectorRef, Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonText,
  IonButton,
  IonBadge,
  IonIcon
} from '@ionic/angular/standalone';
import { ApiService } from '../../core/api/api.service';

interface NotificationItem {
  id: number;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

@Component({
  standalone: true,
  imports: [
    CommonModule,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardSubtitle,
    IonCardContent,
    IonText,
    IonButton,
    IonBadge,
    IonIcon
  ],
  template: `
    <ion-content>
      <main class="page-content">
        <ion-card>
          <ion-card-header class="page-card-header">
            <div class="page-card-heading resource-heading">
              <span class="resource-eyebrow">Resources</span>
              <ion-card-title>Notifications</ion-card-title>
              <ion-card-subtitle>Updates and actions related to your IP records</ion-card-subtitle>
            </div>
          </ion-card-header>
          <ion-card-content>
            <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
            <section class="notification-section" *ngIf="notifications.length; else emptyNotifications" aria-labelledby="notification-heading">
              <div class="section-heading">
                <h2 id="notification-heading">Your updates</h2>
                <p>Review notifications and mark them as read.</p>
              </div>
              <div class="notification-list">
              <article class="notification-card" *ngFor="let notification of notifications"
                [class.unread]="!notification.isRead">
                <span class="notification-indicator" aria-hidden="true"></span>
                <div class="notification-copy">
                  <h2>{{ notification.title }}</h2>
                  <p>{{ notification.message }}</p>
                  <time>{{ notification.createdAt | date:'medium' }}</time>
                </div>
                <ion-button *ngIf="!notification.isRead" fill="outline" size="small"
                  (click)="markRead(notification)">Mark read</ion-button>
                <ion-badge *ngIf="notification.isRead" color="light">Read</ion-badge>
              </article>
              </div>
            </section>
            <ng-template #emptyNotifications>
              <div class="empty-state" *ngIf="loaded && !error">
                <ion-icon name="notifications-outline"></ion-icon>
                <h2>You're all caught up</h2>
                <p>New updates will appear here.</p>
              </div>
            </ng-template>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `,
  styles: [`
    .section-heading h2 { margin:0; color:var(--app-text); font-size:15px; font-weight:650; }
    .section-heading p { margin:5px 0 0; color:var(--app-text-muted); font-size:12px; }
    .notification-list { display:grid; gap:10px; margin-top:16px; }
    .notification-card { display:flex; align-items:center; gap:14px; padding:16px; border:1px solid var(--app-border-light); border-radius:8px; background:var(--app-background-secondary); }
    .notification-card.unread { background:#fbfdfb; }
    .notification-indicator { width:8px; height:8px; flex:none; border-radius:50%; background:var(--ion-color-primary); }
    .notification-card:not(.unread) .notification-indicator { background:#c5cec7; }
    .notification-copy { flex:1; min-width:0; }
    .notification-copy h2 { margin:0; color:var(--app-text); font-size:14px; font-weight:650; }
    .notification-copy p { margin:5px 0; color:var(--app-text-secondary); font-size:13px; line-height:1.5; }
    .notification-copy time { color:var(--app-text-muted); font-size:11px; }
    .notification-card ion-button,.notification-card ion-badge { flex:none; margin:0; }
    .empty-state { display:flex; align-items:center; flex-direction:column; padding:36px 16px; color:var(--app-text-muted); text-align:center; }
    .empty-state ion-icon { color:var(--ion-color-primary-tint); font-size:34px; }
    .empty-state h2 { margin:12px 0 4px; color:var(--app-text); font-size:16px; }
    .empty-state p { margin:0; font-size:13px; }
    @media (max-width:640px) { .notification-card { align-items:flex-start; flex-wrap:wrap; } .notification-copy { flex-basis:calc(100% - 24px); } .notification-card ion-button,.notification-card ion-badge { margin-left:22px; } }
  `]
})
export class NotificationListComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  notifications: NotificationItem[] = [];
  error = '';
  loaded = false;

  ngOnInit(): void { this.load(); }

  markRead(notification: NotificationItem): void {
    this.api.patch<void>(`/notifications/${notification.id}/read`, {}).subscribe({
      next: () => { notification.isRead = true; this.changeDetector.markForCheck(); },
      error: (error: unknown) => {
        console.error('Notification could not be marked read', error);
        this.error = 'Could not update this notification.';
        this.changeDetector.markForCheck();
      }
    });
  }

  private load(): void {
    this.api.get<NotificationItem[] | { items: NotificationItem[] }>('/notifications').subscribe({
      next: (response) => {
        this.notifications = Array.isArray(response) ? response : response.items;
        this.loaded = true;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Notifications could not be loaded', error);
        this.error = 'Could not load notifications.';
        this.loaded = true;
        this.changeDetector.markForCheck();
      }
    });
  }
}