import { Component, EventEmitter, inject, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  IonGrid,
  IonRow,
  IonCol,
  IonText,
  IonSearchbar,
  IonList,
  IonItem,
  IonLabel,
  IonButton
} from '@ionic/angular/standalone';
import { Country, CountryService } from '../core/services/country.service';

@Component({
  selector: 'app-country-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, IonGrid, IonRow, IonCol, IonText, IonSearchbar, IonList, IonItem, IonLabel, IonButton],
  template: `
    <ion-grid>
      <ion-row *ngIf="error"><ion-col><ion-text color="danger">{{ error }}</ion-text></ion-col></ion-row>
      <ion-row>
        <ion-col size="12" size-md="5">
          <ion-searchbar [(ngModel)]="search" placeholder="Search countries"></ion-searchbar>
          <ion-list>
            <ion-item *ngFor="let country of available">
              <ion-label>{{ country.name }}</ion-label>
              <ion-button slot="end" fill="clear" (click)="add(country)" [attr.aria-label]="'Select ' + country.name">Add →</ion-button>
            </ion-item>
          </ion-list>
        </ion-col>
        <ion-col size="12" size-md="2" class="arrows">Available → Selected</ion-col>
        <ion-col size="12" size-md="5">
          <ion-list>
            <ion-item *ngFor="let country of selected">
              <ion-button slot="start" fill="clear" (click)="remove(country)" [attr.aria-label]="'Remove ' + country.name">← Remove</ion-button>
              <ion-label>{{ country.name }}</ion-label>
            </ion-item>
          </ion-list>
        </ion-col>
      </ion-row>
    </ion-grid>
  `,
  styles: [`.arrows { display: flex; align-items: center; justify-content: center; color: var(--ion-color-medium); }`]
})
export class CountryPickerComponent implements OnInit {
  private readonly countryService = inject(CountryService);
  @Input() selectedIds: number[] = [];
  @Output() readonly selectedIdsChange = new EventEmitter<number[]>();
  countries: Country[] = [];
  search = '';
  error = '';

  get selected(): Country[] {
    return this.countries.filter((country) => this.selectedIds.includes(country.id));
  }

  get available(): Country[] {
    const search = this.search.trim().toLocaleLowerCase();
    return this.countries.filter((country) =>
      !this.selectedIds.includes(country.id)
      && (!search || country.name.toLocaleLowerCase().includes(search)
        || country.isoCode.toLocaleLowerCase().includes(search))
    );
  }

  ngOnInit(): void {
    this.countryService.list().subscribe({
      next: (countries) => this.countries = countries,
      error: (error: unknown) => {
        console.error('Country list could not be loaded', error);
        this.error = 'Could not load countries.';
      }
    });
  }

  add(country: Country): void {
    this.update([...this.selectedIds, country.id]);
  }

  remove(country: Country): void {
    this.update(this.selectedIds.filter((id) => id !== country.id));
  }

  private update(ids: number[]): void {
    this.selectedIds = ids;
    this.selectedIdsChange.emit(ids);
  }
}