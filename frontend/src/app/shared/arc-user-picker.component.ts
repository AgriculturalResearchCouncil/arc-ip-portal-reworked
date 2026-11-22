import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, EventEmitter, Input, OnDestroy, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonItem, IonInput, IonNote, IonText, IonList, IonLabel } from '@ionic/angular/standalone';
import { Subject, of, timer } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { ApiService } from '../core/api/api.service';

export interface DirectoryUser {
  username: string;
  name: string;
  email?: string | null;
  department?: string | null;
}

@Component({
  selector: 'app-arc-user-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, IonItem, IonInput, IonNote, IonText, IonList, IonLabel],
  template: `
    <ion-item><ion-input [label]="label" labelPlacement="stacked" [ngModel]="value"
      (ngModelChange)="onInput($event)" autocomplete="off"></ion-input></ion-item>
    <ion-note *ngIf="loading">Searching ARC directory…</ion-note>
    <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
    <ion-note *ngIf="truncated">More results are available; refine your search.</ion-note>
    <ion-list *ngIf="results.length">
      <ion-item button *ngFor="let user of results" (click)="select(user)">
        <ion-label>{{ user.name }} ({{ user.username }})<p>{{ user.email }} {{ user.department }}</p></ion-label>
      </ion-item>
    </ion-list>
  `
})
export class ArcUserPickerComponent implements OnDestroy {
  @Input() label = 'Name';
  @Input() value = '';
  @Output() readonly valueChange = new EventEmitter<string>();
  @Output() readonly selected = new EventEmitter<DirectoryUser | null>();
  private readonly api = inject(ApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly terms = new Subject<string>();
  results: DirectoryUser[] = [];
  loading = false;
  error = '';
  truncated = false;
  private readonly subscription = this.terms.pipe(
    switchMap((search) => {
      if (search.length < 2) return of({ users: [] as DirectoryUser[], truncated: false, error: '' });
      if (search.length > 100) return of({ users: [] as DirectoryUser[], truncated: false, error: 'Search terms must be at most 100 characters.' });
      this.loading = true;
      this.changeDetector.markForCheck();
      return timer(350).pipe(switchMap(() => this.api.get<{ users: DirectoryUser[]; truncated: boolean }>('/users/directory/search', { search })),
        map((response) => ({ ...response, error: '' })),
        catchError((error: unknown) => {
          console.error('ARC directory search failed', error);
          return of({ users: [] as DirectoryUser[], truncated: false, error: 'Could not search ARC users. Try again or enter a manual name.' });
        })
      );
    })
  ).subscribe((response) => {
    this.results = response.users;
    this.truncated = response.truncated;
    this.error = response.error;
    this.loading = false;
    this.changeDetector.markForCheck();
  });

  onInput(value: string | null): void {
    this.value = value ?? '';
    this.valueChange.emit(this.value);
    this.selected.emit(null);
    this.results = [];
    this.error = '';
    this.truncated = false;
    this.terms.next(this.value.trim());
  }

  select(user: DirectoryUser): void {
    this.terms.next('');
    this.value = user.name;
    this.valueChange.emit(user.name);
    this.selected.emit(user);
    this.results = [];
    this.truncated = false;
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
    this.terms.complete();
  }
}