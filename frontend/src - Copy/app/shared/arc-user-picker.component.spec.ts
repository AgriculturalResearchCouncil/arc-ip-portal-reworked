import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../core/api/api.service';
import { ArcUserPickerComponent } from './arc-user-picker.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

function picker(get: ReturnType<typeof vi.fn>) {
  const injector = Injector.create({ providers: [
    { provide: ApiService, useValue: { get } },
    { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } }
  ] });
  return runInInjectionContext(injector, () => new ArcUserPickerComponent());
}

describe('ARC user picker', () => {
  afterEach(() => vi.useRealTimers());

  it('debounces directory searches and cancels outdated results', () => {
    vi.useFakeTimers();
    const first = new Subject<{ users: Array<{ username: string; name: string }>; truncated: boolean }>();
    const get = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(of({
      users: [{ username: 'second', name: 'Second' }], truncated: true
    }));
    const component = picker(get);
    component.onInput('first');
    vi.advanceTimersByTime(350);
    component.onInput('second');
    first.next({ users: [{ username: 'first', name: 'First' }], truncated: false });
    expect(component.results).toEqual([]);
    vi.advanceTimersByTime(350);
    expect(get).toHaveBeenLastCalledWith('/users/directory/search', { search: 'second' });
    expect(component.results[0].username).toBe('second');
    expect(component.truncated).toBe(true);
    const selected = vi.spyOn(component.selected, 'emit');
    component.select(component.results[0]);
    expect(selected).toHaveBeenLastCalledWith(expect.objectContaining({ username: 'second' }));
    expect(component.results).toEqual([]);
    component.ngOnDestroy();
  });

  it('reports directory failures while allowing manual input', () => {
    vi.useFakeTimers();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const component = picker(vi.fn().mockReturnValue(throwError(() => new Error('offline'))));
    component.onInput('external');
    vi.advanceTimersByTime(350);
    expect(component.error).toContain('Could not search');
    expect(component.value).toBe('external');
    component.ngOnDestroy();
    log.mockRestore();
  });
});
