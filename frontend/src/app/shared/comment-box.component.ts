import { Component, EventEmitter, inject, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { IonTextarea, IonText, IonButton } from '@ionic/angular/standalone';
import { AssessmentService } from '../core/services/assessment.service';

@Component({
  selector: 'app-comment-box',
  standalone: true,
  imports: [CommonModule, FormsModule, IonTextarea, IonText, IonButton],
  template: `
    <ion-textarea label="Comment" labelPlacement="stacked" [(ngModel)]="comment"
      [maxlength]="4000" [autoGrow]="true"></ion-textarea>
    <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
    <ion-button size="small" (click)="submit()" [disabled]="!comment.trim() || saving">Add comment</ion-button>
  `
})
export class CommentBoxComponent {
  private readonly assessments = inject(AssessmentService);
  @Input({ required: true }) assessmentId!: number;
  @Input({ required: true }) windowKey!: string;
  @Output() readonly saved = new EventEmitter<void>();
  comment = '';
  saving = false;
  error = '';

  submit(): void {
    const value = this.comment.trim();
    if (!value || this.saving) return;
    this.saving = true;
    this.error = '';
    this.assessments.comment(this.assessmentId, this.windowKey, value).subscribe({
      next: () => {
        this.comment = '';
        this.saving = false;
        this.saved.emit();
      },
      error: (error: unknown) => {
        console.error('Comment could not be saved', error);
        this.saving = false;
        this.error = 'Could not save your comment. Please retry.';
      }
    });
  }
}