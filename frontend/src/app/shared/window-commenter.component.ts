import { Component, EventEmitter, inject, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { ApiService } from '../core/api/api.service';
import { CommentBoxComponent } from './comment-box.component';

interface AssessmentComment {
  id: number;
  comment: string;
  commentedBy?: string;
  createdAt: string;
}

@Component({
  selector: 'app-window-commenter',
  standalone: true,
  imports: [CommonModule, IonicModule, CommentBoxComponent],
  template: `
    <ion-card>
      <ion-card-header><ion-card-title>{{ windowKey }} comments</ion-card-title></ion-card-header>
      <ion-card-content>
        <ion-list>
          <ion-item *ngFor="let item of comments">
            <ion-label class="ion-text-wrap">{{ item.comment }}<p>{{ item.commentedBy }} · {{ item.createdAt | date }}</p></ion-label>
          </ion-item>
        </ion-list>
        <app-comment-box [assessmentId]="assessmentId" [windowKey]="windowKey" (saved)="onSaved()"></app-comment-box>
      </ion-card-content>
    </ion-card>
  `
})
export class WindowCommenterComponent implements OnInit {
  private readonly api = inject(ApiService);
  @Input({ required: true }) assessmentId!: number;
  @Input({ required: true }) windowKey!: string;
  @Output() readonly commentAdded = new EventEmitter<string>();
  comments: AssessmentComment[] = [];

  ngOnInit(): void { this.load(); }

  onSaved(): void {
    this.commentAdded.emit(this.windowKey);
    this.load();
  }

  load(): void {
    this.api.get<AssessmentComment[]>(`/assessments/${this.assessmentId}/comments`, { windowKey: this.windowKey }).subscribe({
      next: (comments) => {
        this.comments = comments;
        if (comments.length) this.commentAdded.emit(this.windowKey);
      },
      error: (error: unknown) => console.error('Assessment comments could not be loaded', error)
    });
  }
}
