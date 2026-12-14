import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { LoginComponent } from './login.component';

vi.mock('@ionic/angular', () => ({ IonicModule: class IonicModule {} }));

function login(returnUrl: string) {
  const navigateByUrl = vi.fn();
  const injector = Injector.create({ providers: [
    { provide: FormBuilder, useValue: new FormBuilder() },
    { provide: AuthService, useValue: { login: vi.fn().mockReturnValue(of({})) } },
    { provide: Router, useValue: { navigateByUrl } },
    { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ returnUrl }) } } }
  ] });
  const component = runInInjectionContext(injector, () => new LoginComponent());
  component.form.setValue({ username: 'test', password: 'test' });
  component.submit();
  return navigateByUrl;
}

describe('login return link', () => {
  it('returns to the requested internal record after sign-in', () => {
    expect(login('/assessments/7')).toHaveBeenCalledWith('/assessments/7');
  });

  describe('login help sections', () => {
    it('keeps instructions, contacts and support collapsed with usable contact links', () => {
      const source = readFileSync(new URL('./login.component.ts', import.meta.url), 'utf8');
      const sections = [...source.matchAll(/<details\b([^>]*)>([\s\S]*?)<\/details>/g)];
      expect(sections).toHaveLength(3);
      for (const section of sections) {
        expect(section[1]).not.toMatch(/\bopen\b/);
      }
      expect(sections[0][2]).toContain('How to Log In');
      expect(sections[1][2]).toContain('Primary Contacts');
      expect(sections[1][2]).toContain('href="mailto:ncubez@arc.agric.za"');
      expect(sections[2][2]).toContain('Support');
      expect(sections[2][2]).toContain('href="mailto:enquiry@arc.agric.za"');
      expect(sections[2][2]).toContain('href="tel:+27124279700"');
    });
  });

  it('does not navigate to external or protocol-relative return URLs', () => {
    for (const value of ['https://example.test', '//example.test', '/\\example.test']) {
      expect(login(value)).toHaveBeenCalledWith('/');
    }
  });
});
