import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export function wordCountLimit(maximum: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const words = String(control.value ?? '').trim().split(/\s+/).filter(Boolean).length;
    return words > maximum ? { wordCount: { maximum, actual: words } } : null;
  };
}

export function contributionTotal(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (!Array.isArray(control.value)) return { contributionTotal: { expected: 100, actual: null } };
    const total = control.value.reduce((sum: number, value: unknown) => sum + Number(value), 0);
    return Math.abs(total - 100) < 0.001 ? null : { contributionTotal: { expected: 100, actual: total } };
  };
}
