import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonButton,
  IonText,
  IonSelect,
  IonSelectOption
} from '@ionic/angular/standalone';
import { ApiService } from '../../core/api/api.service';
import { AuthService } from '../../core/auth/auth.service';

interface Assignment {
  disclosureId: number;
  title: string;
  status: string;
  managerId: number | null;
  managerName: string | null;
  acceptedAt: string | null;
  nextReminderAt: string;
  escalatedAt: string | null;
}
interface Manager { id: number; displayName: string; email: string; }

@Component({
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardSubtitle,
    IonCardContent,
    IonButton,
    IonText,
    IonSelect,
    IonSelectOption
  ],
  template: `
    <ion-content>
      <main class="page-content">
        <ion-card>
          <ion-card-header class="page-card-header">
            <div class="page-card-heading"><ion-card-title>Disclosure assignments</ion-card-title>
              <ion-card-subtitle>Assign an IP manager and track acceptance</ion-card-subtitle></div>
            <ion-button fill="outline" (click)="load()" [disabled]="loading || busyId !== null">Refresh</ion-button>
          </ion-card-header>
          <ion-card-content>
            <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
            <p *ngIf="loading" role="status">Loading assignments…</p>
            <p *ngIf="loaded && !loading && !assignments.length">No tracked assignments yet. Only new submissions are tracked.</p>
            <div class="table-wrap data-table-container" *ngIf="assignments.length">
              <table>
                <thead><tr><th>Disclosure</th><th>Assigned manager</th><th>Acceptance</th><th>Assign or reassign</th><th>Action</th></tr></thead>
                <tbody><tr *ngFor="let item of assignments">
                  <td><a [routerLink]="['/disclosures', item.disclosureId]">{{ item.title }}</a><small>#{{ item.disclosureId }}</small></td>
                  <td>{{ item.managerName || 'Unassigned' }}</td>
                  <td>{{ item.acceptedAt ? 'Accepted' : 'Awaiting acceptance' }}
                    <small *ngIf="item.escalatedAt && !item.acceptedAt">Escalated to senior managers</small>
                  </td>
                  <td><ion-select aria-label="Select IP manager" placeholder="Select manager"
                    [(ngModel)]="selected[item.disclosureId]" [disabled]="busyId !== null">
                    <ion-select-option *ngFor="let manager of managers" [value]="manager.id">{{ manager.displayName }} ({{ manager.email }})</ion-select-option>
                  </ion-select></td>
                  <td><div class="actions">
                    <ion-button size="small" fill="outline" (click)="assign(item)"
                      [disabled]="busyId !== null || !selected[item.disclosureId] || selected[item.disclosureId] === item.managerId">Assign</ion-button>
                    <ion-button *ngIf="canAccept(item)" size="small" (click)="accept(item)" [disabled]="busyId !== null">Accept</ion-button>
                  </div></td>
                </tr></tbody>
              </table>
            </div>
          </ion-card-content>
        </ion-card>
      </main>
    </ion-content>
  `,
  styles: [`
    .table-wrap { overflow-x:auto; }
    table { width:100%; border-collapse:collapse; text-align:left; font-size:13px; }
    th,td { padding:14px 16px; border-bottom:1px solid var(--app-border-light); vertical-align:middle; }
    th { background:var(--app-background-secondary); color:var(--app-text-secondary); }
    small { display:block; margin-top:4px; color:var(--app-text-muted); }
    ion-select { min-width:180px; }
    .actions { display:flex; flex-wrap:wrap; gap:6px; }
  `]
})
export class AssignmentListComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  assignments: Assignment[] = [];
  managers: Manager[] = [];
  selected: Record<number, number | undefined> = {};
  loading = false;
  loaded = false;
  busyId: number | null = null;
  error = '';

  ngOnInit(): void { this.load(); }
  canAccept(item: Assignment): boolean {
    return !item.acceptedAt && item.managerId === this.auth.user?.id
      && !!this.auth.user?.roles.includes('MANAGER_IP');
  }
  load(): void {
    this.loading = true;
    this.error = '';
    this.api.get<{ assignments: Assignment[]; managers: Manager[] }>('/assignments').subscribe({
      next: (result) => {
        this.assignments = result.assignments;
        this.managers = result.managers;
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Assignments could not be loaded', error);
        this.error = 'Could not load assignments. Please retry.';
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
      }
    });
  }
  assign(item: Assignment): void {
    const managerId = this.selected[item.disclosureId];
    if (!managerId || this.busyId !== null) return;
    this.mutate(item, this.api.put(`/assignments/${item.disclosureId}`, { managerId }));
  }
  accept(item: Assignment): void {
    if (!this.canAccept(item) || this.busyId !== null) return;
    this.mutate(item, this.api.post(`/assignments/${item.disclosureId}/accept`, {}));
  }
  private mutate(item: Assignment, request: import('rxjs').Observable<unknown>): void {
    this.busyId = item.disclosureId;
    this.error = '';
    request.subscribe({
      next: () => { this.busyId = null; this.load(); },
      error: (error: unknown) => {
        console.error('Assignment could not be updated', error);
        this.error = 'Could not update the assignment. Refresh and try again.';
        this.busyId = null;
        this.changeDetector.markForCheck();
      }
    });
  }
}