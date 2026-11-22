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
            <ion-card-subtitle>Only administrators can change roles. Changes are audited.</ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <div class="toolbar">
              <ion-input label="Find a user" labelPlacement="stacked" placeholder="Name or email"
                [(ngModel)]="search" (keyup.enter)="loadUsers()" [disabled]="loading || saving"></ion-input>
              <ion-button fill="outline" (click)="loadUsers()" [disabled]="loading || saving">Search</ion-button>
            </div>
            <p *ngIf="loading" role="status">Loading users...</p>
            <ion-text color="danger" *ngIf="listError"><p role="alert">{{ listError }}</p></ion-text>
            <p *ngIf="!loading && !listError && !users.length">No users found.</p>
            <ion-list *ngIf="!loading && users.length">
              <ion-item *ngFor="let user of users" button detail="false" (click)="select(user)" [disabled]="saving"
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
                <ion-checkbox slot="start" [checked]="hasRole(option.value)" [disabled]="saving"
                  (ionChange)="setRole(option.value, $event.detail.checked)" [attr.aria-label]="option.label"></ion-checkbox>
                <ion-label><h3>{{ option.label }}</h3><p>{{ option.description }}</p></ion-label>
              </ion-item>
              <p *ngIf="!selectedRoles.length" class="validation">Select at least one role before saving.</p>
              <ion-text color="danger" *ngIf="saveError"><p role="alert">{{ saveError }}</p></ion-text>
              <p *ngIf="success" role="status">{{ success }}</p>
              <ion-button (click)="save()" [disabled]="saving || !selectedRoles.length || !changed">
                {{ saving ? 'Saving...' : 'Save roles' }}
              </ion-button>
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
    { value: 'SENIOR_MANAGER', label: 'Senior manager', description: 'Review and sign off assessments.' },
    { value: 'PATENT_ATTORNEY', label: 'Patent attorney', description: 'Access permitted patent case workflows.' },
    { value: 'ADMIN', label: 'Administrator', description: 'Administer users, roles and portal configuration.' }
  ];
  users: AdminUser[] = [];
  selected: AdminUser | null = null;
  selectedRoles: AppRole[] = [];
  search = '';
  loading = false;
  saving = false;
  listError = '';
  saveError = '';
  success = '';

  ngOnInit(): void { this.loadUsers(); }

  loadUsers(): void {
    if (this.loading || this.saving) return;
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
    if (this.saving) return;
    this.selected = user;
    this.selectedRoles = [...user.roles];
    this.saveError = '';
    this.success = '';
  }

  hasRole(role: AppRole): boolean { return this.selectedRoles.includes(role); }

  setRole(role: AppRole, checked: boolean): void {
    this.selectedRoles = checked
      ? [...new Set([...this.selectedRoles, role])]
      : this.selectedRoles.filter((value) => value !== role);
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

  save(): void {
    if (!this.selected || !this.selectedRoles.length || !this.changed || this.saving) return;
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
        if (this.auth.user?.id === user.id) {
          this.auth.updateSessionRoles(result.roles);
          if (!result.roles.includes('ADMIN')) void this.router.navigate(['/']);
        }
        this.success = 'Roles saved.';
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Could not save user roles', error);
        this.saveError = error instanceof HttpErrorResponse && error.status === 409
          ? 'At least one active administrator must remain.'
          : error instanceof HttpErrorResponse && error.status === 403
            ? 'Administrator access is required to change roles.'
            : 'Could not save roles. Please retry.';
        this.saving = false;
        this.changeDetector.markForCheck();
      }
    });
  }
}