import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentService } from '../../core/services/document.service';
import { FileUploadComponent } from '../../shared/file-upload.component';
import { DocumentUploadComponent } from './document-upload.component';
import { WorkflowPageComponent } from '../workflow-page.component';
import { ApiService } from '../../core/api/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { AssessmentService } from '../../core/services/assessment.service';
import { PatentService } from '../../core/services/patent.service';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

describe('document record selection', () => {
  const parents = vi.fn();
  const upload = vi.fn();
  const markForCheck = vi.fn();
  let injector: Injector;

  beforeEach(() => {
    parents.mockReset();
    upload.mockReset();
    markForCheck.mockReset();
    injector = Injector.create({ providers: [
      { provide: DocumentService, useValue: { parents, upload } },
      { provide: ChangeDetectorRef, useValue: { markForCheck } }
    ] });
  });

  it('loads records and maps each selection to the correct parent field', () => {
    parents.mockReturnValue(of([
      { kind: 'disclosure', id: 1, label: 'Invention' },
      { kind: 'assessment', id: 2, label: 'Invention' },
      { kind: 'patentCase', id: 3, label: 'Patent' }
    ]));
    const component = runInInjectionContext(injector, () => new DocumentUploadComponent());
    component.ngOnInit();
    expect(component.parents).toHaveLength(3);
    for (const [key, metadata] of [
      ['disclosure:1', { disclosureId: 1 }],
      ['assessment:2', { assessmentId: 2 }],
      ['patentCase:3', { patentCaseId: 3 }]
    ] as const) {
      component.selectedKey = key;
      component.selectParent();
      expect(component.metadata).toEqual(metadata);
    }
    component.selectedKey = 'disclosure:999';
    component.selectParent();
    expect(component.selectedKey).toBe('');
    expect(component.metadata).toEqual({});
    expect(markForCheck).toHaveBeenCalled();
  });

  it('shows an explicit error and allows retry when records cannot load', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    parents.mockReturnValueOnce(throwError(() => new Error('offline'))).mockReturnValueOnce(of([]));
    const component = runInInjectionContext(injector, () => new DocumentUploadComponent());
    component.ngOnInit();
    expect(component.error).toContain('Could not load');
    component.loadParents();
    expect(component.error).toBe('');
    expect(component.loading).toBe(false);
    vi.restoreAllMocks();
  });

  it('sends the selected metadata and reports upload state and success', () => {
    const response = new Subject<unknown>();
    upload.mockReturnValue(response);
    const component = runInInjectionContext(injector, () => new FileUploadComponent());
    component.file = new File(['%PDF-'], 'sample.pdf', { type: 'application/pdf' });
    component.endpointMetadata = { assessmentId: 2 };
    component.description = '  Supporting research  ';
    const states: boolean[] = [];
    component.uploadingChange.subscribe((value) => states.push(value));
    const uploaded = vi.fn();
    component.uploaded.subscribe(uploaded);
    component.upload();
    expect(upload).toHaveBeenCalledWith(component.file, { assessmentId: 2, documentDescription: 'Supporting research' }, '/documents');
    expect(component.uploading).toBe(true);
    response.next({ document: { id: 10 } });
    expect(states).toEqual([true, false]);
    expect(component.file).toBeNull();
    expect(component.description).toBe('');
    expect(uploaded).toHaveBeenCalledOnce();
  });

  it('explains when a selected record is no longer available', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    upload.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const component = runInInjectionContext(injector, () => new FileUploadComponent());
    component.file = new File(['%PDF-'], 'sample.pdf', { type: 'application/pdf' });
    component.endpointMetadata = { disclosureId: 1 };
    component.upload();
    expect(component.error).toContain('selected record');
    expect(component.uploading).toBe(false);
    expect(component.file).not.toBeNull();
    vi.restoreAllMocks();
  });

  it('reports valid and invalid selections for a deferred disclosure attachment', () => {
    const component = runInInjectionContext(injector, () => new FileUploadComponent());
    component.deferred = true;
    const selected = vi.fn();
    component.selectionChange.subscribe(selected);
    const change = (files: File[]) => {
      const event = new Event('change');
      Object.defineProperty(event, 'target', { value: { files } });
      component.select(event);
    };
    const valid = new File(['%PDF-'], 'technical.pdf', { type: 'application/pdf' });
    change([valid]);
    expect(selected).toHaveBeenLastCalledWith({ file: valid, error: '' });
    component.upload();
    expect(upload).not.toHaveBeenCalled();
    const invalid = new File(['bad'], 'bad.txt', { type: 'text/plain' });
    change([invalid]);
    expect(selected).toHaveBeenLastCalledWith({ file: null, error: expect.stringContaining('Choose') });
    change([]);
    expect(selected).toHaveBeenLastCalledWith({ file: null, error: '' });
  });

  it('loads and refreshes the personal document library', () => {
    const list = vi.fn().mockReturnValue(of([{ id: 1, fileName: 'personal.pdf', uploadedByName: 'Test uploader' }]));
    const apiGet = vi.fn();
    const pageInjector = Injector.create({ providers: [
      { provide: DocumentService, useValue: { list } },
      { provide: ChangeDetectorRef, useValue: { markForCheck } },
      { provide: ApiService, useValue: { get: apiGet } },
      { provide: AuthService, useValue: {} },
      { provide: AssessmentService, useValue: {} },
      { provide: PatentService, useValue: {} },
      { provide: Router, useValue: { url: '/documents' } },
      { provide: ActivatedRoute, useValue: { snapshot: { data: { endpoint: '/documents' }, paramMap: convertToParamMap({}) } } }
    ] });
    const component = runInInjectionContext(pageInjector, () => new WorkflowPageComponent());
    expect(list).toHaveBeenCalledWith('mine');
    expect(component.rows).toEqual([{ id: 1, fileName: 'personal.pdf', uploadedByName: 'Test uploader' }]);
    component.load();
    expect(list).toHaveBeenCalledTimes(2);
    expect(apiGet).not.toHaveBeenCalled();
  });
});
