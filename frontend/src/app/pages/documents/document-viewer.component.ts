import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { IonicModule } from '@ionic/angular';
import { DocumentService } from '../../core/services/document.service';

@Component({
  standalone: true,
  imports: [CommonModule, IonicModule],
  template: `
    <ion-content class="ion-padding">
      <ion-card>
        <ion-card-header><ion-card-title>Document viewer</ion-card-title></ion-card-header>
        <ion-card-content>
          <ion-text color="danger" *ngIf="error">{{ error }}</ion-text>
          <iframe *ngIf="documentUrl" [src]="documentUrl" title="PDF document"
            sandbox="allow-same-origin" class="document-frame"></iframe>
        </ion-card-content>
      </ion-card>
    </ion-content>
  `,
  styles: [`.document-frame { width: 100%; height: 75vh; border: 0; }`]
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
