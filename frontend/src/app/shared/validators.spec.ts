import '@angular/compiler';
import { FormControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { contributionTotal, wordCountLimit } from './validators';

describe('wordCountLimit', () => {
  it('accepts text at the maximum word count', () => {
    expect(wordCountLimit(2)(new FormControl('new variety'))).toBeNull();
  });

  it('rejects text above the maximum word count', () => {
    expect(wordCountLimit(2)(new FormControl('new plant variety'))).toEqual({
      wordCount: { maximum: 2, actual: 3 }
    });
  });
});

describe('contributionTotal', () => {
  it('accepts inventor contributions that total 100 percent', () => {
    expect(contributionTotal()(new FormControl([25, 75]))).toBeNull();
  });

  it('rejects contributions that do not total 100 percent', () => {
    expect(contributionTotal()(new FormControl([20, 70]))).toEqual({
      contributionTotal: { expected: 100, actual: 90 }
    });
  });
});
