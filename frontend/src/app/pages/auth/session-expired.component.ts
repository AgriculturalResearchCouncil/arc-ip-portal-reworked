import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonIcon,
  IonButton
} from '@ionic/angular/standalone';

@Component({
  standalone: true,
  imports: [RouterLink, IonContent, IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle, IonCardContent, IonIcon, IonButton],
  template: `
    <ion-content class="ion-padding">
      <ion-card class="form-card">
        <ion-card-header>
          <ion-icon name="time-outline" aria-hidden="true"></ion-icon>
          <ion-card-title>Session expired</ion-card-title>
          <ion-card-subtitle>Please sign in again to continue.</ion-card-subtitle>
        </ion-card-header>
        <ion-card-content>
          <ion-button expand="block" routerLink="/login">Log in again</ion-button>
        </ion-card-content>
      </ion-card>
    </ion-content>
  `,
  styles: [`
    :host { position:absolute; inset:0; display:flex; }
    ion-card { box-shadow:var(--app-shadow-md); }
    ion-card-header { text-align:center; }
    ion-card-header ion-icon { display:block; margin:0 auto 12px; color:var(--ion-color-primary); font-size:32px; }
    ion-card-title { margin-bottom:6px; }
  `]
})
export class SessionExpiredComponent {}