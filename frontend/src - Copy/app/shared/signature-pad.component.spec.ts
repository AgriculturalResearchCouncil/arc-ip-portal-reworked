import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { SignaturePadComponent } from './signature-pad.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

describe('SignaturePadComponent', () => {
  it('scales pointer positions to the canvas bitmap and retains the signature actions', () => {
    const component = new SignaturePadComponent();
    const context = {
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      clearRect: vi.fn(),
      lineWidth: 0,
      lineCap: '',
      strokeStyle: ''
    };
    const canvas = {
      width: 640,
      height: 180,
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 320, height: 140 }),
      getContext: () => context,
      setPointerCapture: vi.fn(),
      toDataURL: vi.fn(() => 'data:image/png;base64,test')
    };
    Object.defineProperty(component, 'canvasRef', { value: { nativeElement: canvas } });
    const emit = vi.spyOn(component.signature, 'emit');

    component.emitSignature();
    expect(emit).not.toHaveBeenCalled();
    component.start({ pointerId: 1, clientX: 170, clientY: 90 } as PointerEvent);
    component.draw({ clientX: 330, clientY: 160 } as PointerEvent);
    component.stop();
    component.draw({ clientX: 10, clientY: 20 } as PointerEvent);

    expect(context.moveTo).toHaveBeenCalledWith(320, 90);
    expect(context.lineTo).toHaveBeenCalledOnce();
    expect(context.lineTo).toHaveBeenCalledWith(640, 180);
    component.emitSignature();
    expect(emit).toHaveBeenCalledWith('data:image/png;base64,test');
    component.clear();
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 640, 180);
    expect(emit).toHaveBeenLastCalledWith('');
    component.emitSignature();
    expect(emit).toHaveBeenCalledTimes(2);
  });
});
