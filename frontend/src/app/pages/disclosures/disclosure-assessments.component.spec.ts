import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api/api.service';
import { DisclosureAssessmentsComponent } from './disclosure-assessments.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

describe('disclosure protection assessments', () => {
  it('lists different protection types and gates assessment creation on completed screening', () => {
    let screeningStatus: 'PENDING' | 'COMPLETE' | null = null;
    const get = vi.fn((url: string) => {
      if (url.endsWith('/assessments')) return of([
        { id: 1, status: 'IN_PROGRESS', mechanismName: 'Patent' },
        { id: 2, status: 'IN_PROGRESS', mechanismName: 'Plant Breeders Rights' }
      ]);
      if (url.endsWith('/screening')) return of({ screening: {
        disclosureId: 42, status: 'SUBMITTED', requestedProtectionMechanismId: 1,
        requestedProtectionMechanismName: 'Patent', screeningStatus,
        selectedProtectionMechanismId: screeningStatus === 'COMPLETE' ? 2 : null,
        selectedProtectionMechanismName: screeningStatus === 'COMPLETE' ? 'Plant Breeders Rights' : null,
        comments: null, protectionMechanismChangeReason: null, screenedAt: null, screenedBy: null
      } });
      return of([{ id: 1, name: 'Patent' }, { id: 2, name: 'Plant Breeders Rights' }]);
    });
    const injector = Injector.create({ providers: [
      { provide: ApiService, useValue: { get } },
      { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
    ] });
    const component = runInInjectionContext(injector, () => new DisclosureAssessmentsComponent());
    component.disclosureId = 42;
    component.disclosureStatus = 'DRAFT';
    component.ngOnChanges();
    expect(get).toHaveBeenCalledWith('/disclosures/42/assessments');
    expect(component.assessments.map((assessment) => assessment.mechanismName)).toEqual(['Patent', 'Plant Breeders Rights']);
    expect(component.canStart).toBe(false);
    component.disclosureStatus = 'SUBMITTED';
    expect(component.canStart).toBe(false);
    screeningStatus = 'COMPLETE';
    component.ngOnChanges();
    expect(component.canStart).toBe(true);
    expect(component.selectedProtectionMechanismId).toBe(2);
    get.mockImplementation(() => throwError(() => new Error('offline')));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    component.load();
    expect(component.error).toContain('Could not load');
    log.mockRestore();
  });
});
