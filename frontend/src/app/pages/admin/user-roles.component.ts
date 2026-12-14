import { ChangeDetectorRef, Component, inject, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonInput,
  IonButton,
  IonText,
  IonList,
  IonItem,
  IonLabel,
  IonCheckbox
} from '@ionic/angular/standalone';
import { ApiService } from '../../core/api/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { AppRole } from '../../core/auth/auth.models';

interface AdminUser {
  id: number;
  email: string;
  displayName: string;
  isActive: boolean;
  roles: AppRole[];
}

interface RoleOption {
  value: AppRole;
  label: string;
  description: string;
}
interface OfficerSettings {
  userId: number;
  isAvailable: boolean;
  capacity: number;
  maxActiveWorkload: number | null;
}

@Component({
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardSubtitle,
    IonCardContent,
    IonInput,
    IonButton,
    IonText,
    IonList,
    IonItem,
    IonLabel,
    IonCheckbox
  ],
  template: `
    <ion-content>
      <main class="admin-page">
        <ion-card>
          <ion-card-header>
            <ion-card-title>User roles</ion-card-title>
            <ion-card-subtitle>Only administrators can change roles and account status. Changes are audited.</ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <div class="toolbar">
              <ion-input label="Find a user" labelPlacement="stacked" placeholder="Name or email"
                [(ngModel)]="search" (keyup.enter)="loadUsers()" [disabled]="loading || saving || settingsSaving || accountSaving"></ion-input>
              <ion-button fill="outline" (click)="loadUsers()" [disabled]="loading || saving || settingsSaving || accountSaving">Search</ion-button>
            </div>
            <p *ngIf="loading" role="status">Loading users...</p>
            <ion-text color="danger" *ngIf="listError"><p role="alert">{{ listError }}</p></ion-text>
            <p *ngIf="!loading && !listError && !users.length">No users found.</p>
            <ion-list *ngIf="!loading && users.length">
              <ion-item *ngFor="let user of users" button detail="false" (click)="select(user)" [disabled]="saving || settingsSaving || accountSaving"
                [class.selected]="selected?.id === user.id">
                <ion-label>
                  <h2>{{ user.displayName }}</h2>
                  <p>{{ user.email }} · {{ user.isActive ? 'Active' : 'Inactive' }}</p>
                  <p>{{ roleSummary(user.roles) }}</p>
                </ion-label>
              </ion-item>
            </ion-list>
            <section class="role-editor" *ngIf="selected as user">
              <h2>Edit roles for {{ user.displayName }}</h2>
              <p>{{ user.email }}. Select at least one role.</p>
              <ion-item *ngFor="let option of roleOptions">
                <ion-checkbox slot="start" [checked]="hasRole(option.value)" [disabled]="saving || settingsSaving || roleChangeBlocked(option.value)"
                  (ionChange)="setRole(option.value, $event.detail.checked)" [attr.aria-label]="option.label"></ion-checkbox>
                <ion-label><h3>{{ option.label }}</h3><p>{{ option.description }}</p></ion-label>
              </ion-item>
              <p *ngIf="!selectedRoles.length" class="validation">Select at least one role before saving.</p>
              <ion-text color="danger" *ngIf="saveError"><p role="alert">{{ saveError }}</p></ion-text>
              <p *ngIf="success" role="status">{{ success }}</p>
              <ion-button (click)="save()" [disabled]="saving || settingsSaving || accountSaving || !selectedRoles.length || !changed">
                {{ saving ? 'Saving...' : 'Save roles' }}
              </ion-button>
              <ion-text color="danger" *ngIf="accountError"><p role="alert">{{ accountError }}</p></ion-text>
              <p *ngIf="accountSuccess" role="status">{{ accountSuccess }}</p>
              <p *ngIf="selfDeactivationBlocked">Administrators cannot deactivate their own account.</p>
              <p *ngIf="superAdminDeactivationBlocked">Only super administrators can deactivate a super administrator.</p>
              <ion-button fill="outline" (click)="toggleAccountStatus()" [disabled]="saving || settingsSaving || accountSaving || selfDeactivationBlocked || superAdminDeactivationBlocked">
                {{ accountSaving ? 'Updating...' : user.isActive ? 'Deactivate account' : 'Reactivate account' }}
              </ion-button>
            </section>
            <section class="role-editor" *ngIf="selected && selectedRoles.includes('IP_OFFICER')">
              <h2>IP officer assignment settings</h2>
              <p *ngIf="settingsLoading" role="status">Loading assignment settings...</p>
              <ng-container *ngIf="officerSettings as settings">
                <ion-item>
                  <ion-checkbox slot="start" [(ngModel)]="settings.isAvailable" [disabled]="settingsSaving || accountSaving"></ion-checkbox>
                  <ion-label><h3>Available for automatic assignment</h3></ion-label>
                </ion-item>
                <ion-input label="Relative capacity" labelPlacement="stacked" type="number" min="0.001" step="0.1"
                  [(ngModel)]="settings.capacity" [disabled]="settingsSaving || accountSaving"></ion-input>
                <ion-input label="Maximum active workload (optional)" labelPlacement="stacked" type="number" min="0.001" step="0.1"
                  [(ngModel)]="settings.maxActiveWorkload" [disabled]="settingsSaving || accountSaving"></ion-input>
                <ion-text color="danger" *ngIf="settingsError"><p role="alert">{{ settingsError }}</p></ion-text>
                <ion-button fill="outline" (click)="saveOfficerSettings()"
                  [disabled]="settingsSaving || accountSaving || settingsLoading || !settingsChanged || !validSettings">
                  {{ settingsSaving ? 'Saving...' : 'Save assignment settings' }}
                </ion-button>
              </ng-container>
              <ion-text color="danger" *ngIf="settingsError && !officerSettings"><p role="alert">{{ settingsError }}</p></ion-text>
            </section>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `,
  styles: [`
    .admin-page { max-width:1000px; margin:0 auto; }
    .toolbar { display:flex; align-items:end; gap:12px; }
    .toolbar ion-input { flex:1; }
    .selected { --background:var(--app-background-secondary); }
    .role-editor { border-top:1px solid var(--app-border); margin-top:20px; padding-top:16px; }
    .role-editor h2 { font-size:16px; }
    .role-editor p { color:var(--app-text-secondary); }
    .validation { color:var(--ion-color-danger) !important; }
    @media (max-width:640px) { .toolbar { flex-direction:column; align-items:stretch; } }
  `]
})
export class UserRolesComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly changeDetector = inject(ChangeDetectorRef);
  readonly roleOptions: RoleOption[] = [
    { value: 'USER', label: 'User', description: 'Create and manage permitted disclosures and applications.' },
    { value: 'MANAGER_IP', label: 'IP manager', description: 'Manage IP assessments and workflows.' },
    { value: 'IP_OFFICER', label: 'IP officer', description: 'Review disclosures assigned automatically or by an IP manager.' },
    { value: 'SENIOR_MANAGER', label: 'Senior manager', description: 'Review and sign off assessments.' },
    { value: 'PATENT_ATTORNEY', label: 'Patent attorney', description: 'Access permitted patent case workflows.' },
    { value: 'ADMIN', label: 'Administrator', description: 'Administer users, roles and portal configuration.' },
    { value: 'SUPER_ADMIN', label: 'Super administrator', description: 'Administrator access and control over super administrator assignments.' }
  ];
  users: AdminUser[] = [];
  selected: AdminUser | null = null;
  selectedRoles: AppRole[] = [];
  search = '';
  loading = false;
  saving = false;
  accountSaving = false;
  listError = '';
  saveError = '';
  accountError = '';
  accountSuccess = '';
  success = '';
  officerSettings: OfficerSettings | null = null;
  private officerSettingsBaseline: OfficerSettings | null = null;
  settingsLoading = false;
  settingsSaving = false;
  settingsError = '';

  ngOnInit(): void { this.loadUsers(); }

  loadUsers(): void {
    if (this.loading || this.saving || this.settingsSaving || this.accountSaving) return;
    this.loading = true;
    this.listError = '';
    this.api.get<AdminUser[]>('/users', { search: this.search.trim() }).subscribe({
      next: (users) => {
        this.users = users;
        this.selected = null;
        this.selectedRoles = [];
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Could not load users', error);
        this.listError = error instanceof HttpErrorResponse && error.status === 403
          ? 'Administrator access is required to manage roles.'
          : 'Could not load users. Please retry.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  select(user: AdminUser): void {
    if (this.saving || this.settingsSaving || this.accountSaving) return;
    this.selected = user;
    this.selectedRoles = [...user.roles];
    this.saveError = '';
    this.accountError = '';
    this.accountSuccess = '';
    this.success = '';
    this.officerSettings = null;
    this.officerSettingsBaseline = null;
    this.settingsLoading = false;
    this.settingsError = '';
    if (user.roles.includes('IP_OFFICER')) this.loadOfficerSettings(user.id);
  }

  get settingsChanged(): boolean {
    return !!this.officerSettings && !!this.officerSettingsBaseline
      && (this.officerSettings.isAvailable !== this.officerSettingsBaseline.isAvailable
        || Number(this.officerSettings.capacity) !== Number(this.officerSettingsBaseline.capacity)
        || (this.officerSettings.maxActiveWorkload === null ? null : Number(this.officerSettings.maxActiveWorkload))
          !== this.officerSettingsBaseline.maxActiveWorkload);
  }

  get validSettings(): boolean {
    return !!this.officerSettings && Number(this.officerSettings.capacity) > 0
      && (this.officerSettings.maxActiveWorkload === null || Number(this.officerSettings.maxActiveWorkload) > 0);
  }

  hasRole(role: AppRole): boolean { return this.selectedRoles.includes(role); }

  roleChangeBlocked(role: AppRole): boolean {
    return (role === 'SUPER_ADMIN' && !this.auth.user?.roles?.includes('SUPER_ADMIN'))
      || (role === 'ADMIN' && this.selectedRoles.includes('SUPER_ADMIN'));
  }

  setRole(role: AppRole, checked: boolean): void {
    if (this.roleChangeBlocked(role)) return;
    this.selectedRoles = checked
      ? [...new Set([...this.selectedRoles, role])]
      : this.selectedRoles.filter((value) => value !== role);
    if (checked && role === 'SUPER_ADMIN' && !this.selectedRoles.includes('ADMIN')) this.selectedRoles.push('ADMIN');
    this.saveError = '';
    this.success = '';
  }

  get changed(): boolean {
    return !!this.selected && (this.selectedRoles.length !== this.selected.roles.length
      || this.selectedRoles.some((role) => !this.selected!.roles.includes(role)));
  }

  roleSummary(roles: AppRole[]): string {
    return roles.map((role) => this.roleOptions.find((option) => option.value === role)?.label ?? role).join(', ') || 'No roles';
  }

  get selfDeactivationBlocked(): boolean {
    return !!this.selected && this.selected.isActive && this.selected.id === this.auth.user?.id;
  }

  get superAdminDeactivationBlocked(): boolean {
    return !!this.selected?.isActive && this.selected.roles.includes('SUPER_ADMIN')
      && !this.auth.user?.roles?.includes('SUPER_ADMIN');
  }

  save(): void {
    if (!this.selected || !this.selectedRoles.length || !this.changed || this.saving || this.settingsSaving || this.accountSaving) return;
    const user = this.selected;
    const roles = [...this.selectedRoles];
    this.saving = true;
    this.saveError = '';
    this.success = '';
    this.api.put<{ userId: number; roles: AppRole[] }>(`/users/${user.id}/roles`, { roles }).subscribe({
      next: (result) => {
        user.roles = [...result.roles];
        this.selectedRoles = [...result.roles];
        this.saving = false;
        if (result.roles.includes('IP_OFFICER')) this.loadOfficerSettings(user.id);
        else {
          this.officerSettings = null;
          this.officerSettingsBaseline = null;
        }
        if (this.auth.user?.id === user.id) {
          this.auth.updateSessionRoles(result.roles);
          if (!result.roles.includes('ADMIN')) void this.router.navigate(['/']);
        }
        this.success = 'Roles saved.';
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Could not save user roles', error);
        this.saveError = error instanceof HttpErrorResponse && error.status === 409 && error.error?.error?.code === 'last_super_admin'
          ? 'At least one active super administrator must remain.'
          : error instanceof HttpErrorResponse && error.status === 409
          ? 'At least one active administrator must remain.'
          : error instanceof HttpErrorResponse && error.status === 403
            ? 'Administrator access is required to change roles.'
            : 'Could not save roles. Please retry.';
        this.saving = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  toggleAccountStatus(): void {
    const user = this.selected;
    if (!user || this.accountSaving || this.saving || this.settingsSaving) return;
    if (this.selfDeactivationBlocked) {
      this.accountError = 'Administrators cannot deactivate their own account.';
      return;
    }
    if (this.superAdminDeactivationBlocked) {
      this.accountError = 'Only super administrators can deactivate a super administrator.';
      return;
    }
    this.accountSaving = true;
    this.accountError = '';
    this.accountSuccess = '';
    this.api.patch<{ user: AdminUser }>(`/users/${user.id}`, { isActive: !user.isActive }).subscribe({
      next: (result) => {
        user.isActive = result.user.isActive;
        this.accountSaving = false;
        this.accountSuccess = user.isActive ? 'Account reactivated.' : 'Account deactivated.';
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Could not update user account status', error);
        this.accountError = error instanceof HttpErrorResponse && error.status === 409 && error.error?.error?.code === 'last_super_admin'
          ? 'At least one active super administrator must remain.'
          : error instanceof HttpErrorResponse && error.status === 409
          ? 'At least one active administrator must remain.'
          : error instanceof HttpErrorResponse && error.status === 403 && error.error?.error?.code === 'self_deactivation_forbidden'
            ? 'Administrators cannot deactivate their own account.'
          : error instanceof HttpErrorResponse && error.status === 403 && error.error?.error?.code === 'super_admin_required'
            ? 'Only super administrators can deactivate a super administrator.'
          : error instanceof HttpErrorResponse && error.status === 403
            ? 'Administrator access is required to update account status.'
            : 'Could not update account status. Please retry.';
        this.accountSaving = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  private loadOfficerSettings(userId: number): void {
    this.settingsLoading = true;
    this.settingsError = '';
    this.api.get<{ settings: OfficerSettings }>(`/users/${userId}/ip-officer-settings`).subscribe({
      next: (result) => {
        if (this.selected?.id !== userId) return;
        this.officerSettings = { ...result.settings };
        this.officerSettingsBaseline = { ...result.settings };
        this.settingsLoading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Could not load IP officer assignment settings', error);
        if (this.selected?.id !== userId) return;
        this.settingsError = 'Could not load assignment settings. Please retry.';
        this.settingsLoading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  saveOfficerSettings(): void {
    const user = this.selected;
    const settings = this.officerSettings;
    if (!user || !settings || !this.validSettings || !this.settingsChanged || this.settingsSaving || this.saving || this.accountSaving) return;
    this.settingsSaving = true;
    this.settingsError = '';
    this.api.put<{ settings: OfficerSettings }>(`/users/${user.id}/ip-officer-settings`, {
      isAvailable: settings.isAvailable,
      capacity: Number(settings.capacity),
      maxActiveWorkload: settings.maxActiveWorkload === null || settings.maxActiveWorkload === undefined
        ? null : Number(settings.maxActiveWorkload)
    }).subscribe({
      next: (result) => {
        this.officerSettings = { ...result.settings };
        this.officerSettingsBaseline = { ...result.settings };
        this.settingsSaving = false;
        this.success = 'IP officer assignment settings saved.';
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Could not save IP officer assignment settings', error);
        this.settingsError = 'Could not save assignment settings. Check the values and retry.';
        this.settingsSaving = false;
        this.changeDetector.markForCheck();
      }
    });
  }
}