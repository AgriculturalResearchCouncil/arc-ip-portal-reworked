import { Component, EventEmitter, inject, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { DocumentService } from '../core/services/document.service';

@Component({
  selector: 'app-file-upload',
  standalone: true,
  imports: [CommonModule, FormsModule, IonicModule],
  template: `
    <ion-item>
      <ion-label position="stacked">Choose a document</ion-label>
      <input type="file" [attr.accept]="accept" (change)="select($event)">
    </ion-item>
    <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
    <ion-textarea *ngIf="showAdditionalFields" label="Additional fields (JSON)" labelPlacement="stacked"
      [(ngModel)]="additionalFieldsText" placeholder='{"summary":"...","responseDueAt":"YYYY-MM-DD"}'>
    </ion-textarea>
    <ion-button *ngIf="file" (click)="upload()" [disabled]="uploading">
      {{ uploading ? 'Uploading…' : 'Upload ' + file.name }}
    </ion-button>
  `
})
export class FileUploadComponent {
  private readonly documents = inject(DocumentService);
  @Input() endpointMetadata: Record<string, string | number> = {};
  @Input() uploadPath = '/documents';
  @Input() showAdditionalFields = false;
  @Input() allowedMimeTypes: string[] = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ];
  @Input() accept = '.pdf,.doc,.docx';
  @Output() readonly uploaded = new EventEmitter<unknown>();
  file: File | null = null;
  error = '';
  uploading = false;
  additionalFieldsText = '{}';

  select(event: Event): void {
    this.error = '';
    const input = event.target as HTMLInputElement;
    const selected = input.files?.[0] ?? null;
    if (!selected) return;
    if (selected.size > 25 * 1024 * 1024) {
      this.file = null;
      this.error = 'Files must be 25 MB or smaller.';
      return;
    }
    if (!this.allowedMimeTypes.includes(selected.type)) {
      this.file = null;
      this.error = 'Choose a PDF or Word document.';
      return;
    }
    this.file = selected;
  }

  upload(): void {
    if (!this.file || this.uploading) return;
    let metadata = this.endpointMetadata;
    try {
      const additional = JSON.parse(this.additionalFieldsText) as unknown;
      if (!additional || typeof additional !== 'object' || Array.isArray(additional)) {
        this.error = 'Additional fields must be a JSON object.';
        return;
      }
      const values = Object.entries(additional);
      if (values.some(([, value]) => !['string', 'number', 'boolean'].includes(typeof value))) {
        this.error = 'Additional field values must be strings, numbers, or booleans.';
        return;
      }
      metadata = {
        ...metadata,
        ...Object.fromEntries(values.map(([key, value]) => [key, String(value)]))
      };
    } catch {
      this.error = 'Additional fields must be valid JSON.';
      return;
    }

    this.uploading = true;
    this.documents.upload(this.file, metadata, this.uploadPath).subscribe({
      next: (result) => {
        this.uploading = false;
        this.uploaded.emit(result);
        this.file = null;
      },
      error: (error: unknown) => {
        console.error('Document upload failed', error);
        this.error = 'Upload failed. Please try again.';
        this.uploading = false;
      }
    });
  }
}
