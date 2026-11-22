import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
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

  it('does not navigate to external or protocol-relative return URLs', () => {
    for (const value of ['https://example.test', '//example.test', '/\\example.test']) {
      expect(login(value)).toHaveBeenCalledWith('/');
    }
  });
});
