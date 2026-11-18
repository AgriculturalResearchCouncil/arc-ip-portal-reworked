import { Component, EventEmitter, inject, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { AssessmentService } from '../core/services/assessment.service';

@Component({
  selector: 'app-comment-box',
  standalone: true,
  imports: [FormsModule, IonicModule],
  template: `
    <ion-textarea label="Comment" labelPlacement="stacked" [(ngModel)]="comment"
      [maxlength]="4000" [autoGrow]="true"></ion-textarea>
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

  submit(): void {
    const value = this.comment.trim();
    if (!value || this.saving) return;
    this.saving = true;
    this.assessments.comment(this.assessmentId, this.windowKey, value).subscribe({
      next: () => {
        this.comment = '';
        this.saving = false;
        this.saved.emit();
      },
      error: (error: unknown) => {
        console.error('Comment could not be saved', error);
        this.saving = false;
      }
    });
  }
}
