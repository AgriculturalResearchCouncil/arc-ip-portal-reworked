import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../core/api/api.service';
import { DocumentService } from '../core/services/document.service';
import { AssessmentService } from '../core/services/assessment.service';
import { CommentBoxComponent } from './comment-box.component';
import { FileUploadComponent } from './file-upload.component';
import { WindowCommenterComponent } from './window-commenter.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

describe('workflow guidance', () => {
  it('uses plain-language assessment headings and reports loading errors', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const get = vi.fn().mockReturnValue(throwError(() => new Error('unavailable')));
    const injector = Injector.create({ providers: [{ provide: ApiService, useValue: { get } }] });
    const component = runInInjectionContext(injector, () => new WindowCommenterComponent());
    component.assessmentId = 2;
    component.windowKey = 'PBR_OVERVIEW';
    component.load();
    expect(component.label).toBe('Variety overview');
    expect(component.error).toContain('Could not load');
    log.mockRestore();
  });

  it('shows an error and retains the comment when saving fails', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const injector = Injector.create({ providers: [{
      provide: AssessmentService, useValue: { comment: () => throwError(() => new Error('unavailable')) }
    }] });
    const component = runInInjectionContext(injector, () => new CommentBoxComponent());
    component.assessmentId = 2;
    component.windowKey = 'PBR_OVERVIEW';
    component.comment = 'Needs clarification';
    component.submit();
    expect(component.comment).toBe('Needs clarification');
    expect(component.error).toContain('Could not save');
    log.mockRestore();
  });

  it('sends named fields for an office action and validates them before upload', () => {
    const upload = vi.fn().mockReturnValue(of({}));
    const injector = Injector.create({ providers: [
      { provide: DocumentService, useValue: { upload } },
      { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
    ] });
    const component = runInInjectionContext(injector, () => new FileUploadComponent());
    component.uploadPath = '/patent/cases/4/office-actions';
    component.file = new File(['report'], 'report.pdf', { type: 'application/pdf' });
    component.upload();
    expect(upload).not.toHaveBeenCalled();
    expect(component.error).toContain('due date');
    component.dueDate = '2027-01-20';
    component.officeActionDescription = 'Examination report';
    component.upload();
    expect(upload).toHaveBeenCalledWith(expect.any(File), {
      documentDescription: '', dueDate: '2027-01-20', description: 'Examination report'
    }, '/patent/cases/4/office-actions');
  });
});
