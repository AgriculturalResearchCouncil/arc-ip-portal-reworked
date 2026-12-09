import '@angular/compiler';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../core/api/api.service';
import { AuthService } from '../core/auth/auth.service';
import { AssessmentService } from '../core/services/assessment.service';
import { DocumentService } from '../core/services/document.service';
import { PatentService } from '../core/services/patent.service';
import { WorkflowPageComponent } from './workflow-page.component';
import { protectionWorkflows } from './protection-workflow.component';
import { protectionTypes } from './protection-types';
import { routes } from '../app.routes';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

function page(url: string, endpoint: string, response: unknown, title?: string, method?: string, workflow?: string, campus?: string | null, username?: string) {
  const get = vi.fn().mockImplementation((path: string) => {
    if (/\/patent$/.test(path)) return of({ assessment: {
      priorArtJson: null,
      freedomToOperateAssessment: null,
      freedomToOperateComments: null,
      searchReportDocumentId: null,
      searchReportVisibleToDiscloser: false,
      searchReportComments: null,
      searchReportUploadedAt: null
    } });
    if (/\/pbr$/.test(path)) return of({ assessment: {
      varietyOverview: '', innovationNovelty: '', commercialPotential: '', strategicAlignment: '',
      ownershipConfirmation: '', collaboratorRights: '', fundingAgreements: '', conclusion: '',
      isClarity: null, isUniformity: null, isStability: null, isNovelty: null
    } });
    if (/\/decisions$/.test(path)) return of([]);
    return of(response);
  });
  const post = vi.fn().mockReturnValue(of({}));
  const patch = vi.fn().mockReturnValue(of({}));
  const signOff = vi.fn().mockReturnValue(of({}));
  const upload = vi.fn().mockReturnValue(of({ document: { id: 4 } }));
  const recommendations = vi.fn().mockReturnValue(of([]));
  const navigate = vi.fn().mockResolvedValue(true);
  const injector = Injector.create({ providers: [
    { provide: ApiService, useValue: { get, post, patch } },
    { provide: AuthService, useValue: { user: { roles: ['USER'], campus, username } } },
    { provide: AssessmentService, useValue: { signOff } },
    { provide: DocumentService, useValue: { upload } },
    { provide: PatentService, useValue: { recommendations } },
    { provide: Router, useValue: { url, navigate } },
    { provide: ActivatedRoute, useValue: { snapshot: { data: { endpoint, title, method, workflow }, paramMap: convertToParamMap({ id: 2 }) } } },
    { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
  ] });
  return { component: runInInjectionContext(injector, () => new WorkflowPageComponent()), get, post, patch, navigate, upload, signOff };
}

describe('shared disclosure navigation', () => {
  it('uses record tables with details links for workflow lists', () => {
    const cases = [
      ['/disclosures', '/disclosures', ['/disclosures', 17]],
      ['/assessments', '/assessments', ['/assessments', 17]],
      ['/patents', '/patent/cases', ['/patents/cases', 17]],
      ['/patents/renewals', '/patent/renewals', ['/patents/renewals', 17]],
      ['/pbr', '/pbr/applications', ['/pbr/applications', 17]]
    ] as const;
    for (const [url, endpoint, expected] of cases) {
      const { component } = page(url, endpoint, [{ id: 17, title: 'Record', status: 'DRAFT', description: null }]);
      expect(component.isRecordTable).toBe(true);
      expect(component.recordDetailLink(component.rows[0])).toEqual(expected);
      const status = component.recordTableColumns.find((column) => column.key === 'status');
      expect(status).toBeDefined();
      expect(component.recordFieldValue(component.rows[0], status!)).toBe('Draft');
      expect(component.recordFieldValue(component.rows[0], { key: 'missing', label: 'Missing' })).toBe('—');
      expect(component.recordDetailLink({})).toBeNull();
    }
  });

  it('displays the actual patent case rather than the response envelope', () => {
    const { component } = page('/patents/cases/2', '/patent/cases',
      { patentCase: { id: 2, title: 'Crop invention', status: 'DRAFT' }, children: [], officeActions: [] });
    expect(component.recordTitle(component.rows[0])).toBe('Crop invention');
    expect(component.recordFields(component.rows[0])).toContainEqual({ label: 'Status', value: 'DRAFT' });
  });

  it('preselects the matching protection type for every workflow route', () => {
    const mechanisms = Object.entries(protectionTypes).map(([name, code], index) =>
      ({ id: index + 1, code, name, description: null }));
    const shell = routes.find((route) => route.path === '');
    for (const [workflow, code] of Object.entries(protectionTypes)) {
      const path = `workflows/${workflow}/disclosures/new`;
      const route = shell?.children?.find((item) => item.path === path);
      expect(route?.data?.['workflow']).toBe(workflow);
      expect(route?.data?.['roles']).toContain('USER');
      const { component } = page(`/${path}`, '/disclosures', mechanisms, 'Create disclosure', 'POST', workflow);
      expect(component.isNewDisclosure).toBe(true);
      expect(component.workflowProtectionCode).toBe(code);
      expect(component.selectedProtectionMechanismId).toBe(mechanisms.find((item) => item.code === code)?.id);
      expect(component.selectedProtectionType).toBe(code === 'PBR' ? 'PBR' : workflow);
      component.disclosure.title = 'New IP';
      component.disclosure.projectName = 'Project';
      component.disclosure.declarationConfirmed = true;
      component.disclosure.declarationPlace = 'Pretoria';
      component.inventors[0] = { fullName: 'Inventor', campusCompany: '', nationality: '', contributionPercent: 100, signatureDataUrl: 'signature' };
      expect(component.disclosureFormValid).toBe(true);
      component.selectedProtectionMechanismId = mechanisms.find((item) => item.code !== code)!.id;
      expect(component.disclosureFormValid).toBe(false);
    }
  });

  it('reports an unavailable workflow type without selecting a different type', () => {
    const { component } = page('/workflows/pbr/disclosures/new', '/disclosures',
      [{ id: 1, code: 'PATENT', name: 'Patent', description: null }], 'Create disclosure', 'POST', 'pbr');
    expect(component.selectedProtectionMechanismId).toBeNull();
    expect(component.error).toContain('unavailable');
  });

  it('requires a requested type and saves it without creating an assessment', async () => {
    const mechanisms = [
      { id: 1, code: 'PBR', name: 'Plant Breeders Rights', description: null },
      { id: 2, code: 'PATENT', name: 'Patent', description: null }
    ];
    const { component, get, post, navigate } = page('/disclosures/new', '/disclosures', mechanisms, 'Create disclosure', 'POST');
    expect(get).toHaveBeenCalledWith('/protection-mechanisms');
    component.disclosure.title = 'New variety';
    component.disclosure.projectName = 'Project';
    component.disclosure.declarationConfirmed = true;
    component.disclosure.declarationPlace = 'Pretoria';
    component.inventors[0] = { fullName: 'Inventor', campusCompany: '', nationality: '', contributionPercent: 100, signatureDataUrl: 'data:image/png;base64,abc' };
    expect(component.disclosureFormValid).toBe(false);
    component.selectedProtectionMechanismId = 1;
    expect(component.disclosureFormTitle).toBe('Create PBR disclosure form');
    expect(component.pageTitle).toBe('IP Disclosure Form');
    expect(component.disclosureFormValid).toBe(true);
    post.mockReturnValueOnce(of({ disclosure: { id: 8 } })).mockReturnValue(of({}));
    await component.createDisclosure();
    expect(post).toHaveBeenNthCalledWith(1, '/disclosures', expect.objectContaining({ requestedProtectionMechanismId: 1 }));
    expect(post).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith(['/disclosures', 8]);
    component.selectedProtectionMechanismId = 2;
    expect(component.disclosureFormTitle).toBe('Create Patent disclosure form');
  });

  it('saves an ARC inventor unsigned for that inventor to sign later', async () => {
    const mechanisms = [{ id: 1, code: 'PATENT', name: 'Patent', description: null }];
    const { component, post } = page('/disclosures/new', '/disclosures', mechanisms, 'Create disclosure', 'POST');
    component.selectedProtectionMechanismId = 1;
    component.disclosure.title = 'New IP';
    component.disclosure.projectName = 'Project';
    component.disclosure.declarationConfirmed = true;
    component.disclosure.declarationPlace = 'Pretoria';
    component.inventors[0] = {
      fullName: 'Inventor', arcUsername: 'inventor', campusCompany: '', nationality: '',
      contributionPercent: 100, signatureDataUrl: ''
    };
    expect(component.disclosureFormValid).toBe(true);
    post.mockReturnValueOnce(of({ disclosure: { id: 8 } })).mockReturnValue(of({}));
    await component.createDisclosure();
    expect(post).toHaveBeenNthCalledWith(2, '/disclosures/8/inventors', expect.objectContaining({ arcUsername: 'inventor' }));
    expect(post.mock.calls[1][1]).not.toHaveProperty('signatureBase64');
    component.inventors.push({ ...component.inventors[0], contributionPercent: 0, arcUsername: 'INVENTOR' });
    expect(component.disclosureFormValid).toBe(false);
    component.inventors.pop();
    component.setInventorAccount(0, undefined);
    expect(component.disclosureFormValid).toBe(false);
  });

  it('prefills the editable campus and retains each manual inventor’s signature date and place', async () => {
    const mechanisms = [{ id: 1, code: 'PATENT', name: 'Patent', description: null }];
    const { component, post } = page('/disclosures/new', '/disclosures', mechanisms, 'Create disclosure', 'POST', undefined, 'iscw');
    expect(component.disclosure.campusName).toBe('iscw');
    component.disclosure.campusName = 'Other campus';
    component.selectedProtectionMechanismId = 1;
    component.disclosure.title = 'New IP';
    component.disclosure.projectName = 'Project';
    component.disclosure.declarationConfirmed = true;
    component.disclosure.declarationPlace = 'Pretoria';
    component.disclosure.technicalDetails.potentialUsers = 'Customers and competing companies';
    component.inventors[0] = {
      fullName: 'External inventor', campusCompany: 'Company', nationality: 'ZA',
      contributionPercent: 100, signatureDataUrl: 'data:image/png;base64,abc',
      signatureDate: '2026-11-20', signaturePlace: 'Pretoria'
    };
    post.mockReturnValueOnce(of({ disclosure: { id: 8 } })).mockReturnValue(of({}));
    await component.createDisclosure();
    expect(post).toHaveBeenNthCalledWith(1, '/disclosures', expect.objectContaining({
      campusName: 'Other campus', technicalDetails: expect.objectContaining({ potentialUsers: 'Customers and competing companies' })
    }));
    expect(post).toHaveBeenNthCalledWith(2, '/disclosures/8/inventors', expect.objectContaining({
      signatureDate: '2026-11-20', signaturePlace: 'Pretoria'
    }));
    expect(post.mock.calls[1][1].nationality).toBe('ZA');
    expect(component.nationalities.find((country) => country.alpha2 === 'ZA')?.name).toBe('South Africa');
    expect(component.nationalities.find((country) => country.alpha2 === 'ZW')?.name).toBe('Zimbabwe');
    expect(component.nationalities.find((country) => country.alpha2 === 'NA')?.name).toBe('Namibia');
    expect(page('/disclosures/new', '/disclosures', mechanisms, 'Create disclosure', 'POST').component.disclosure.campusName).toBe('');
  });

  it('lets only the signed-in inventor sign during draft creation', async () => {
    const mechanisms = [{ id: 1, code: 'PATENT', name: 'Patent', description: null }];
    const { component, post } = page('/disclosures/new', '/disclosures', mechanisms, 'Create disclosure', 'POST', undefined, undefined, 'Creator');
    component.selectedProtectionMechanismId = 1;
    component.disclosure.title = 'New IP';
    component.disclosure.projectName = 'Project';
    component.disclosure.declarationConfirmed = true;
    component.disclosure.declarationPlace = 'Pretoria';
    component.inventors[0] = {
      fullName: 'Creator', arcUsername: 'creator', campusCompany: '', nationality: 'ZA',
      contributionPercent: 100, signatureDataUrl: 'data:image/png;base64,abc',
      signatureDate: '2026-11-20', signaturePlace: 'Pretoria'
    };
    expect(component.isOwnInventor(component.inventors[0])).toBe(true);
    component.externalParties.push({ fullName: 'Partner', company: 'Company', capacity: 'Collaborator', idPassport: '', nationality: '', contributionPercent: 0 });
    post.mockReturnValueOnce(of({ disclosure: { id: 8 } }))
      .mockReturnValueOnce(of({ inventor: { id: 3 } }))
      .mockReturnValue(of({}));
    await component.createDisclosure();
    expect(post).toHaveBeenNthCalledWith(3, '/disclosures/8/external-parties', expect.objectContaining({ fullName: 'Partner' }));
    expect(post).toHaveBeenNthCalledWith(4, '/disclosures/8/inventors/3/sign', {
      signatureBase64: 'abc', signatureContentType: 'image/png',
      signatureDate: '2026-11-20', signaturePlace: 'Pretoria'
    });
    component.inventors[0].arcUsername = 'someone-else';
    expect(component.isOwnInventor(component.inventors[0])).toBe(false);
    expect(component.disclosureFormValid).toBe(false);
  });

  it('saves identity details and counts external shares in the combined contribution total', async () => {
    const mechanisms = [{ id: 1, code: 'PATENT', name: 'Patent', description: null }];
    const { component, post } = page('/disclosures/new', '/disclosures', mechanisms, 'Create disclosure', 'POST');
    component.selectedProtectionMechanismId = 1;
    component.disclosure.title = 'New IP';
    component.disclosure.projectName = 'Project';
    component.disclosure.declarationConfirmed = true;
    component.disclosure.declarationPlace = 'Pretoria';
    component.inventors[0] = {
      fullName: 'Inventor', campusCompany: '', idPassport: 'ID-123', nationality: 'ZA',
      contributionPercent: 60, signatureDataUrl: 'data:image/png;base64,abc'
    };
    component.addExternalParty();
    component.externalParties[0] = {
      fullName: 'Partner', company: 'Partner Co', capacity: 'Collaborator', idPassport: 'P-456',
      nationality: 'ZW', contributionPercent: 40
    };
    expect(component.contributionTotal).toBe(100);
    expect(component.disclosureFormValid).toBe(true);
    component.externalParties[0].contributionPercent = 40.001;
    expect(component.disclosureFormValid).toBe(false);
    component.externalParties[0].contributionPercent = 41;
    expect(component.disclosureFormValid).toBe(false);
    component.externalParties[0].contributionPercent = 40;
    component.externalParties[0].fullName = '';
    expect(component.disclosureFormValid).toBe(false);
    component.externalParties[0].fullName = 'Partner';
    post.mockReturnValueOnce(of({ disclosure: { id: 8 } })).mockReturnValue(of({}));
    await component.createDisclosure();
    expect(post).toHaveBeenNthCalledWith(2, '/disclosures/8/inventors', expect.objectContaining({ idPassport: 'ID-123', contributionPercent: 60 }));
    expect(post).toHaveBeenNthCalledWith(3, '/disclosures/8/external-parties', expect.objectContaining({
      company: 'Partner Co', idPassport: 'P-456', nationality: 'ZW', contributionPercent: 40
    }));
  });

  it('attaches a selected technical description before the creator signs', async () => {
    const mechanisms = [{ id: 1, code: 'PATENT', name: 'Patent', description: null }];
    const { component, post, upload, navigate } = page('/disclosures/new', '/disclosures', mechanisms, 'Create disclosure', 'POST', undefined, undefined, 'Creator');
    component.selectedProtectionMechanismId = 1;
    component.disclosure.title = 'New IP';
    component.disclosure.projectName = 'Project';
    component.disclosure.declarationConfirmed = true;
    component.disclosure.declarationPlace = 'Pretoria';
    component.inventors[0] = {
      fullName: 'Creator', arcUsername: 'creator', campusCompany: '', nationality: 'ZA',
      contributionPercent: 100, signatureDataUrl: 'data:image/png;base64,abc'
    };
    const file = new File(['%PDF-'], 'technical.pdf', { type: 'application/pdf' });
    component.setDisclosureAttachment({ file: null, error: 'Invalid file' });
    expect(component.disclosureFormValid).toBe(false);
    component.setDisclosureAttachment({ file, error: '' });
    component.disclosureAttachmentDescription = '  Technical description  ';
    post.mockReturnValueOnce(of({ disclosure: { id: 8 } }))
      .mockReturnValueOnce(of({ inventor: { id: 3 } }))
      .mockReturnValue(of({}));
    await component.createDisclosure();
    expect(upload).toHaveBeenCalledWith(file, { documentDescription: 'Technical description' }, '/disclosures/8/attach-description');
    expect(upload.mock.invocationCallOrder[0]).toBeLessThan(post.mock.invocationCallOrder[2]);
    expect(post).toHaveBeenNthCalledWith(3, '/disclosures/8/inventors/3/sign', expect.any(Object));
    expect(navigate).toHaveBeenCalledWith(['/disclosures', 8]);
  });

  it('reports an attachment failure without signing or navigating away', async () => {
    const mechanisms = [{ id: 1, code: 'PATENT', name: 'Patent', description: null }];
    const { component, post, upload, navigate } = page('/disclosures/new', '/disclosures', mechanisms, 'Create disclosure', 'POST', undefined, undefined, 'Creator');
    component.selectedProtectionMechanismId = 1;
    component.disclosure.title = 'New IP';
    component.disclosure.projectName = 'Project';
    component.disclosure.declarationConfirmed = true;
    component.disclosure.declarationPlace = 'Pretoria';
    component.inventors[0] = {
      fullName: 'Creator', arcUsername: 'creator', campusCompany: '', nationality: 'ZA',
      contributionPercent: 100, signatureDataUrl: 'data:image/png;base64,abc'
    };
    component.setDisclosureAttachment({ file: new File(['%PDF-'], 'technical.pdf', { type: 'application/pdf' }), error: '' });
    post.mockReturnValueOnce(of({ disclosure: { id: 8 } })).mockReturnValueOnce(of({ inventor: { id: 3 } }));
    upload.mockReturnValue(throwError(() => new Error('upload failed')));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await component.createDisclosure();
    expect(post).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
    expect(component.error).toContain('partial draft');
    log.mockRestore();
  });

  it('shows the saved requested type while supporting older disclosures', () => {
    const typed = page('/disclosures/2', '/disclosures', { disclosure: { title: 'Crop', requestedProtectionMechanismCode: 'PBR', requestedProtectionMechanismName: 'Plant Breeders Rights' } }, 'Disclosure details');
    expect(typed.component.pageTitle).toBe('PBR disclosure details');
    const legacy = page('/disclosures/2', '/disclosures', { disclosure: { title: 'Crop' } }, 'Disclosure details');
    expect(legacy.component.pageTitle).toBe('Disclosure details');
  });
  it('uses the mechanism returned by the API to identify the assessment workflow', () => {
    const { component } = page('/assessments/2', '/assessments', { id: 2, mechanismCode: 'PBR', status: 'IN_PROGRESS' });
    expect(component.assessmentMechanism).toBe('PBR');
    expect(component.assessmentStatus).toBe('IN_PROGRESS');
  });

  it('submits the originating disclosure and reloads its status', () => {
    const { component, get, post } = page('/disclosures/2', '/disclosures', { disclosure: { id: 2, status: 'DRAFT' } });
    component.submitDisclosure();
    expect(post).toHaveBeenCalledWith('/disclosures/2/submit', {});
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('shows a submission failure without claiming it succeeded', () => {
    const { component, post } = page('/disclosures/2', '/disclosures', { disclosure: { id: 2, status: 'DRAFT' } });
    post.mockReturnValue(throwError(() => new Error('conflict')));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    component.submitDisclosure();
    expect(component.error).toContain('Could not submit');
    expect(component.disclosureStatus).toBe('DRAFT');
    log.mockRestore();
  });

  it('identifies incomplete protection workflows without suggesting a second disclosure', () => {
    expect(protectionWorkflows['pbr'].introduction).toContain('shared ARC IP Disclosure Form');
    expect(protectionWorkflows['pbr'].status).toContain('partially implemented');
    expect(protectionWorkflows['patent'].status).toContain('partially implemented');
    for (const kind of ['registered-design', 'trademark', 'copyright']) {
      expect(protectionWorkflows[kind].status).toContain('not yet provided');
    }
  });

  it('reports the outstanding comment sections using readable labels', () => {
    const { component } = page('/pbr/assessment/2', '/assessments', { status: 'SUBMITTED' });
    expect(component.missingCommentLabels).toContain('Variety overview');
    component.markCommented('PBR_OVERVIEW');
    expect(component.missingCommentLabels).not.toContain('Variety overview');
  });

  it('submits an assessment from its details page without navigating away', () => {
    const { component, post, get, navigate } = page('/assessments/2', '/assessments', { status: 'IN_PROGRESS' });
    component.submitAssessment();
    expect(post).toHaveBeenCalledWith('/assessments/2/submit', {});
    expect(get.mock.calls.filter(([path]) => path === '/assessments/2')).toHaveLength(2);
    expect(get.mock.calls.filter(([path]) => path === '/assessments/2/decisions')).toHaveLength(2);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('only enables assessment editing when an editable status was loaded', () => {
    for (const [status, editable] of [
      ['IN_PROGRESS', true], ['SUBMITTED', false], ['SIGNED_OFF', false], ['', false]
    ] as const) {
      const { component } = page('/pbr/assessment/2', '/assessments', { status });
        expect(component.assessmentEditable).toBe(editable);
    }
  });

  it('shows asset type and disclosure title in assessment subtitles', () => {
    const response = { status: 'IN_PROGRESS', disclosureTitle: 'Crop innovation', mechanismName: 'Patent' };
    const patent = page('/patents/assessment/2', '/assessments/:id/patent', response, 'Prior-art assessment', 'PUT');
    const submit = page('/assessments/2/submit', '/assessments/:id/submit', response, 'Submit assessment for sign-off', 'POST');
    expect(patent.get).toHaveBeenCalledWith('/assessments/2');
    expect(patent.component.assetSubtitle).toBe('Patent · Crop innovation');
    expect(submit.component.assetSubtitle).toBe('Patent · Crop innovation');
    const pbr = page('/pbr/assessment/2', '/assessments', { ...response, mechanismName: 'Plant Breeder’s Rights' });
    expect(pbr.component.assetSubtitle).toBe('Plant Breeder’s Rights · Crop innovation');
    const disclosure = page('/disclosures/2', '/disclosures', { disclosure: { title: 'Crop innovation' } });
    expect(disclosure.component.assetSubtitle).toBe('Crop innovation');
    const patentCase = page('/patents/cases/2', '/patent/cases', { patentCase: { title: 'Crop innovation' } });
    expect(patentCase.component.assetSubtitle).toBe('Patent · Crop innovation');
  });

  it('loads and saves the written prior-art review on the assessment page without replacing legacy data', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const assessment = { status: 'IN_PROGRESS', mechanismCode: 'PATENT' };
    const { component, get, patch } = page('/assessments/2', '/assessments', assessment);
    get.mockImplementation((path: string) => path === '/assessments/2/patent'
      ? of({ assessment: { priorArtJson: JSON.stringify({ legacySource: 'Previous search', writtenPriorArtReview: 'Existing review' }) } })
      : of(assessment));
    component.load();
    expect(component.priorArtReady).toBe(true);
    expect(component.priorArtReview).toBe('Existing review');
    expect(component.priorArtLegacyFields).toEqual({ legacySource: 'Previous search' });
    component.priorArtReview = ' Revised review ';
    component.savePriorArt();
    expect(patch).toHaveBeenCalledWith('/assessments/2/patent/prior-art', { review: 'Revised review' });
    expect(component.priorArtSaved).toBe(true);
    log.mockRestore();
  });

  it('loads saved PBR details for the unified assessment, including unanswered legacy flags', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const assessment = { status: 'SIGNED_OFF', mechanismCode: 'PBR' };
    const { component, get } = page('/assessments/2', '/assessments', assessment);
    get.mockImplementation((path: string) => path === '/assessments/2/pbr'
      ? of({ assessment: {
          varietyOverview: 'Saved variety', innovationNovelty: 'Novelty', commercialPotential: null,
          strategicAlignment: '', ownershipConfirmation: '', collaboratorRights: '', fundingAgreements: '',
          conclusion: 'NotRecommended', isClarity: null, isUniformity: false, isStability: true, isNovelty: true
        } })
      : of(assessment));
    component.load();
    expect(component.pbrReady).toBe(true);
    expect(component.assessmentEditable).toBe(false);
    expect(component.pbr.varietyOverview).toBe('Saved variety');
    expect(component.pbr.conclusion).toBe('NotRecommended');
    expect(component.pbrMissingAnswers).toEqual(['Clarity']);
    expect(component.missingCommentLabels).toContain('Assessment summary');
    expect(component.missingCommentLabels).toContain('Variety overview');
    log.mockRestore();
  });

  it('requires explicit PBR protectability answers without forcing a positive recommendation', () => {
    const { component } = page('/assessments/2', '/assessments', { status: 'IN_PROGRESS', mechanismCode: 'PBR' });
    component.pbr.conclusion = 'NotRecommended';
    expect(component.pbrMissingAnswers).toHaveLength(4);
    expect(component.pbrValid).toBe(false);
    component.pbr.isClarity = false;
    component.pbr.isUniformity = false;
    component.pbr.isStability = false;
    component.pbr.isNovelty = false;
    expect(component.pbrValid).toBe(true);
    expect(component.pbrWindows).toContain('PBR_PRIOR_VARIETY');
    component.pbr.conclusion = 'Suitable';
    expect(component.pbrValid).toBe(false);
  });

  it('allows a senior manager to return an incomplete assessment and displays the reason', () => {
    const { component, signOff } = page('/assessments/2', '/assessments', { status: 'SUBMITTED', mechanismCode: 'PBR' });
    component.decision = 'AdditionalInfoRequired';
    component.decisionComments = 'Review the prior varieties';
    expect(component.hasRequiredComments).toBe(false);
    component.signOff();
    expect(signOff).toHaveBeenCalledWith(2, { decision: 'AdditionalInfoRequired', comments: 'Review the prior varieties' });

    const returned = page('/assessments/2', '/assessments', {
      status: 'IN_PROGRESS', decision: 'AdditionalInfoRequired', decisionComments: 'Review the prior varieties'
    });
    expect(returned.component.returnedAssessmentComments).toBe('Review the prior varieties');
  });

  it('shows the specific server reason when assessment submission is blocked', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { component, post } = page('/assessments/2', '/assessments', { status: 'IN_PROGRESS', mechanismCode: 'PBR' });
    post.mockReturnValue(throwError(() => new HttpErrorResponse({
      status: 409, error: { error: { message: 'Record a written prior-variety review' } }
    })));
    component.submitAssessment();
    expect(component.error).toBe('Record a written prior-variety review');
    log.mockRestore();
  });

  it('keeps the normal heading and reports a failure when the linked name cannot load', () => {
    const { component } = page('/assessments/2/submit', '/assessments/:id/submit', { status: 'IN_PROGRESS' },
      'Submit assessment for sign-off', 'POST');
    expect(component.assetSubtitle).toBe('');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const get = vi.fn().mockReturnValue(throwError(() => new Error('unavailable')));
    const injector = Injector.create({ providers: [
      { provide: ApiService, useValue: { get } },
      { provide: AuthService, useValue: { user: { roles: ['USER'] } } },
      { provide: AssessmentService, useValue: {} },
      { provide: DocumentService, useValue: {} },
      { provide: PatentService, useValue: {} },
      { provide: Router, useValue: { url: '/assessments/2/submit' } },
      { provide: ActivatedRoute, useValue: { snapshot: { data: { endpoint: '/assessments/:id/submit', title: 'Submit assessment for sign-off', method: 'POST' }, paramMap: convertToParamMap({ id: 2 }) } } },
      { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
    ] });
    const failed = runInInjectionContext(injector, () => new WorkflowPageComponent());
    expect(failed.assetSubtitle).toBe('');
    expect(failed.error).toContain('Could not load the disclosure name');
    log.mockRestore();
  });
});
