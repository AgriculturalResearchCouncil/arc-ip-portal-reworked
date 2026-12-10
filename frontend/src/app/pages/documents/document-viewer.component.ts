import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonText,
  IonButton
} from '@ionic/angular/standalone';
import { DocumentService } from '../../core/services/document.service';

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink, IonContent, IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle, IonCardContent, IonText, IonButton],
  template: `
    <ion-content>
      <main class="page-content viewer-page">
      <ion-card class="viewer-card">
        <ion-card-header>
          <ion-card-title>Document preview</ion-card-title>
          <ion-card-subtitle>Review the selected PDF document</ion-card-subtitle>
          <ion-button fill="outline" [routerLink]="returnUrl">Back to previous page</ion-button>
        </ion-card-header>
        <ion-card-content>
          <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
          <p *ngIf="loading" role="status">Loading document preview...</p>
          <iframe *ngIf="documentUrl" [src]="documentUrl" title="PDF document" class="document-frame"></iframe>
        </ion-card-content>
      </ion-card>
      </main>
    </ion-content>
  `,
  styles: [`
    .viewer-page { max-width:1400px; margin:0 auto; padding:24px; }
    .viewer-card { box-shadow:var(--app-shadow-sm); }
    .document-frame { display:block; width:100%; height:min(76vh,1000px); border:1px solid var(--app-border); background:#f7f9f7; }
    @media (max-width:640px) { .viewer-page { padding:16px; } .document-frame { height:70vh; } }
  `]
})
export class DocumentViewerComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly documents = inject(DocumentService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private request?: Subscription;
  private objectUrl: string | null = null;
  returnUrl = this.router.parseUrl('/documents');
  documentUrl: SafeResourceUrl | null = null;
  loading = false;
  error = '';

  ngOnInit(): void {
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    if (returnUrl?.startsWith('/') && !returnUrl.startsWith('//') && !returnUrl.includes('\\')) {
      this.returnUrl = this.router.parseUrl(returnUrl);
    }
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!Number.isInteger(id) || id < 1) {
      this.error = 'The document identifier is invalid.';
      return;
    }

    this.loading = true;
    this.request = this.documents.view(id).subscribe({
      next: (blob) => {
        if (blob.type.toLowerCase() !== 'application/pdf') {
          this.error = 'Only PDF documents can be previewed. Return to download other file types.';
        } else {
          this.objectUrl = URL.createObjectURL(blob);
          this.documentUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.objectUrl);
        }
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Document could not be opened', error);
        this.error = 'This document could not be opened.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
  }
}