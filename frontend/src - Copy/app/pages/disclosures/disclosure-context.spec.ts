import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';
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

function context(get: ReturnType<typeof vi.fn>, post = vi.fn()): DisclosureContextComponent {
  const injector = Injector.create({ providers: [
    { provide: ApiService, useValue: { get, post } },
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

  it('sends the selected inventor and drawn signature to the verified signing endpoint', () => {
    const get = vi.fn().mockReturnValue(of({
      disclosure: { id: 8, status: 'DRAFT' },
      inventors: [{ id: 2, fullName: 'Inventor', arcUsername: 'inventor', signedAt: null }],
      externalParties: []
    }));
    const post = vi.fn().mockReturnValue(of({ signed: true }));
    const component = context(get, post);
    component.disclosureId = 8;
    component.ngOnChanges();
    expect(component.unsignedArcInventors).toHaveLength(1);
    component.selectedInventorId = 2;
    component.signatureDataUrl = 'data:image/png;base64,abc';
    component.signatureDate = '2026-11-20';
    component.signaturePlace = ' Pretoria ';
    component.sign();
    expect(post).toHaveBeenCalledWith('/disclosures/8/inventors/2/sign', {
      signatureBase64: 'abc', signatureContentType: 'image/png',
      signatureDate: '2026-11-20', signaturePlace: 'Pretoria'
    });
    expect(component.displayDate('2026-11-20T00:00:00.000Z')).toBe('20/11/2026');
    expect(component.displayDate(null)).toBe('Not provided');
    expect(component.displayNationality('ZA')).toBe('South Africa (ZA)');
    expect(component.displayNationality('South African')).toBe('South African');
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('shows a signing error when the selected inventor does not match the signer', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const post = vi.fn().mockReturnValue(throwError(() => new Error('forbidden')));
    const component = context(vi.fn(), post);
    component.resolvedId = 8;
    component.selectedInventorId = 2;
    component.signatureDataUrl = 'data:image/png;base64,abc';
    component.sign();
    expect(component.signError).toContain('your own name');
    expect(component.signing).toBe(false);
    log.mockRestore();
  });

  it('clears signer details when switching disclosures', () => {
    const component = context(vi.fn().mockReturnValue(of(form)));
    component.selectedInventorId = 2;
    component.signatureDataUrl = 'data:image/png;base64,abc';
    component.signatureDate = '2026-11-20';
    component.signaturePlace = 'Pretoria';
    component.disclosureId = 8;
    component.ngOnChanges();
    expect(component.selectedInventorId).toBeNull();
    expect(component.signatureDataUrl).toBe('');
    expect(component.signatureDate).toBe('');
    expect(component.signaturePlace).toBe('');
  });

  it('loads signed images for the linked disclosure and ignores stale responses', () => {
    const pending = new Subject<{ contentType: string; data: string }>();
    const signed = { id: 2, fullName: 'Inventor', signedAt: '2026-01-01' };
    const get = vi.fn()
      .mockReturnValueOnce(of({ ...form, inventors: [signed] }))
      .mockReturnValueOnce(pending)
      .mockReturnValueOnce(of({ ...form, disclosure: { id: 9 }, inventors: [] }));
    const component = context(get);
    component.disclosureId = 8;
    component.ngOnChanges();
    expect(get).toHaveBeenNthCalledWith(2, '/disclosures/8/inventors/2/signature');
    component.disclosureId = 9;
    component.ngOnChanges();
    pending.next({ contentType: 'image/png', data: 'YWJj' });
    expect(component.signatureImage(signed)).toBe('');
  });

  it('displays authorized signature images and reports unavailable images', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const signed = [{ id: 2, signedAt: '2026-01-01' }, { id: 3, signedAt: '2026-01-01' }];
    const get = vi.fn().mockReturnValueOnce(of({ ...form, inventors: signed }))
      .mockReturnValueOnce(of({ contentType: 'image/png', data: 'YWJj' }))
      .mockReturnValueOnce(throwError(() => new Error('unavailable')));
    const component = context(get);
    component.disclosureId = 8;
    component.ngOnChanges();
    expect(component.signatureImage(signed[0])).toBe('data:image/png;base64,YWJj');
    expect(component.signatureError(signed[1])).toBe(true);
    component.signatureImageFailed(signed[0]);
    expect(component.signatureError(signed[0])).toBe(true);
    expect(component.signatureImage(signed[0])).toBe('');
    log.mockRestore();
  });
});
