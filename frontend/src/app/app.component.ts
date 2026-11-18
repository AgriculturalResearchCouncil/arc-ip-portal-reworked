import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  gridOutline, documentTextOutline, folderOpenOutline, ribbonOutline,
  notificationsOutline, personCircleOutline, logOutOutline,
  chevronForward, shieldCheckmarkOutline, documentsOutline,
  searchOutline, settingsOutline
} from 'ionicons/icons';
import { AuthService } from './core/auth/auth.service';
import { AppRole } from './core/auth/auth.models';
import { NotificationBellComponent } from './shared/notification-bell.component';

interface MenuItem {
  path: string;
  label: string;
  icon: string;
  roles?: AppRole[];
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, RouterOutlet, IonicModule, NotificationBellComponent],
  template: `
    <ion-app>
      <ng-container *ngIf="auth.token; else publicContent">
        <ion-split-pane contentId="main-content" when="(min-width: 769px)">
          <ion-menu menuId="main-menu" contentId="main-content" type="reveal">
            <ion-content>
              <div class="sidebar-header">
                <img src="assets/images/logosmall.png" alt="ARC" class="sidebar-logo">
                <div>
                  <h2>ARC IP Portal</h2>
                  <p>Intellectual Property</p>
                </div>
              </div>
              <ion-list class="sidebar-menu">
                <ion-item *ngFor="let item of visibleMenu"
                  [routerLink]="item.path" routerLinkActive="active-item"
                  [routerLinkActiveOptions]="{ exact: false }" lines="none" detail="false">
                  <ion-icon slot="start" [name]="item.icon"></ion-icon>
                  <ion-label>{{ item.label }}</ion-label>
                </ion-item>
              </ion-list>
            </ion-content>
          </ion-menu>

          <div id="main-content" class="main-application">
            <ion-header class="app-header">
              <ion-toolbar>
                <ion-buttons slot="start">
                  <ion-menu-button></ion-menu-button>
                </ion-buttons>
                <div class="header-search">
                  <ion-icon name="search-outline"></ion-icon>
                  <span>Search IP portal</span>
                </div>
                <ion-buttons slot="end">
                  <app-notification-bell></app-notification-bell>
                  <ion-button fill="clear" class="profile-button" (click)="logout()"
                    aria-label="Sign out">
                    <span class="header-avatar">{{ userInitials }}</span>
                    <span class="sign-out-label">Sign out</span>
                  </ion-button>
                </ion-buttons>
              </ion-toolbar>
            </ion-header>
            <main class="main-content-wrapper">
              <router-outlet></router-outlet>
            </main>
          </div>
        </ion-split-pane>
      </ng-container>
      <ng-template #publicContent>
        <ion-router-outlet></ion-router-outlet>
      </ng-template>
    </ion-app>
  `,
  styles: [`
    :host { display: block; height: 100%; }
    ion-split-pane { --side-width: 270px; --side-min-width: 270px; --side-max-width: 320px; height: 100%; }
    ion-menu { --width: 270px; --min-width: 270px; --max-width: 320px; --background: #ffffff; }
    ion-menu ion-content { --background: #ffffff; }
    .sidebar-header { display:flex; align-items:center; gap:12px; padding:20px 16px; border-bottom:1px solid var(--app-border); }
    .sidebar-logo { width:40px; height:40px; object-fit:contain; }
    .sidebar-header h2 { margin:0; font-size:16px; color:var(--app-text); }
    .sidebar-header p { margin:2px 0 0; font-size:12px; color:var(--app-text-muted); }
    .sidebar-menu { padding:8px 0; background:transparent; }
    .sidebar-menu ion-item { --padding-start:16px; --inner-padding-end:16px; --min-height:44px; --background:transparent; --color:var(--app-text); margin:2px 8px; border-radius:8px; font-size:14px; cursor:pointer; }
    .sidebar-menu ion-item:hover { --background:rgba(26,82,118,.06); }
    .sidebar-menu ion-item.active-item { --background:rgba(26,82,118,.12); --color:var(--ion-color-primary); font-weight:600; }
    .sidebar-menu ion-icon { font-size:20px; color:inherit; }
    .main-application { display:flex; flex-direction:column; width:100%; height:100%; min-width:0; background:var(--app-background); }
    .app-header { border-bottom:1px solid var(--app-border); }
    .app-header ion-toolbar { --background:var(--ion-color-primary); --min-height:76px; --padding-start:24px; --padding-end:24px; --border-color:transparent; --color:#fff; }
    .header-search { display:flex; align-items:center; gap:8px; width:min(480px,45vw); margin-left:8px; padding:8px 14px; border:1px solid rgba(255,255,255,.2); border-radius:6px; background:rgba(255,255,255,.1); color:rgba(255,255,255,.75); font-size:13px; }
    .header-search ion-icon { font-size:18px; }
    .profile-button { --padding-start:4px; --padding-end:4px; }
    .sign-out-label { margin-left:8px; color:rgba(255,255,255,.9); font-size:13px; }
    .header-avatar { display:flex; align-items:center; justify-content:center; width:38px; height:38px; border-radius:50%; background:#fff; color:var(--ion-color-primary); font-size:12px; font-weight:700; }
    .main-content-wrapper { flex:1; min-width:0; min-height:0; padding:24px; overflow-y:auto; background:var(--app-background); }
    @media (min-width:769px) { ion-menu-button { display:none; } }
    @media (max-width:768px) { .app-header ion-toolbar { --padding-start:16px; --padding-end:16px; --min-height:64px; } .header-search { display:none; } .main-content-wrapper { padding:16px; } .sign-out-label { display:none; } }
  `]
})
export class AppComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly menuItems: MenuItem[] = [
    { path: '/', label: 'Dashboard', icon: 'grid-outline' },
    { path: '/disclosures', label: 'Disclosures', icon: 'document-text-outline' },
    { path: '/assessments', label: 'Assessments', icon: 'shield-checkmark-outline', roles: ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'] },
    { path: '/pbr', label: 'Plant Breeders Rights', icon: 'ribbon-outline' },
    { path: '/patents', label: 'Patents', icon: 'folder-open-outline' },
    { path: '/documents', label: 'Documents', icon: 'documents-outline' },
    { path: '/notifications', label: 'Notifications', icon: 'notifications-outline' },
    { path: '/audit', label: 'Audit log', icon: 'person-circle-outline', roles: ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'] },
    { path: '/admin/users', label: 'Administration', icon: 'settings-outline', roles: ['ADMIN'] }
  ];

  constructor() {
    addIcons({
      gridOutline, documentTextOutline, folderOpenOutline, ribbonOutline,
      notificationsOutline, personCircleOutline, logOutOutline,
      chevronForward, shieldCheckmarkOutline, documentsOutline, searchOutline, settingsOutline
    });
  }

  get visibleMenu(): MenuItem[] {
    const roles = this.auth.user?.roles ?? [];
    return this.menuItems.filter((item) => !item.roles || item.roles.some((role) => roles.includes(role)));
  }

  get userName(): string {
    return this.auth.user?.displayName ?? 'Signed-in user';
  }

  get userInitials(): string {
    const name = this.userName.trim();
    const parts = name.split(/\s+/).filter(Boolean);
    return (parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : name.slice(0, 2)).toUpperCase();
  }

  logout(): void {
    this.auth.logout().subscribe({
      next: () => void this.router.navigate(['/login']),
      error: (error: unknown) => {
        console.error('Logout audit request failed', error);
        this.auth.clearSession();
        void this.router.navigate(['/login']);
      }
    });
  }
}
