import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentService } from '../../core/services/document.service';
import { DocumentViewerComponent } from './document-viewer.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

function setup(id: string, returnUrl?: string) {
  const view = vi.fn();
  const markForCheck = vi.fn();
  const injector = Injector.create({ providers: [
    { provide: ActivatedRoute, useValue: { snapshot: {
      paramMap: convertToParamMap({ id }),
      queryParamMap: convertToParamMap(returnUrl ? { returnUrl } : {})
    } } },
    { provide: Router, useValue: { parseUrl: (url: string) => url } },
    { provide: DocumentService, useValue: { view } },
    { provide: DomSanitizer, useValue: { bypassSecurityTrustResourceUrl: (url: string) => url } },
    { provide: ChangeDetectorRef, useValue: { markForCheck } }
  ] });
  return { component: runInInjectionContext(injector, () => new DocumentViewerComponent()), view, markForCheck };
}

afterEach(() => vi.restoreAllMocks());

describe('document viewer', () => {
  it('renders a fetched PDF, returns to its source, and releases the blob URL', () => {
    const { component, view, markForCheck } = setup('25', '/assessments/6?tab=report');
    const response = new Subject<Blob>();
    view.mockReturnValue(response);
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pdf');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    component.ngOnInit();
    expect(view).toHaveBeenCalledWith(25);
    expect(component.loading).toBe(true);
    response.next(new Blob(['%PDF-'], { type: 'application/pdf' }));
    expect(component.documentUrl).toBe('blob:pdf');
    expect(component.returnUrl).toBe('/assessments/6?tab=report');
    expect(component.loading).toBe(false);
    expect(markForCheck).toHaveBeenCalled();
    expect(createUrl).toHaveBeenCalledOnce();
    component.ngOnDestroy();
    expect(revokeUrl).toHaveBeenCalledWith('blob:pdf');
    expect(response.observed).toBe(false);
  });

  it('rejects unsupported content and external return URLs', () => {
    const { component, view } = setup('8', '//example.invalid');
    const createUrl = vi.spyOn(URL, 'createObjectURL');
    view.mockReturnValue(of(new Blob(['content'], { type: 'text/html' })));
    component.ngOnInit();
    expect(component.returnUrl).toBe('/documents');
    expect(component.documentUrl).toBeNull();
    expect(component.error).toContain('Only PDF documents');
    expect(createUrl).not.toHaveBeenCalled();
  });

  it('displays asynchronous request errors and invalid identifiers', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { component, view, markForCheck } = setup('4');
    view.mockReturnValue(throwError(() => new Error('unavailable')));
    component.ngOnInit();
    expect(component.error).toContain('could not be opened');
    expect(component.loading).toBe(false);
    expect(markForCheck).toHaveBeenCalled();
    const invalid = setup('invalid');
    invalid.component.ngOnInit();
    expect(invalid.component.error).toContain('identifier is invalid');
    expect(invalid.view).not.toHaveBeenCalled();
  });
});
