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
    <div class="upload-fields">
      <label class="file-input-label">
        Choose a document
        <input type="file" [attr.accept]="accept" (change)="select($event)">
      </label>
    </div>
    <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
    <ion-textarea *ngIf="showAdditionalFields" label="Additional fields (JSON)" labelPlacement="stacked"
      [(ngModel)]="additionalFieldsText" placeholder='{"summary":"...","responseDueAt":"YYYY-MM-DD"}'>
    </ion-textarea>
    <div class="upload-footer">
      <span *ngIf="file" class="selected-file">{{ file.name }} · {{ formatFileSize(file.size) }}</span>
      <ion-button *ngIf="file" (click)="upload()" [disabled]="uploading">
        {{ uploading ? 'Uploading…' : 'Upload document' }}
      </ion-button>
    </div>
  `,
  styles: [`
    :host { display:block; }
    .upload-fields { display:flex; align-items:center; justify-content:space-between; gap:16px; min-height:56px; padding:12px 14px; border:1px dashed var(--app-border); background:#fff; }
    .file-input-label { display:flex; align-items:center; justify-content:space-between; gap:16px; width:100%; color:var(--app-text); font-size:13px; font-weight:600; }
    input[type=file] { max-width:100%; color:var(--app-text-secondary); font-size:12px; }
    input[type=file]::file-selector-button { margin-right:12px; padding:8px 12px; border:1px solid var(--app-border); background:var(--app-background-secondary); color:var(--app-text); font:inherit; cursor:pointer; }
    .upload-footer { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-top:12px; }
    .selected-file { overflow:hidden; color:var(--app-text-secondary); font-size:12px; text-overflow:ellipsis; white-space:nowrap; }
    .upload-footer ion-button { flex:none; margin:0; }
    @media (max-width:640px) { .upload-fields { align-items:flex-start; flex-direction:column; } .file-input-label { align-items:flex-start; flex-direction:column; } .upload-footer { align-items:flex-start; flex-direction:column; } .upload-footer ion-button { align-self:flex-end; } }
  `]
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

  private formatFileSize(size: number): string {
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }
}
