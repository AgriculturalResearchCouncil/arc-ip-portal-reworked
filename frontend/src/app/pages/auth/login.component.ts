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
  IonButton,
  IonIcon
} from '@ionic/angular/standalone';
import {
  personOutline, keyOutline, shieldCheckmarkOutline, personAddOutline,
  mailOutline, callOutline, locationOutline, chevronDownOutline
} from 'ionicons/icons';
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
    IonButton,
    IonIcon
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
            <ion-card-subtitle>Use your ARC network account. You must be connected to the ARC network or ARC mobile network.</ion-card-subtitle>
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
            <section class="login-instructions" aria-label="Login information">
              <details class="instructions-panel">
                <summary>
                  <span>How to Log In</span>
                  <ion-icon [icon]="icons.chevronDownOutline" aria-hidden="true"></ion-icon>
                </summary>
                <ul class="instruction-list">
                  <li>
                    <ion-icon [icon]="icons.personOutline" aria-hidden="true"></ion-icon>
                    <span><strong>Username:</strong> Use your ARC network username (e.g., <code>doej</code> for John Doe, whose email is <code>doej&#64;arc.agric.za</code>).</span>
                  </li>
                  <li>
                    <ion-icon [icon]="icons.keyOutline" aria-hidden="true"></ion-icon>
                    <span><strong>Password:</strong> Use your existing ARC network password.</span>
                  </li>
                  <li>
                    <ion-icon [icon]="icons.shieldCheckmarkOutline" aria-hidden="true"></ion-icon>
                    <span><strong>Default Role:</strong> All users are assigned the <strong>User</strong> role by default.</span>
                  </li>
                  <li>
                    <ion-icon [icon]="icons.personAddOutline" aria-hidden="true"></ion-icon>
                    <span><strong>Additional Permissions:</strong> For a higher-level role or additional permissions, contact the Administrator.</span>
                  </li>
                </ul>
              </details>
            </section>
          </ion-card-content>
        </ion-card>
        <div class="help-sections">
          <details class="help-section">
            <summary>
              <span>Primary Contacts</span>
              <ion-icon [icon]="icons.chevronDownOutline" aria-hidden="true"></ion-icon>
            </summary>
            <div class="help-content contacts">
              <div class="contact">
                <strong>IP Manager</strong>
                <span>Dr Keoagile William Modisakeng</span>
                <a href="mailto:modisakengkw@arc.agric.za"><ion-icon [icon]="icons.mailOutline" aria-hidden="true"></ion-icon>modisakengkw&#64;arc.agric.za</a>
              </div>
              <div class="contact lead-contact">
                <strong>Administrator <small>Role upgrades</small></strong>
                <span>Zibusiso Ncube</span>
                <a href="mailto:ncubez@arc.agric.za"><ion-icon [icon]="icons.mailOutline" aria-hidden="true"></ion-icon>ncubez&#64;arc.agric.za</a>
              </div>
              <div class="contact">
                <strong>ICT Manager</strong>
                <span>Matodzi Phaswana</span>
                <a href="mailto:phaswanam@arc.agric.za"><ion-icon [icon]="icons.mailOutline" aria-hidden="true"></ion-icon>phaswanam&#64;arc.agric.za</a>
              </div>
            </div>
          </details>
          <details class="help-section">
            <summary>
              <span>Support</span>
              <ion-icon [icon]="icons.chevronDownOutline" aria-hidden="true"></ion-icon>
            </summary>
            <div class="help-content support-details">
              <div><ion-icon [icon]="icons.mailOutline" aria-hidden="true"></ion-icon><span><strong>Email:</strong> <a href="mailto:enquiry@arc.agric.za">enquiry&#64;arc.agric.za</a></span></div>
              <div><ion-icon [icon]="icons.callOutline" aria-hidden="true"></ion-icon><span><strong>Phone:</strong> <a href="tel:+27124279700">+27 (0)12 427 9700</a></span></div>
              <div><ion-icon [icon]="icons.locationOutline" aria-hidden="true"></ion-icon><span><strong>Physical Address:</strong> 1134 Park Street, Hatfield, Pretoria</span></div>
              <div><ion-icon [icon]="icons.locationOutline" aria-hidden="true"></ion-icon><span><strong>Postal Address:</strong> PO Box 8783, Pretoria, 0001</span></div>
            </div>
          </details>
        </div>
      </div>
    </ion-content>
  `,
  styles: [`
    :host { position:absolute; inset:0; display:flex; }
    ion-content.login-content { --padding-start: 0; --padding-end: 0; --padding-top: 0; --padding-bottom: 0; }
    .login-content { --background: linear-gradient(135deg, #eaf1eb 0%, #f8faf8 55%, #edf4ee 100%); display: flex; align-items: center; justify-content: center; }
    .login-shell { box-sizing:border-box; min-height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:24px; width:100%; }
    .login-brand { display:flex; align-items:center; gap:12px; margin-bottom:18px; }
    .login-brand img { width:52px; height:52px; object-fit:contain; }
    .login-brand h1 { margin:0; color:var(--ion-color-primary); font-size:24px; }
    .login-brand p { margin:3px 0 0; color:var(--app-text-muted); font-size:13px; }
    .form-card { width:min(520px,100%); margin:0; }
    .login-instructions { margin-top:24px; padding-top:20px; border-top:1px solid var(--app-border-light); color:var(--app-text); font-size:13px; line-height:1.5; }
    .instruction-list { display:grid; gap:10px; margin:0; padding:0 0 4px; list-style:none; }
    .instruction-list li, .support-details > div { display:flex; align-items:flex-start; gap:10px; }
    .instruction-list ion-icon, .support-details ion-icon { flex:none; margin-top:2px; color:var(--ion-color-primary); font-size:17px; }
    .help-sections { width:min(520px,100%); display:grid; gap:8px; margin-top:12px; }
    .help-section { border:1px solid var(--app-border); background:var(--app-surface); box-shadow:var(--app-shadow-sm); }
    .help-section summary, .instructions-panel summary { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:14px 18px; color:var(--app-text); font-size:14px; font-weight:650; cursor:pointer; list-style:none; }
    .instructions-panel summary { padding:8px 0 12px; }
    .help-section summary::-webkit-details-marker, .instructions-panel summary::-webkit-details-marker { display:none; }
    .help-section summary:focus-visible, .instructions-panel summary:focus-visible { outline:2px solid var(--ion-color-primary); outline-offset:-3px; }
    .help-section summary ion-icon, .instructions-panel summary ion-icon { flex:none; color:var(--ion-color-primary); transition:transform 150ms ease; }
    .help-section[open] summary ion-icon, .instructions-panel[open] summary ion-icon { transform:rotate(180deg); }
    .help-content { padding:0 18px 16px; color:var(--app-text); font-size:13px; line-height:1.5; }
    .contacts, .support-details { display:grid; gap:12px; }
    .contact { display:grid; gap:2px; overflow-wrap:anywhere; }
    .contact a { display:flex; align-items:center; gap:6px; }
    .lead-contact { padding:10px; background:#edf6ef; }
    .lead-contact small { color:var(--ion-color-primary); font-size:11px; }
    .help-content a { color:var(--ion-color-primary); overflow-wrap:anywhere; }
    @media (max-width:480px) { .login-shell { padding:16px; } ion-card-content { padding:18px; } }
  `]
})
export class LoginComponent {
  readonly icons = {
    personOutline, keyOutline, shieldCheckmarkOutline, personAddOutline,
    mailOutline, callOutline, locationOutline, chevronDownOutline
  };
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