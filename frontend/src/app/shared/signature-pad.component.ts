import { Component, ElementRef, EventEmitter, Output, ViewChild } from '@angular/core';
import { IonicModule } from '@ionic/angular';

@Component({
  selector: 'app-signature-pad',
  standalone: true,
  imports: [IonicModule],
  template: `
    <canvas #canvas width="640" height="180" aria-label="Signature pad"
      (pointerdown)="start($event)" (pointermove)="draw($event)"
      (pointerup)="stop()" (pointerleave)="stop()"></canvas>
    <div class="signature-actions">
      <ion-button size="small" fill="clear" color="medium" (click)="clear()">Clear</ion-button>
      <ion-button size="small" (click)="emitSignature()">Use signature</ion-button>
    </div>
  `,
  styles: [`
    :host { display:block; }
    canvas { display:block; width:100%; max-width:640px; height:auto; border:1px solid var(--app-border); touch-action:none; background:#fff; }
    .signature-actions { display:flex; justify-content:flex-end; gap:8px; max-width:640px; padding-top:8px; }
    .signature-actions ion-button { margin:0; }
  `]
})
export class SignaturePadComponent {
  @ViewChild('canvas', { static: true }) private canvasRef!: ElementRef<HTMLCanvasElement>;
  @Output() readonly signature = new EventEmitter<string>();
  private drawing = false;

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
  }

  stop(): void { this.drawing = false; }

  clear(): void {
    const canvas = this.canvasRef.nativeElement;
    this.context().clearRect(0, 0, canvas.width, canvas.height);
    this.signature.emit('');
  }

  emitSignature(): void {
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
