import { Component, Input } from '@angular/core';
import { IonicModule } from '@ionic/angular';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  imports: [IonicModule],
  template: `<ion-badge [color]="color">{{ status }}</ion-badge>`
})
export class StatusBadgeComponent {
  @Input({ required: true }) status = '';

  get color(): string {
    if (['Closed', 'Granted', 'Filed', 'SignedOff', 'Suitable'].includes(this.status)) return 'success';
    if (['Abandoned', 'NotRecommended', 'Rejected', 'Lapsed'].includes(this.status)) return 'danger';
    if (['Submitted', 'UnderAssessment', 'UnderExamination', 'Open'].includes(this.status)) return 'warning';
    return 'medium';
  }
}
