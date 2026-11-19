import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api/api.service';
import { DisclosureAssessmentsComponent } from './disclosure-assessments.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

describe('disclosure protection assessments', () => {
  it('lists different protection types under one disclosure and gates creation by status', () => {
    const get = vi.fn().mockReturnValue(of([
      { id: 1, status: 'IN_PROGRESS', mechanismName: 'Patent' },
      { id: 2, status: 'IN_PROGRESS', mechanismName: 'Plant Breeders Rights' }
    ]));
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
    expect(component.canStart).toBe(true);
    get.mockReturnValue(throwError(() => new Error('offline')));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    component.load();
    expect(component.error).toContain('Could not load');
    log.mockRestore();
  });
});
