import { Component, EventEmitter, inject, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardContent,
  IonText,
  IonButton,
  IonList,
  IonItem,
  IonLabel
} from '@ionic/angular/standalone';
import { ApiService } from '../core/api/api.service';
import { CommentBoxComponent } from './comment-box.component';

interface AssessmentComment {
  id: number;
  comment: string;
  commentedBy?: string;
  createdAt: string;
}

export const commentWindowLabels: Record<string, string> = {
  ASSESSMENT_SUMMARY: 'Assessment summary',
  PROTECTION_MECHANISM: 'Protection mechanism',
  PBR_PRIOR_VARIETY: 'Prior-variety review',
  PBR_OVERVIEW: 'Variety overview',
  PBR_INNOVATION: 'Innovation and novelty',
  PBR_COMMERCIAL: 'Commercial potential',
  PBR_ALIGNMENT: 'Strategic alignment',
  PBR_OWNERSHIP: 'Ownership',
  PBR_COLLABORATORS: 'Collaborators and third-party rights',
  PBR_AGREEMENTS: 'Funding and agreements',
  PATENT_PRIORART_SUMMARY: 'Prior-art summary',
  PATENT_FILING_RECOMMENDATION: 'Filing recommendation',
  PATENT_OA_SUMMARY: 'Office-action summary'
};

@Component({
  selector: 'app-window-commenter',
  standalone: true,
  imports: [
    CommonModule,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonText,
    IonButton,
    IonList,
    IonItem,
    IonLabel,
    CommentBoxComponent
  ],
  template: `
    <ion-card>
      <ion-card-header><ion-card-title>{{ label }} comments</ion-card-title></ion-card-header>
      <ion-card-content>
        <p *ngIf="loading" role="status">Loading comments…</p>
        <ion-text color="danger" *ngIf="error"><p role="alert">{{ error }}</p></ion-text>
        <ion-button *ngIf="error" fill="clear" size="small" (click)="load()">Retry</ion-button>
        <ion-list>
          <ion-item *ngFor="let item of comments">
            <ion-label class="ion-text-wrap">{{ item.comment }}<p>{{ item.commentedBy }} · {{ item.createdAt | date }}</p></ion-label>
          </ion-item>
        </ion-list>
        <app-comment-box *ngIf="!readOnly" [assessmentId]="assessmentId" [windowKey]="windowKey" (saved)="onSaved()"></app-comment-box>
      </ion-card-content>
    </ion-card>
  `
})
export class WindowCommenterComponent implements OnInit {
  private readonly api = inject(ApiService);
  @Input({ required: true }) assessmentId!: number;
  @Input({ required: true }) windowKey!: string;
  @Input() readOnly = false;
  @Output() readonly commentAdded = new EventEmitter<string>();
  comments: AssessmentComment[] = [];
  loading = false;
  error = '';

  get label(): string {
    return commentWindowLabels[this.windowKey] ?? this.windowKey.replace(/_/g, ' ').toLowerCase();
  }

  ngOnInit(): void { this.load(); }

  onSaved(): void {
    this.commentAdded.emit(this.windowKey);
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = '';
    this.api.get<AssessmentComment[]>(`/assessments/${this.assessmentId}/comments`, { windowKey: this.windowKey }).subscribe({
      next: (comments) => {
        this.comments = comments;
        this.loading = false;
        if (comments.length) this.commentAdded.emit(this.windowKey);
      },
      error: (error: unknown) => {
        console.error('Assessment comments could not be loaded', error);
        this.loading = false;
        this.error = 'Could not load comments. Retry before recording a decision.';
      }
    });
  }
}