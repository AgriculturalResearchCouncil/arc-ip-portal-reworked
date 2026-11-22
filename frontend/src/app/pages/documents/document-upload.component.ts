import { ChangeDetectorRef, Component, EventEmitter, inject, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonButton, IonSelect, IonSelectOption } from '@ionic/angular/standalone';
import { DocumentParentOption, DocumentService } from '../../core/services/document.service';
import { FileUploadComponent } from '../../shared/file-upload.component';

@Component({
  selector: 'app-document-upload',
  standalone: true,
  imports: [CommonModule, FormsModule, IonButton, IonSelect, IonSelectOption, FileUploadComponent],
  template: `
    <p>Select the disclosure, assessment or patent case to which this document belongs.</p>
    <p>The document library shows files for disclosures you created or are listed on as an inventor.</p>
    <p *ngIf="loading" role="status">Loading available records...</p>
    <div *ngIf="error" role="alert">
      {{ error }}
      <ion-button fill="clear" (click)="loadParents()">Retry</ion-button>
    </div>
    <p *ngIf="!loading && !error && !parents.length">No records are available for upload.</p>
    <ng-container *ngIf="!loading && !error && parents.length">
      <ion-select label="IP record" labelPlacement="stacked" placeholder="Select a record"
        [(ngModel)]="selectedKey" [disabled]="uploading" (ionChange)="selectParent()">
        <ion-select-option *ngFor="let parent of parents" [value]="key(parent)">
          {{ kindLabel(parent.kind) }} #{{ parent.id }} — {{ parent.label }}
        </ion-select-option>
      </ion-select>
      <p *ngIf="!selectedKey">Select an IP record before choosing a document.</p>
      <app-file-upload *ngIf="selectedKey" [endpointMetadata]="metadata"
        (fileSelected)="success = ''" (uploadingChange)="uploading = $event"
        (uploaded)="onUploaded()"></app-file-upload>
    </ng-container>
    <p *ngIf="success" role="status">{{ success }}</p>
  `
})
export class DocumentUploadComponent implements OnInit {
  private readonly documents = inject(DocumentService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  @Output() readonly uploaded = new EventEmitter<void>();
  parents: DocumentParentOption[] = [];
  selectedKey = '';
  metadata: Record<string, number> = {};
  loading = false;
  uploading = false;
  error = '';
  success = '';

  ngOnInit(): void {
    this.loadParents();
  }

  loadParents(): void {
    this.loading = true;
    this.error = '';
    this.documents.parents().subscribe({
      next: (parents) => {
        this.parents = parents;
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        console.error('Loading document records failed', error);
        this.error = 'Could not load available records. Please retry.';
        this.loading = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  key(parent: DocumentParentOption): string {
    return `${parent.kind}:${parent.id}`;
  }

  kindLabel(kind: DocumentParentOption['kind']): string {
    return { disclosure: 'Disclosure', assessment: 'Assessment', patentCase: 'Patent case' }[kind];
  }

  selectParent(): void {
    const parent = this.parents.find((item) => this.key(item) === this.selectedKey);
    this.metadata = parent ? { [`${parent.kind}Id`]: parent.id } : {};
    if (!parent) this.selectedKey = '';
    this.success = '';
  }

  onUploaded(): void {
    this.success = 'Document uploaded to the selected record.';
    this.uploaded.emit();
    this.changeDetector.markForCheck();
  }
}