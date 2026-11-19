import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { IonicModule, MenuController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  gridOutline, documentTextOutline, folderOpenOutline, ribbonOutline,
  notificationsOutline, personCircleOutline, logOutOutline,
  chevronForward, shieldCheckmarkOutline, documentsOutline,
  searchOutline, settingsOutline, menuOutline, createOutline,
  arrowForwardOutline, documentOutline, leafOutline, personOutline,
  refreshOutline, eyeOutline, downloadOutline, timeOutline
} from 'ionicons/icons';
import { AuthService } from './core/auth/auth.service';
import { AppRole } from './core/auth/auth.models';
import { NotificationBellComponent } from './shared/notification-bell.component';
import { GlobalSearchComponent } from './shared/global-search.component';

interface MenuItem {
  path: string;
  label: string;
  icon: string;
  roles?: AppRole[];
  group?: string;
}

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, RouterOutlet, IonicModule, NotificationBellComponent, GlobalSearchComponent],
  template: `
        <ion-split-pane contentId="main-content" when="(min-width: 769px)"
          [class.sidebar-collapsed]="sidebarCollapsed">
          <ion-menu menuId="main-menu" contentId="main-content" type="reveal"
            [class.sidebar-collapsed]="sidebarCollapsed">
            <ion-content>
              <div class="sidebar-header">
                <img src="assets/images/logosmall.png" alt="ARC" class="sidebar-logo">
                <div>
                  <h2>ARC IP Portal</h2>
                  <p>Intellectual Property</p>
                </div>
              </div>
              <ion-list class="sidebar-menu">
                <ng-container *ngFor="let item of visibleMenu">
                <ion-list-header *ngIf="item.group"><ion-label>{{ item.group }}</ion-label></ion-list-header>
                <ion-item
                  [routerLink]="item.path" routerLinkActive="active-item"
                  [routerLinkActiveOptions]="{ exact: item.path === '/' }" lines="none" detail="false">
                  <ion-icon slot="start" [name]="item.icon"></ion-icon>
                  <ion-label>{{ item.label }}</ion-label>
                </ion-item>
                </ng-container>
              </ion-list>
            </ion-content>
          </ion-menu>

          <div id="main-content" class="main-application">
            <ion-header class="app-header">
              <ion-toolbar>
                <ion-buttons slot="start">
                  <ion-button class="sidebar-toggle" (click)="toggleSidebar()"
                    [attr.aria-label]="sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'">
                    <ion-icon name="menu-outline"></ion-icon>
                  </ion-button>
                </ion-buttons>
                <div class="header-brand" aria-label="ARC Intellectual Property Management Portal">
                  <strong>ARC IP Portal</strong>
                  <span>Intellectual Property Management</span>
                </div>
                <ion-buttons slot="end">
                  <app-global-search></app-global-search>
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
            <footer class="app-footer">
              <span>&copy; {{ currentYear }} Agricultural Research Council</span>
              <span>ARC Intellectual Property Management Portal</span>
            </footer>
          </div>
        </ion-split-pane>
  `,
  styles: [`
    :host { display: block; position:absolute; inset:0; }
    ion-split-pane { --side-width: 270px; --side-min-width: 270px; --side-max-width: 320px; height: 100%; }
    ion-split-pane.sidebar-collapsed { --side-width: 0px; --side-min-width: 0px; --side-max-width: 0px; }
    ion-menu { --width: 270px; --min-width: 270px; --max-width: 320px; --background: #ffffff; }
    ion-menu.sidebar-collapsed { display: none; }
    ion-menu ion-content { --background: #ffffff; }
    .sidebar-header { display:flex; align-items:center; gap:12px; padding:20px 16px; border-bottom:1px solid var(--app-border); }
    .sidebar-logo { width:40px; height:40px; object-fit:contain; }
    .sidebar-header h2 { margin:0; font-size:16px; color:var(--app-text); }
    .sidebar-header p { margin:2px 0 0; font-size:12px; color:var(--app-text-muted); }
    .sidebar-menu { padding:8px 0; background:transparent; }
    .sidebar-menu ion-list-header { min-height:32px; padding:12px 16px 0; color:var(--app-text-muted); font-size:11px; font-weight:650; text-transform:uppercase; }
    .sidebar-menu ion-item { --padding-start:16px; --inner-padding-end:16px; --min-height:48px; --background:transparent; --background-hover:rgba(44,122,77,.1); --color:var(--app-text); margin:2px 0; font-size:14px; cursor:pointer; }
    .sidebar-menu ion-item:hover { --background:rgba(44,122,77,.1); }
    .sidebar-menu ion-item.active-item { --background:linear-gradient(90deg,#2c7a4d 0%,#4c9f70 100%); --color:#ffffff; font-weight:600; }
    .sidebar-menu ion-icon { font-size:20px; color:inherit; }
    .main-application { display:flex; flex-direction:column; width:100%; height:100%; min-width:0; background:var(--app-background); }
    .app-header { border-bottom:1px solid var(--app-border); }
    .app-header ion-toolbar { --background:linear-gradient(135deg,#2c7a4d 0%,#4c9f70 100%); --min-height:64px; --padding-start:16px; --padding-end:16px; --border-color:transparent; --color:#fff; box-shadow:0 2px 8px rgba(0,0,0,.1); }
    .sidebar-toggle { --color:#ffffff; --color-hover:rgba(255,255,255,.9); --background-hover:rgba(255,255,255,.12); }
    .header-brand { display:flex; flex-direction:column; justify-content:center; min-width:190px; margin:0 20px 0 8px; color:#fff; line-height:1.25; }
    .header-brand strong { font-size:16px; font-weight:650; letter-spacing:.2px; }
    .header-brand span { margin-top:3px; color:rgba(255,255,255,.82); font-size:11px; }
    .profile-button { --padding-start:8px; --padding-end:8px; --color:#ffffff; --color-hover:rgba(255,255,255,.9); --background-hover:rgba(255,255,255,.12); }
    .sign-out-label { margin-left:8px; color:rgba(255,255,255,.95); font-size:13px; }
    .header-avatar { display:flex; align-items:center; justify-content:center; width:38px; height:38px; background:#fff; color:var(--ion-color-primary); font-size:12px; font-weight:700; }
    .main-content-wrapper { flex:1; min-width:0; min-height:0; padding:24px; overflow-y:auto; background:var(--app-background); }
    .app-footer { display:flex; align-items:center; justify-content:space-between; gap:16px; min-height:48px; padding:8px 24px; background:#26352b; color:#c0c9c2; font-size:12px; }
    @media (max-width:768px) { ion-split-pane.sidebar-collapsed { --side-width:270px; --side-min-width:270px; --side-max-width:320px; } ion-menu.sidebar-collapsed { display:block; } .app-header ion-toolbar { --padding-start:12px; --padding-end:12px; } .header-brand { min-width:0; margin:0 8px; } .header-brand strong { font-size:14px; } .header-brand span { display:none; } .main-content-wrapper { padding:16px; } .sign-out-label { display:none; } .app-footer { justify-content:center; text-align:center; flex-wrap:wrap; gap:4px 12px; padding:10px 16px; } }
  `]
})
export class AppShellComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly menuController = inject(MenuController);
  readonly currentYear = new Date().getFullYear();
  sidebarCollapsed = false;

  readonly menuItems: MenuItem[] = [
    { path: '/', label: 'Dashboard', icon: 'grid-outline' },
    { path: '/disclosures', label: 'Disclosures', icon: 'document-text-outline' },
    { path: '/assessments', label: 'Assessments', icon: 'shield-checkmark-outline', roles: ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'] },
    { path: '/workflows/patent', label: 'Patent', icon: 'folder-open-outline', group: 'Protection workflows' },
    { path: '/workflows/pbr', label: 'Plant Breeder’s Rights', icon: 'ribbon-outline' },
    { path: '/workflows/registered-design', label: 'Registered Design', icon: 'document-outline' },
    { path: '/workflows/trademark', label: 'Trademark', icon: 'document-outline' },
    { path: '/workflows/copyright', label: 'Copyright', icon: 'document-outline' },
    { path: '/documents', label: 'Documents', icon: 'documents-outline', group: 'Resources' },
    { path: '/notifications', label: 'Notifications', icon: 'notifications-outline' },
    { path: '/audit', label: 'Audit log', icon: 'person-circle-outline', roles: ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'] },
    { path: '/admin/users', label: 'Administration', icon: 'settings-outline', roles: ['ADMIN'] }
  ];

  constructor() {
    addIcons({
      gridOutline, documentTextOutline, folderOpenOutline, ribbonOutline,
      notificationsOutline, personCircleOutline, logOutOutline,
      chevronForward, shieldCheckmarkOutline, documentsOutline, searchOutline, settingsOutline, menuOutline,
      arrowForwardOutline, documentOutline, leafOutline, personOutline,
      createOutline, refreshOutline, eyeOutline, downloadOutline, timeOutline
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

  toggleSidebar(): void {
    if (window.matchMedia('(min-width: 769px)').matches) {
      this.sidebarCollapsed = !this.sidebarCollapsed;
      return;
    }

    void this.menuController.toggle('main-menu');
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
