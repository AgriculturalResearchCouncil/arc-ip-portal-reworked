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
  officerId: number | null;
  officerName: string | null;
  officerAssignmentMethod: string | null;
  officerAssignedAt: string | null;
}
interface Manager { id: number; displayName: string; email: string; }
interface Officer {
  id: number;
  displayName: string;
  isAvailable: boolean;
  capacity: number;
  activeWorkload: number;
  normalizedWorkload: number;
}
interface AssignmentHistory {
  id: number;
  previousOfficerName: string | null;
  newOfficerName: string;
  assignmentMethod: string;
  assignedAt: string;
  reassignmentReason: string | null;
}
interface ManagerHistory {
  id: number;
  action: 'disclosure.assignment.update' | 'disclosure.assignment.accept';
  occurredAt: string;
  actorName: string | null;
  managerId: number | null;
  managerName: string | null;
}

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
            <p *ngIf="loaded && automaticAssignmentEnabled">Automatic IP officer assignment is enabled. It runs after manager acceptance.</p>
            <p *ngIf="loaded && !automaticAssignmentEnabled">Automatic IP officer assignment is disabled; assign officers manually.</p>
            <p *ngIf="loading" role="status">Loading assignments…</p>
            <p *ngIf="loaded && !loading && !assignments.length">No tracked assignments yet. Only new submissions are tracked.</p>
            <div class="table-wrap data-table-container" *ngIf="loaded && assignments.length">
              <table>
                <thead><tr><th>Disclosure</th><th>Assigned manager</th><th>Acceptance</th><th>IP officer</th><th>Assign or reassign officer</th><th>Action</th></tr></thead>
                <tbody><ng-container *ngFor="let item of assignments"><tr>
                  <td><a [routerLink]="['/disclosures', item.disclosureId]">{{ item.title }}</a><small>#{{ item.disclosureId }}</small></td>
                  <td>{{ item.managerName || 'Unassigned' }}
                    <ion-select aria-label="Select IP manager" placeholder="Select manager"
                      [(ngModel)]="selectedManager[item.disclosureId]" [disabled]="busyId !== null">
                      <ion-select-option *ngFor="let manager of managers" [value]="manager.id">
                        {{ manager.displayName }} ({{ manager.email }})
                      </ion-select-option>
                    </ion-select>
                  </td>
                  <td>{{ item.acceptedAt ? 'Accepted' : 'Awaiting acceptance' }}
                    <small *ngIf="item.escalatedAt && !item.acceptedAt">Escalated to senior managers</small>
                  </td>
                  <td>{{ item.officerName || 'Unassigned' }}
                    <small *ngIf="item.officerAssignmentMethod">{{ item.officerAssignmentMethod.replace('_', ' ') }} · {{ item.officerAssignedAt | date:'mediumDate' }}</small>
                  </td>
                  <td><ion-select aria-label="Select IP officer" placeholder="Select officer"
                    [(ngModel)]="selectedOfficer[item.disclosureId]" [disabled]="busyId !== null">
                    <ion-select-option *ngFor="let officer of availableOfficers" [value]="officer.id">
                      {{ officer.displayName }} ({{ officer.activeWorkload }}/{{ officer.capacity }} workload)
                    </ion-select-option>
                  </ion-select></td>
                  <td><div class="actions">
                    <ion-button size="small" fill="outline" (click)="assignManager(item)"
                      [disabled]="busyId !== null || !selectedManager[item.disclosureId] || selectedManager[item.disclosureId] === item.managerId">Assign manager</ion-button>
                    <ion-button *ngIf="canAccept(item)" size="small" (click)="accept(item)" [disabled]="busyId !== null">Accept</ion-button>
                    <ion-button size="small" fill="outline" (click)="assignOfficer(item)"
                      [disabled]="busyId !== null || !selectedOfficer[item.disclosureId] || selectedOfficer[item.disclosureId] === item.officerId">Assign officer</ion-button>
                    <ion-button size="small" fill="clear" (click)="toggleHistory(item)">History</ion-button>
                  </div></td>
                </tr><tr *ngIf="expanded[item.disclosureId]"><td colspan="6">
                  <p *ngIf="historyLoading[item.disclosureId]" role="status">Loading assignment history...</p>
                  <div *ngIf="historyErrors[item.disclosureId]" role="alert">
                    {{ historyErrors[item.disclosureId] }}
                    <ion-button size="small" fill="clear" (click)="loadHistory(item.disclosureId)">Retry</ion-button>
                  </div>
                  <ng-container *ngIf="!historyLoading[item.disclosureId] && history[item.disclosureId]">
                    <strong>Manager assignment history</strong>
                    <p *ngIf="managerHistory[item.disclosureId]?.length === 0">No recorded manager assignment history.</p>
                    <ul *ngIf="managerHistory[item.disclosureId]?.length">
                      <li *ngFor="let entry of managerHistory[item.disclosureId]">
                        {{ entry.action === 'disclosure.assignment.accept' ? 'Manager accepted' : 'Manager assigned' }}:
                        {{ entry.managerName || (entry.managerId ? 'User #' + entry.managerId : 'Manager unavailable') }}
                        · {{ entry.occurredAt | date:'medium' }}
                        <span *ngIf="entry.actorName"> · by {{ entry.actorName }}</span>
                      </li>
                    </ul>
                    <strong>Officer assignment history</strong>
                    <p *ngIf="history[item.disclosureId].length === 0">No officer assignment history.</p>
                    <ul *ngIf="history[item.disclosureId].length">
                      <li *ngFor="let entry of history[item.disclosureId]">
                        {{ entry.assignmentMethod.replace('_', ' ') }}:
                        {{ entry.previousOfficerName || 'Unassigned' }} → {{ entry.newOfficerName }}
                        · {{ entry.assignedAt | date:'medium' }}
                        <span *ngIf="entry.reassignmentReason"> · {{ entry.reassignmentReason }}</span>
                      </li>
                    </ul>
                  </ng-container>
                </td></tr></ng-container></tbody>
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
  officers: Officer[] = [];
  selectedManager: Record<number, number | undefined> = {};
  selectedOfficer: Record<number, number | undefined> = {};
  history: Record<number, AssignmentHistory[]> = {};
  managerHistory: Record<number, ManagerHistory[]> = {};
  historyLoading: Record<number, boolean> = {};
  historyErrors: Record<number, string> = {};
  private readonly historyVersions: Record<number, number> = {};
  expanded: Record<number, boolean> = {};
  automaticAssignmentEnabled = false;
  loading = false;
  loaded = false;
  busyId: number | null = null;
  error = '';

  ngOnInit(): void { this.load(); }
  get availableOfficers(): Officer[] { return this.officers.filter((officer) => officer.isAvailable); }
  canAccept(item: Assignment): boolean {
    return !item.acceptedAt && item.managerId === this.auth.user?.id
      && !!this.auth.user?.roles.includes('MANAGER_IP');
  }
  load(): void {
    this.loading = true;
    this.loaded = false;
    this.error = '';
    this.api.get<{ assignments: Assignment[]; managers: Manager[]; officers: Officer[]; automaticAssignmentEnabled: boolean }>('/assignments').subscribe({
      next: (result) => {
        if (!result || !Array.isArray(result.assignments) || !Array.isArray(result.managers)
          || !Array.isArray(result.officers) || typeof result.automaticAssignmentEnabled !== 'boolean') {
          console.error('Assignments API returned an incompatible response');
          this.error = 'Could not load assignments: the server API may be out of date.';
          this.loading = false;
          this.changeDetector.markForCheck();
          return;
        }
        this.assignments = result.assignments;
        this.managers = result.managers;
        this.officers = result.officers;
        this.automaticAssignmentEnabled = result.automaticAssignmentEnabled;
        this.loading = false;
        this.loaded = true;
        this.refreshHistories();
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Assignments could not be loaded', error);
        this.error = 'Could not load assignments. Please retry.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }
  assignManager(item: Assignment): void {
    const managerId = this.selectedManager[item.disclosureId];
    if (!managerId || this.busyId !== null) return;
    this.mutate(item, this.api.put(`/assignments/${item.disclosureId}`, { managerId }));
  }
  assignOfficer(item: Assignment): void {
    const officerId = this.selectedOfficer[item.disclosureId];
    if (!officerId || this.busyId !== null) return;
    this.mutate(item, this.api.put(`/assignments/${item.disclosureId}/officer`, { officerId }));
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
  toggleHistory(item: Assignment): void {
    const id = item.disclosureId;
    this.expanded[id] = !this.expanded[id];
    if (!this.expanded[id] || this.history[id] || this.historyLoading[id]) return;
    this.loadHistory(id);
  }
  loadHistory(id: number): void {
    if (this.historyLoading[id]) return;
    const version = (this.historyVersions[id] ?? 0) + 1;
    this.historyVersions[id] = version;
    this.historyLoading[id] = true;
    delete this.historyErrors[id];
    this.api.get<{ history: AssignmentHistory[]; managerHistory: ManagerHistory[] }>(`/assignments/${id}/history`).subscribe({
      next: (result) => {
        if (this.historyVersions[id] !== version) return;
        if (!result || !Array.isArray(result.history) || !Array.isArray(result.managerHistory)) {
          console.error('Assignment history API returned an incompatible response');
          this.historyErrors[id] = 'Could not load assignment history: the server API may be out of date.';
          this.historyLoading[id] = false;
          this.changeDetector.markForCheck();
          return;
        }
        this.history[id] = result.history;
        this.managerHistory[id] = result.managerHistory;
        this.historyLoading[id] = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        if (this.historyVersions[id] !== version) return;
        console.error('Assignment history could not be loaded', error);
        this.historyErrors[id] = 'Could not load assignment history. Please retry.';
        this.historyLoading[id] = false;
        this.changeDetector.markForCheck();
      }
    });
  }
  private refreshHistories(): void {
    for (const key of Object.keys(this.historyVersions)) {
      const id = Number(key);
      this.historyVersions[id]++;
      this.historyLoading[id] = false;
      delete this.history[id];
      delete this.managerHistory[id];
      delete this.historyErrors[id];
      if (this.expanded[id]) this.loadHistory(id);
    }
  }
}