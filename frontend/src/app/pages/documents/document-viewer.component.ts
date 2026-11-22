import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardSubtitle,
  IonCardContent,
  IonText
} from '@ionic/angular/standalone';
import { DocumentService } from '../../core/services/document.service';

@Component({
  standalone: true,
  imports: [CommonModule, IonContent, IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle, IonCardContent, IonText],
  template: `
    <ion-content>
      <main class="page-content viewer-page">
      <ion-card class="viewer-card">
        <ion-card-header>
          <ion-card-title>Document preview</ion-card-title>
          <ion-card-subtitle>Review the selected PDF document</ion-card-subtitle>
        </ion-card-header>
        <ion-card-content>
          <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
          <iframe *ngIf="documentUrl" [src]="documentUrl" title="PDF document"
            sandbox="allow-same-origin" class="document-frame"></iframe>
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
  private readonly documents = inject(DocumentService);
  private readonly sanitizer = inject(DomSanitizer);
  private objectUrl: string | null = null;
  documentUrl: SafeResourceUrl | null = null;
  error = '';

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!Number.isInteger(id) || id < 1) {
      this.error = 'The document identifier is invalid.';
      return;
    }

    this.documents.view(id).subscribe({
      next: (blob) => {
        this.objectUrl = URL.createObjectURL(blob);
        this.documentUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.objectUrl);
      },
      error: (error: unknown) => {
        console.error('Document could not be opened', error);
        this.error = 'This document could not be opened.';
      }
    });
  }

  ngOnDestroy(): void {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
  }
}