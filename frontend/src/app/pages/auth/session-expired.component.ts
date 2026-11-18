import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';

@Component({
  standalone: true,
  imports: [RouterLink, IonicModule],
  template: `
    <ion-content class="ion-padding">
      <ion-card class="form-card">
        <ion-card-header>
          <ion-card-title>Session expired</ion-card-title>
          <ion-card-subtitle>Please sign in again to continue.</ion-card-subtitle>
        </ion-card-header>
        <ion-card-content>
          <ion-button expand="block" routerLink="/login">Log in again</ion-button>
        </ion-card-content>
      </ion-card>
    </ion-content>
  `
})
export class SessionExpiredComponent {}
