import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api/api.service';
import { DisclosureContextComponent } from './disclosure-context.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

const form = {
  disclosure: {
    id: 8, title: 'Research output', projectName: 'Project',
    technicalDetailsJson: JSON.stringify({ inventionDescription: 'Detailed invention' }),
    declarationConfirmed: true
  },
  inventors: [{ displayName: 'Inventor', contribution: 100, signedAt: '2026-01-01' }],
  externalParties: [{ fullName: 'Partner', company: 'Company', capacity: 'Collaborator' }]
};

function context(get: ReturnType<typeof vi.fn>): DisclosureContextComponent {
  const injector = Injector.create({ providers: [
    { provide: ApiService, useValue: { get } },
    { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
  ] });
  return runInInjectionContext(injector, () => new DisclosureContextComponent());
}

describe('disclosure context', () => {
  it('loads the disclosure linked to an assessment and presents stored form fields', () => {
    const get = vi.fn().mockReturnValueOnce(of({ disclosureId: 8 })).mockReturnValueOnce(of(form));
    const component = context(get);
    component.assessmentId = 3;
    component.ngOnChanges();
    expect(get).toHaveBeenNthCalledWith(1, '/assessments/3');
    expect(get).toHaveBeenNthCalledWith(2, '/disclosures/8');
    expect(component.resolvedId).toBe(8);
    expect(component.data?.inventors).toEqual(form.inventors);
    expect(component.data?.externalParties).toEqual(form.externalParties);
    expect(component.sections[1].fields.find((field) => field.label === 'Detailed description')?.value).toBe('Detailed invention');
  });

  it('loads a disclosure directly and supports older description fields', () => {
    const get = vi.fn().mockReturnValue(of({
      disclosure: { id: 8, description: 'Legacy description', abstract: 'Legacy summary' },
      inventors: [], externalParties: []
    }));
    const component = context(get);
    component.disclosureId = 8;
    component.ngOnChanges();
    expect(get).toHaveBeenCalledWith('/disclosures/8');
    expect(component.sections[0].fields.find((field) => field.label === 'Broad project description')?.value).toBe('Legacy description');
    expect(component.disclosureTitle).toBe('ARC IP Disclosure Form');
  });

  it('shows the creator’s saved requested type in the disclosure form', () => {
    const get = vi.fn().mockReturnValue(of({
      ...form, disclosure: { ...form.disclosure, requestedProtectionMechanismName: 'Plant Breeders Rights', requestedProtectionMechanismCode: 'PBR' }
    }));
    const component = context(get);
    component.disclosureId = 8;
    component.ngOnChanges();
    expect(component.disclosureTitle).toBe('PBR disclosure form');
    expect(component.sections[0].fields.find((field) => field.label === 'Requested protection type')?.value).toBe('Plant Breeders Rights');
  });

  it('reports malformed technical details and request failures without presenting incomplete data', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const get = vi.fn().mockReturnValueOnce(of({ ...form, disclosure: { ...form.disclosure, technicalDetailsJson: '{' } }))
      .mockReturnValueOnce(throwError(() => new Error('unavailable')));
    const component = context(get);
    component.disclosureId = 8;
    component.ngOnChanges();
    expect(component.data).toBeNull();
    expect(component.error).toContain('invalid');
    component.ngOnChanges();
    expect(component.error).toContain('Could not load');
    expect(component.loading).toBe(false);
    log.mockRestore();
  });
});
