import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { ApiService } from '../../core/api/api.service';

interface NotificationItem {
  id: number;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

@Component({
  standalone: true,
  imports: [CommonModule, IonicModule],
  template: `
    <ion-content>
      <main class="page-content">
        <ion-card>
          <ion-card-header><ion-card-title>Notifications</ion-card-title></ion-card-header>
          <ion-card-content>
            <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
            <ion-list>
              <ion-item *ngFor="let notification of notifications">
                <ion-label class="ion-text-wrap">
                  <h2>{{ notification.title }}</h2>
                  <p>{{ notification.body }}</p>
                  <p>{{ notification.createdAt | date:'medium' }}</p>
                </ion-label>
                <ion-button *ngIf="!notification.isRead" slot="end" fill="outline"
                  (click)="markRead(notification)">Mark read</ion-button>
                <ion-badge *ngIf="notification.isRead" slot="end" color="medium">Read</ion-badge>
              </ion-item>
            </ion-list>
            <ion-note *ngIf="loaded && !notifications.length">No notifications.</ion-note>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `
})
export class NotificationListComponent implements OnInit {
  private readonly api = inject(ApiService);
  notifications: NotificationItem[] = [];
  error = '';
  loaded = false;

  ngOnInit(): void { this.load(); }

  markRead(notification: NotificationItem): void {
    this.api.patch<void>(`/notifications/${notification.id}/read`, {}).subscribe({
      next: () => notification.isRead = true,
      error: (error: unknown) => {
        console.error('Notification could not be marked read', error);
        this.error = 'Could not update this notification.';
      }
    });
  }

  private load(): void {
    this.api.get<NotificationItem[] | { items: NotificationItem[] }>('/notifications').subscribe({
      next: (response) => {
        this.notifications = Array.isArray(response) ? response : response.items;
        this.loaded = true;
      },
      error: (error: unknown) => {
        console.error('Notifications could not be loaded', error);
        this.error = 'Could not load notifications.';
        this.loaded = true;
      }
    });
  }
}
