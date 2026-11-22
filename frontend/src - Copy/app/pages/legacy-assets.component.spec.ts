import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../core/api/api.service';
import { LegacyAssetsComponent } from './legacy-assets.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

function componentWith(get: ReturnType<typeof vi.fn>): LegacyAssetsComponent {
  const injector = Injector.create({ providers: [
    { provide: ApiService, useValue: { get } },
    { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
  ] });
  return runInInjectionContext(injector, () => new LegacyAssetsComponent());
}

describe('IP Asset Register', () => {
  it('loads pages, searches from the first page, and opens an asset', () => {
    const asset = { recordId: 'legacy:abc', source: 'LEGACY', sourceRecordId: 'abc', recordType: 'PATENT', title: 'Test', status: null };
    const get = vi.fn().mockReturnValueOnce(of({ items: [asset], page: 1, total: 51, hasMore: true }))
      .mockReturnValueOnce(of({ items: [asset], page: 2, total: 51, hasMore: false }))
      .mockReturnValueOnce(of({ items: [asset], page: 1, total: 1, hasMore: false }))
      .mockReturnValueOnce(of({ asset: { ...asset, description: 'Details' } }));
    const component = componentWith(get);
    component.ngOnInit();
    expect(get).toHaveBeenLastCalledWith('/asset-register', { page: 1, pageSize: 50, search: '', source: 'ALL', recordType: '', status: '' });
    expect(component.total).toBe(51);
    component.load(2);
    expect(component.page).toBe(2);
    component.searchText = '  patent  ';
    component.search();
    expect(get).toHaveBeenLastCalledWith('/asset-register', { page: 1, pageSize: 50, search: 'patent', source: 'ALL', recordType: '', status: '' });
    component.open('legacy:abc');
    expect(get).toHaveBeenLastCalledWith('/asset-register/legacy%3Aabc');
    expect(component.selected?.description).toBe('Details');
    expect(component.detailId).toBe('legacy:abc');
    component.closeDetails();
    expect(component.detailId).toBeNull();
    expect(component.selected).toBeNull();
  });

  it('reports list and detail errors, and prevents overlapping requests', () => {
    const pending = new Subject<{ items: []; page: number; total: number; hasMore: boolean }>();
    const get = vi.fn().mockReturnValueOnce(pending)
      .mockReturnValueOnce(throwError(() => new Error('unavailable')))
      .mockReturnValueOnce(throwError(() => new Error('unavailable')));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const component = componentWith(get);
      component.ngOnInit();
      component.load(2);
      component.open('abc');
      expect(get).toHaveBeenCalledTimes(1);
      pending.next({ items: [], page: 1, total: 0, hasMore: false });
      component.load(2);
      expect(component.page).toBe(1);
      expect(component.error).toContain('Could not load');
      component.open('abc');
      expect(component.detailError).toContain('Could not load');
      expect(component.detailLoading).toBe(false);
    } finally {
      log.mockRestore();
    }
  });
});
