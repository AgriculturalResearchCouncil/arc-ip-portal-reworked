import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MenuController } from '@ionic/angular';
import {
  IonSplitPane, IonMenu, IonHeader, IonButton, IonIcon, IonContent,
  IonList, IonListHeader, IonLabel, IonItem, IonFooter, IonToolbar, IonButtons
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  gridOutline, documentTextOutline, folderOpenOutline, ribbonOutline,
  notificationsOutline, personCircleOutline, logOutOutline,
  chevronForward, chevronBack, shieldCheckmarkOutline, documentsOutline,
  searchOutline, settingsOutline, menuOutline, createOutline,
  arrowForwardOutline, documentOutline, leafOutline, personOutline,
  refreshOutline, eyeOutline, downloadOutline, timeOutline
} from 'ionicons/icons';
import { AuthService } from './core/auth/auth.service';
import { AppRole } from './core/auth/auth.models';
import { NotificationBellComponent } from './shared/notification-bell.component';
import { GlobalSearchComponent } from './shared/global-search.component';
import { BreadcrumbsComponent } from './shared/breadcrumbs.component';

interface MenuItem {
  path: string;
  label: string;
  icon: string;
  roles?: AppRole[];
  group?: string;
  unavailable?: boolean;
}

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    CommonModule, RouterLink, RouterLinkActive, RouterOutlet,
    IonSplitPane, IonMenu, IonHeader, IonButton, IonIcon, IonContent,
    IonList, IonListHeader, IonLabel, IonItem, IonFooter, IonToolbar, IonButtons,
    NotificationBellComponent, GlobalSearchComponent, BreadcrumbsComponent
  ],
  template: `
        <ion-split-pane contentId="main-content" when="(min-width: 769px)"
          [class.sidebar-collapsed]="sidebarCollapsed">
          <ion-menu menuId="main-menu" contentId="main-content" type="reveal"
            [class.sidebar-collapsed]="sidebarCollapsed">
            <ion-header class="sidebar-brand">
              <div class="sidebar-header">
                <img src="assets/images/logosmall.png" alt="ARC" class="sidebar-logo">
                <div>
                  <h2>ARC IP Portal</h2>
                  <p>Intellectual Property</p>
                </div>
                <ion-button class="sidebar-hide" fill="clear" (click)="toggleSidebar()"
                  aria-label="Hide sidebar" title="Hide sidebar">
                  <ion-icon name="chevron-back" aria-hidden="true"></ion-icon>
                </ion-button>
              </div>
            </ion-header>
            <ion-content>
              <ion-list class="sidebar-menu">
                <ng-container *ngFor="let item of visibleMenu">
                <ion-list-header *ngIf="item.group"><ion-label>{{ item.group }}</ion-label></ion-list-header>
                <ion-item *ngIf="!item.unavailable; else unavailableItem"
                  [routerLink]="item.path" routerLinkActive="active-item"
                  [routerLinkActiveOptions]="{ exact: item.path === '/' }" lines="none" detail="false">
                  <ion-icon slot="start" [name]="item.icon"></ion-icon>
                  <ion-label>{{ item.label }}</ion-label>
                </ion-item>
                <ng-template #unavailableItem>
                  <ion-item class="unavailable-item" lines="none" detail="false"
                    [attr.aria-label]="item.label + ', workflow not yet available'">
                    <ion-icon slot="start" [name]="item.icon" aria-hidden="true"></ion-icon>
                    <ion-label>{{ item.label }} <small>Not yet available</small></ion-label>
                  </ion-item>
                </ng-template>
                </ng-container>
              </ion-list>
            </ion-content>
            <ion-footer *ngIf="auth.user as user" class="sidebar-footer">
              <section class="sidebar-user" aria-label="Signed-in user">
                <span class="sidebar-user-avatar" aria-hidden="true">{{ userInitials }}</span>
                <div class="sidebar-user-details">
                  <strong>{{ user.displayName }}</strong>
                  <span class="sidebar-user-roles" [title]="roleNames(user.roles)">{{ roleNames(user.roles) }}</span>
                </div>
              </section>
            </ion-footer>
          </ion-menu>

          <div id="main-content" class="main-application">
            <ion-header class="app-header">
              <ion-toolbar>
                <ion-buttons slot="start">
                  <ion-button class="sidebar-toggle" (click)="toggleSidebar()"
                    aria-label="Toggle sidebar" title="Open or hide sidebar">
                    <ion-icon name="menu-outline" aria-hidden="true"></ion-icon>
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
            <app-breadcrumbs></app-breadcrumbs>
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
    .sidebar-brand { width:100%; height:65px; background:#fff; }
    .sidebar-header { box-sizing:border-box; display:flex; align-items:center; gap:12px; width:100%; height:65px; padding:0 16px; border-bottom:1px solid var(--app-border); }
    .sidebar-logo { width:40px; height:40px; object-fit:contain; }
    .sidebar-header h2 { margin:0; font-size:16px; color:var(--app-text); }
    .sidebar-header p { margin:2px 0 0; font-size:12px; color:var(--app-text-muted); }
    .sidebar-hide { margin-left:auto; --padding-start:8px; --padding-end:8px; --color:var(--app-text-muted); --background-hover:rgba(44,122,77,.1); }
    .sidebar-hide ion-icon { font-size:18px; }
    .sidebar-footer { background:#fff; border-top:1px solid var(--app-border-light); }
    .sidebar-user { box-sizing:border-box; display:flex; align-items:center; gap:10px; height:47px; padding:5px 16px; }
    .sidebar-user-avatar { display:grid; place-items:center; flex:none; width:32px; height:32px; border-radius:50%; background:var(--ion-color-primary); color:#fff; font-size:11px; font-weight:700; }
    .sidebar-user-details { display:flex; flex-direction:column; gap:2px; min-width:0; }
    .sidebar-user-roles { color:var(--app-text-muted); font-size:11px; line-height:1.2; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .sidebar-user strong { color:var(--app-text); font-size:13px; font-weight:650; }
    .sidebar-menu { padding:8px 0; background:transparent; }
    .sidebar-menu ion-list-header { min-height:32px; padding:12px 16px 0; color:var(--app-text-muted); font-size:11px; font-weight:650; text-transform:uppercase; }
    .sidebar-menu ion-item { --padding-start:16px; --inner-padding-end:16px; --min-height:48px; --background:transparent; --background-hover:rgba(44,122,77,.1); --color:var(--app-text); margin:2px 0; font-size:14px; cursor:pointer; }
    .sidebar-menu ion-item:hover { --background:rgba(44,122,77,.1); }
    .sidebar-menu ion-item.unavailable-item, .sidebar-menu ion-item.unavailable-item:hover { --background:transparent; --color:var(--app-text-muted); cursor:default; }
    .unavailable-item small { display:block; font-size:11px; }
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
    .header-avatar { display:flex; align-items:center; justify-content:center; width:38px; height:38px; border-radius:50%; background:#fff; color:var(--ion-color-primary); font-size:12px; font-weight:700; }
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
    
    // Common Intake Group - group set ONLY on the first item
    { path: '/disclosures', label: 'IP disclosures', icon: 'document-text-outline', group: 'Common intake' },
    { path: '/assessments', label: 'Assessments', icon: 'shield-checkmark-outline', roles: ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'] },
    { path: '/assignments', label: 'Disclosure assignments', icon: 'person-outline', roles: ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'] },
    
    // Protection Workflows Group - group set ONLY on the first item
    { path: '/workflows/patent', label: 'Patent', icon: 'folder-open-outline', group: 'Protection workflows' },
    { path: '/workflows/pbr', label: 'Plant Breeder’s Rights', icon: 'ribbon-outline' },
    { path: '/workflows/registered-design', label: 'Registered Design', icon: 'document-outline', unavailable: true },
    { path: '/workflows/trademark', label: 'Trademark', icon: 'document-outline', unavailable: true },
    { path: '/workflows/copyright', label: 'Copyright', icon: 'document-outline', unavailable: true },
    
    // Resources Group - group set ONLY on the first item
    { path: '/documents', label: 'Documents', icon: 'documents-outline', group: 'Resources' },
    { path: '/asset-register', label: 'IP Asset Register', icon: 'folder-open-outline', roles: ['MANAGER_IP', 'SENIOR_MANAGER', 'ADMIN'] },
    
    // Patent Management Group - A NEW group name so it creates a new section header correctly
    { path: '/patents', label: 'Patent cases & strategies', icon: 'ribbon-outline', roles: ['MANAGER_IP', 'SENIOR_MANAGER', 'PATENT_ATTORNEY', 'ADMIN'], group: 'Patent Management' },
    { path: '/patents/renewals', label: 'Patent renewals', icon: 'time-outline', roles: ['MANAGER_IP', 'SENIOR_MANAGER', 'PATENT_ATTORNEY', 'ADMIN'] },
    
    // General Resources Group
    { path: '/notifications', label: 'Notifications', icon: 'notifications-outline', group: 'System' },
    { path: '/audit', label: 'Audit log', icon: 'person-circle-outline', roles: ['SENIOR_MANAGER', 'ADMIN'] },
    { path: '/admin/users', label: 'Administration', icon: 'settings-outline', roles: ['ADMIN'] }
  ];

  constructor() {
    addIcons({
      gridOutline, documentTextOutline, folderOpenOutline, ribbonOutline,
      notificationsOutline, personCircleOutline, logOutOutline,
      chevronForward, chevronBack, shieldCheckmarkOutline, documentsOutline, searchOutline, settingsOutline, menuOutline,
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

  roleNames(roles: AppRole[]): string {
    const labels: Record<AppRole, string> = {
      USER: 'User', MANAGER_IP: 'IP manager', SENIOR_MANAGER: 'Senior manager',
      PATENT_ATTORNEY: 'Patent attorney', ADMIN: 'Administrator'
    };
    return roles.map((role) => labels[role] ?? role).join(', ');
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