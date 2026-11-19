import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../core/api/api.service';
import { AssetRecordDetailComponent } from './asset-record-detail.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

function detail(kind: string, response: unknown) {
  const get = vi.fn().mockReturnValue(of(response));
  const injector = Injector.create({ providers: [
    { provide: ActivatedRoute, useValue: { snapshot: { data: { kind }, paramMap: convertToParamMap({ id: 8 }) } } },
    { provide: ApiService, useValue: { get } },
    { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
  ] });
  return { component: runInInjectionContext(injector, () => new AssetRecordDetailComponent()), get };
}

describe('asset record details', () => {
  it('loads a PBR application and links to its disclosure', () => {
    const { component, get } = detail('application', { application: { id: 8, disclosureId: 3, status: 'DRAFT' } });
    expect(get).toHaveBeenCalledWith('/pbr/applications/8');
    expect(component.relatedLink).toEqual(['/disclosures', 3]);
    expect(component.display('status')).toBe('DRAFT');
    expect(component.display('applicationNumber')).toBe('Not recorded');
  });

  it('loads a renewal and links to its patent case', () => {
    const { component, get } = detail('renewal', { renewal: { id: 8, patentCaseId: 4 } });
    expect(get).toHaveBeenCalledWith('/patent/renewals/8');
    expect(component.relatedLink).toEqual(['/patents/cases', 4]);
  });

  it('reports incomplete responses and request errors', () => {
    const incomplete = detail('application', {});
    expect(incomplete.component.error).toContain('incomplete');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = detail('application', {});
    failed.get.mockReturnValue(throwError(() => new Error('unavailable')));
    const injector = Injector.create({ providers: [
      { provide: ActivatedRoute, useValue: { snapshot: { data: { kind: 'application' }, paramMap: convertToParamMap({ id: 8 }) } } },
      { provide: ApiService, useValue: { get: failed.get } },
      { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
    ] });
    const component = runInInjectionContext(injector, () => new AssetRecordDetailComponent());
    expect(component.error).toContain('Could not load');
    expect(component.loading).toBe(false);
    log.mockRestore();
  });
});
