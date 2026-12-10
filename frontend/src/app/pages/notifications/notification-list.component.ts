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
interface NotificationPage {
  items: NotificationItem[];
  page: number;
  hasMore: boolean;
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
            <div class="notification-navigation" aria-label="Notification views">
              <ion-button size="small" [fill]="view === 'active' ? 'solid' : 'outline'"
                (click)="showView('active')" [disabled]="loading || busyId !== null">Latest</ion-button>
              <ion-button size="small" [fill]="view === 'archive' ? 'solid' : 'outline'"
                (click)="showView('archive')" [disabled]="loading || busyId !== null">Archive</ion-button>
            </div>
            <p *ngIf="loading" role="status">Loading notifications...</p>
            <section class="notification-section" *ngIf="notifications.length; else emptyNotifications" aria-labelledby="notification-heading">
              <div class="section-heading">
                <h2 id="notification-heading">{{ view === 'active' ? 'Latest updates' : 'Archived updates' }}</h2>
                <p>{{ view === 'active' ? 'The latest 20 updates appear here; older updates are in the archive.' : 'Archived unread updates remain in the notification count.' }}</p>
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
                  (click)="markRead(notification)" [disabled]="busyId !== null">Mark read</ion-button>
                <ion-badge *ngIf="notification.isRead" color="light">Read</ion-badge>
                <ion-button fill="clear" size="small" [disabled]="busyId !== null"
                  (click)="move(notification)">{{ view === 'active' ? 'Archive' : 'Restore' }}</ion-button>
              </article>
              </div>
            </section>
            <ng-template #emptyNotifications>
              <div class="empty-state" *ngIf="loaded && !loading && !error">
                <ion-icon name="notifications-outline"></ion-icon>
                <h2>{{ view === 'active' ? "You're all caught up" : 'No archived notifications' }}</h2>
                <p>{{ view === 'active' ? 'New updates will appear here.' : 'Older and archived updates will appear here.' }}</p>
              </div>
            </ng-template>
            <nav class="notification-navigation" aria-label="Archive pages" *ngIf="view === 'archive' && loaded && (page > 1 || hasMore)">
              <ion-button fill="outline" size="small" (click)="load(page - 1)" [disabled]="loading || busyId !== null || page <= 1">Previous</ion-button>
              <span>Page {{ page }}</span>
              <ion-button fill="outline" size="small" (click)="load(page + 1)" [disabled]="loading || busyId !== null || !hasMore">Next</ion-button>
            </nav>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `,
  styles: [`
    .section-heading h2 { margin:0; color:var(--app-text); font-size:15px; font-weight:650; }
    .section-heading p { margin:5px 0 0; color:var(--app-text-muted); font-size:12px; }
    .notification-navigation { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin:0 0 16px; }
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
  view: 'active' | 'archive' = 'active';
  page = 1;
  hasMore = false;
  loading = false;
  busyId: number | null = null;
  private loadVersion = 0;
  error = '';
  loaded = false;

  ngOnInit(): void { this.load(); }

  showView(view: 'active' | 'archive'): void {
    if (this.view === view || this.loading || this.busyId !== null) return;
    this.view = view;
    this.notifications = [];
    this.loaded = false;
    this.load(1);
  }

  markRead(notification: NotificationItem): void {
    if (this.busyId !== null) return;
    this.busyId = notification.id;
    this.error = '';
    this.api.patch<void>(`/notifications/${notification.id}/read`, {}).subscribe({
      next: () => { notification.isRead = true; this.busyId = null; this.changeDetector.markForCheck(); },
      error: (error: unknown) => {
        console.error('Notification could not be marked read', error);
        this.error = 'Could not update this notification.';
        this.busyId = null;
        this.changeDetector.markForCheck();
      }
    });
  }

  move(notification: NotificationItem): void {
    if (this.busyId !== null) return;
    const action = this.view === 'active' ? 'archive' : 'restore';
    this.busyId = notification.id;
    this.error = '';
    this.api.patch(`/notifications/${notification.id}/${action}`, {}).subscribe({
      next: () => { this.busyId = null; this.load(this.page); },
      error: (error: unknown) => {
        console.error(`Notification could not be ${action}d`, error);
        this.error = `Could not ${action} this notification. Please retry.`;
        this.busyId = null;
        this.changeDetector.markForCheck();
      }
    });
  }

  load(page = 1): void {
    if (page < 1) return;
    const version = ++this.loadVersion;
    this.loading = true;
    this.error = '';
    this.api.get<NotificationPage>('/notifications', { scope: this.view, page }).subscribe({
      next: (response) => {
        if (version !== this.loadVersion) return;
        if (!response || !Array.isArray(response.items) || response.page !== page || typeof response.hasMore !== 'boolean') {
          console.error('Notifications API returned an incompatible response');
          this.error = 'Could not load notifications: the server API may be out of date.';
          this.loading = false;
          this.loaded = false;
          this.changeDetector.markForCheck();
          return;
        }
        if (this.view === 'archive' && page > 1 && response.items.length === 0) {
          this.load(page - 1);
          return;
        }
        this.notifications = response.items;
        this.page = response.page;
        this.hasMore = response.hasMore;
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        if (version !== this.loadVersion) return;
        console.error('Notifications could not be loaded', error);
        this.error = 'Could not load notifications.';
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
      }
    });
  }
}