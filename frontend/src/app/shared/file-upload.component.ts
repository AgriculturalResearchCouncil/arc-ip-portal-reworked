import { ChangeDetectorRef, Component, ElementRef, EventEmitter, inject, Input, Output, ViewChild } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonText, IonTextarea, IonInput, IonButton } from '@ionic/angular/standalone';
import { DocumentService } from '../core/services/document.service';

@Component({
  selector: 'app-file-upload',
  standalone: true,
  imports: [CommonModule, FormsModule, IonText, IonTextarea, IonInput, IonButton],
  template: `
    <div class="upload-fields">
      <label class="file-input-label">
        Choose a document
        <input #fileInput type="file" [attr.accept]="accept" [disabled]="uploading || disabled" (change)="select($event)">
      </label>
    </div>
    <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
    <ion-textarea label="Document description (optional)" labelPlacement="stacked"
      [(ngModel)]="description" (ngModelChange)="descriptionChange.emit($event)" [maxlength]="2000" [disabled]="uploading || disabled" [autoGrow]="true"
      placeholder="Describe this document and its purpose"></ion-textarea>
    <ng-container *ngIf="isOfficeAction">
      <ion-input type="date" label="Response due date" labelPlacement="stacked" [(ngModel)]="dueDate"></ion-input>
      <ion-textarea label="Office action description" labelPlacement="stacked"
        [(ngModel)]="officeActionDescription" [autoGrow]="true"></ion-textarea>
    </ng-container>
    <div class="upload-footer">
      <span *ngIf="file" class="selected-file">{{ file.name }} · {{ formatFileSize(file.size) }}</span>
      <ion-button *ngIf="file && !deferred" (click)="upload()" [disabled]="uploading || disabled">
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
  private readonly changeDetector = inject(ChangeDetectorRef);
  @ViewChild('fileInput') private fileInput?: ElementRef<HTMLInputElement>;
  @Input() endpointMetadata: Record<string, string | number> = {};
  @Input() uploadPath = '/documents';
  @Input() allowedMimeTypes: string[] = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ];
  @Input() accept = '.pdf,.doc,.docx';
  @Input() deferred = false;
  @Input() disabled = false;
  @Output() readonly uploaded = new EventEmitter<unknown>();
  @Output() readonly uploadingChange = new EventEmitter<boolean>();
  @Output() readonly fileSelected = new EventEmitter<void>();
  @Output() readonly selectionChange = new EventEmitter<{ file: File | null; error: string }>();
  @Output() readonly descriptionChange = new EventEmitter<string>();
  file: File | null = null;
  error = '';
  uploading = false;
  dueDate = '';
  officeActionDescription = '';
  description = '';

  get isOfficeAction(): boolean {
    return /\/cases\/\d+\/office-actions$/.test(this.uploadPath);
  }

  select(event: Event): void {
    this.error = '';
    this.fileSelected.emit();
    const input = event.target as HTMLInputElement;
    const selected = input.files?.[0] ?? null;
    this.file = null;
    if (!selected) {
      this.selectionChange.emit({ file: null, error: '' });
      return;
    }
    if (selected.size > 25 * 1024 * 1024) {
      this.error = 'Files must be 25 MB or smaller.';
      this.selectionChange.emit({ file: null, error: this.error });
      return;
    }
    if (!this.allowedMimeTypes.includes(selected.type)) {
      this.error = this.allowedMimeTypes.includes('image/png') || this.allowedMimeTypes.includes('image/jpeg')
        ? 'Choose a PDF, Word document, PNG or JPEG image.'
        : 'Choose a PDF or Word document.';
      this.selectionChange.emit({ file: null, error: this.error });
      return;
    }
    this.file = selected;
    this.selectionChange.emit({ file: selected, error: '' });
  }

  upload(): void {
    if (!this.file || this.uploading || this.deferred || this.disabled) return;
    this.error = '';
    if (this.isOfficeAction && (!this.dueDate || !this.officeActionDescription.trim())) {
      this.error = 'Enter the response due date and office action description.';
      return;
    }
    const metadata = {
      ...this.endpointMetadata,
      documentDescription: this.description.trim(),
      ...(this.isOfficeAction ? { dueDate: this.dueDate, description: this.officeActionDescription.trim() } : {})
    };

    this.uploading = true;
    this.uploadingChange.emit(true);
    this.documents.upload(this.file, metadata, this.uploadPath).subscribe({
      next: (result) => {
        this.uploading = false;
        this.uploadingChange.emit(false);
        this.file = null;
        this.description = '';
        this.dueDate = '';
        this.officeActionDescription = '';
        if (this.fileInput) this.fileInput.nativeElement.value = '';
        this.uploaded.emit(result);
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Document upload failed', error);
        this.error = error instanceof HttpErrorResponse && error.status === 404
          ? 'The selected record is no longer available or you no longer have access to it. Select another record.'
          : 'Upload failed. Please check the document and try again.';
        this.uploading = false;
        this.uploadingChange.emit(false);
        this.changeDetector.markForCheck();
      }
    });
  }

  private formatFileSize(size: number): string {
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }
}