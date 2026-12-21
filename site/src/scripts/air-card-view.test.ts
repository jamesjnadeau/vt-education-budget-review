import { describe, expect, it } from 'vitest';

import { readTyped, typedCountsFrom } from './air-card-view.ts';

describe('readTyped', () => {
  it('treats an empty box as blank, not as 0', () => {
    expect(readTyped('')).toEqual({ value: null, invalid: false });
    expect(readTyped('   ')).toEqual({ value: null, invalid: false });
  });
  it('accepts 0 and positive numbers', () => {
    expect(readTyped('0')).toEqual({ value: 0, invalid: false });
    expect(readTyped('12.5')).toEqual({ value: 12.5, invalid: false });
  });
  it('refuses a negative or a non-number, and says so', () => {
    expect(readTyped('-1')).toEqual({ value: null, invalid: true });
    expect(readTyped('abc')).toEqual({ value: null, invalid: true });
    expect(readTyped('Infinity')).toEqual({ value: null, invalid: true });
  });
});

describe('typedCountsFrom', () => {
  it('maps the six boxes in order to four special education tiers and two CTE tiers', () => {
    expect(typedCountsFrom(['1', '2', '3', '4', '5', '6'])).toEqual({ sped: [1, 2, 3, 4], cteStandard: 5, cteHigh: 6 });
  });
  it('leaves a bad or missing box out', () => {
    expect(typedCountsFrom(['x', '', '3'])).toEqual({ sped: [null, null, 3, null], cteStandard: null, cteHigh: null });
  });
});
