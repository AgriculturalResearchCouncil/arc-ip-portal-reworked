import { Component, ElementRef, EventEmitter, Output, ViewChild } from '@angular/core';
import { IonButton } from '@ionic/angular/standalone';

@Component({
  selector: 'app-signature-pad',
  standalone: true,
  imports: [IonButton],
  template: `
    <div class="signature-field">
      <span class="signature-label">Signature</span>
      <canvas #canvas width="640" height="180" aria-label="Signature pad"
        (pointerdown)="start($event)" (pointermove)="draw($event)"
        (pointerup)="stop()" (pointerleave)="stop()" (pointercancel)="stop()"></canvas>
    </div>
    <div class="signature-actions">
      <ion-button size="small" fill="clear" color="medium" (click)="clear()">Clear</ion-button>
      <ion-button size="small" (click)="emitSignature()" [disabled]="!hasStrokes">Use signature</ion-button>
    </div>
  `,
  styles: [`
    :host { display:block; min-width:0; width:100%; }
    .signature-field { box-sizing:border-box; width:100%; min-width:0; padding:12px; border:1px solid var(--app-border); background:#fff; }
    .signature-label { display:block; margin-bottom:8px; color:var(--app-text-secondary); font-size:12px; font-weight:600; }
    canvas { display:block; box-sizing:border-box; width:100%; max-width:100%; height:auto; border:1px solid var(--app-border); touch-action:none; background:var(--app-background-secondary,#f7f9f7); }
    .signature-actions { display:flex; justify-content:flex-end; align-items:center; flex-wrap:wrap; gap:8px; padding-top:12px; }
    .signature-actions ion-button { flex:0 0 auto; margin:0; }
  `]
})
export class SignaturePadComponent {
  @ViewChild('canvas', { static: true }) private canvasRef!: ElementRef<HTMLCanvasElement>;
  @Output() readonly signature = new EventEmitter<string>();
  private drawing = false;
  hasStrokes = false;

  start(event: PointerEvent): void {
    this.drawing = true;
    this.canvasRef.nativeElement.setPointerCapture(event.pointerId);
    const context = this.context();
    const point = this.point(event);
    context.beginPath();
    context.moveTo(point.x, point.y);
  }

  draw(event: PointerEvent): void {
    if (!this.drawing) return;
    const point = this.point(event);
    const context = this.context();
    context.lineWidth = 2;
    context.lineCap = 'round';
    context.strokeStyle = '#172d26';
    context.lineTo(point.x, point.y);
    context.stroke();
    this.hasStrokes = true;
  }

  stop(): void { this.drawing = false; }

  clear(): void {
    const canvas = this.canvasRef.nativeElement;
    this.context().clearRect(0, 0, canvas.width, canvas.height);
    this.hasStrokes = false;
    this.signature.emit('');
  }

  emitSignature(): void {
    if (!this.hasStrokes) return;
    this.signature.emit(this.canvasRef.nativeElement.toDataURL('image/png'));
  }

  private context(): CanvasRenderingContext2D {
    const context = this.canvasRef.nativeElement.getContext('2d');
    if (!context) throw new Error('Signature canvas is not supported by this browser');
    return context;
  }

  private point(event: PointerEvent): { x: number; y: number } {
    const bounds = this.canvasRef.nativeElement.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * this.canvasRef.nativeElement.width / bounds.width,
      y: (event.clientY - bounds.top) * this.canvasRef.nativeElement.height / bounds.height
    };
  }
}