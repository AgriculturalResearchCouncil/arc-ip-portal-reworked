import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonItem,
  IonInput,
  IonText,
  IonButton
} from '@ionic/angular/standalone';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';

interface ApiError {
  error?: { code?: string; message?: string };
}

@Component({
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardSubtitle,
    IonCardContent,
    IonItem,
    IonInput,
    IonText,
    IonButton
  ],
  template: `
    <ion-content class="login-content">
      <div class="login-shell">
        <div class="login-brand">
          <img src="assets/images/logosmall.png" alt="ARC">
          <div>
            <h1>ARC IP Portal</h1>
            <p>Intellectual Property Management</p>
          </div>
        </div>
        <ion-card class="form-card">
          <ion-card-header>
            <ion-card-title>Sign in</ion-card-title>
            <ion-card-subtitle>Use your ARC network account</ion-card-subtitle>
          </ion-card-header>
          <ion-card-content>
            <form [formGroup]="form" (ngSubmit)="submit()">
              <ion-item>
                <ion-input label="Username" labelPlacement="stacked" autocomplete="username"
                  formControlName="username" required></ion-input>
              </ion-item>
              <ion-item>
                <ion-input label="Password" labelPlacement="stacked" type="password"
                  autocomplete="current-password" formControlName="password" required></ion-input>
              </ion-item>
              <ion-text color="danger" *ngIf="message"><p role="alert">{{ message }}</p></ion-text>
              <ion-button expand="block" type="submit" [disabled]="form.invalid || loading">
                {{ loading ? 'Signing in…' : 'Sign in' }}
              </ion-button>
            </form>
          </ion-card-content>
        </ion-card>
      </div>
    </ion-content>
  `,
  styles: [`
    :host { position:absolute; inset:0; display:flex; }
    ion-content.login-content { --padding-start: 0; --padding-end: 0; --padding-top: 0; --padding-bottom: 0; }
    .login-content { --background: linear-gradient(135deg, #eaf1eb 0%, #f8faf8 55%, #edf4ee 100%); display: flex; align-items: center; justify-content: center; }
    .login-shell { min-height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:24px; width: 100%; }
    .login-brand { display:flex; align-items:center; gap:12px; margin-bottom:18px; }
    .login-brand img { width:52px; height:52px; object-fit:contain; }
    .login-brand h1 { margin:0; color:var(--ion-color-primary); font-size:24px; }
    .login-brand p { margin:3px 0 0; color:var(--app-text-muted); font-size:13px; }
    .form-card { width:min(520px,100%); margin:0; }
  `]
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly form = this.fb.nonNullable.group({
    username: ['', Validators.required],
    password: ['', Validators.required]
  });
  loading = false;
  message = '';

  submit(): void {
    if (this.form.invalid || this.loading) return;
    this.loading = true;
    this.message = '';
    const { username, password } = this.form.getRawValue();
    this.auth.login(username, password).pipe(finalize(() => this.loading = false)).subscribe({
      next: () => {
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
        const destination = returnUrl && /^\/(?![\/\\])/.test(returnUrl) ? returnUrl : '/';
        void this.router.navigateByUrl(destination);
      },
      error: (error: unknown) => this.message = this.loginError(error)
    });
  }

  private loginError(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) return 'Unable to sign in. Please try again.';
    if (error.status === 401) return 'Invalid username or password.';
    if (error.status === 429) return 'Too many attempts. Try again later.';
    const payload = error.error as ApiError | null;
    if (error.status === 503 || payload?.error?.code === 'AUTH_UNAVAILABLE') {
      return 'Centralised authentication is unavailable. Please try again later.';
    }
    return payload?.error?.message ?? 'Unable to sign in. Please try again.';
  }
}