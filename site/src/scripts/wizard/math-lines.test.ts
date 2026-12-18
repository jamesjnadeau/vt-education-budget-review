import { describe, expect, it } from 'vitest';

import { linePath } from './math-lines.ts';

describe('linePath', () => {
  it('runs a curve from the box to the row, level at both ends', () => {
    expect(linePath(0, 10, 100, 50)).toBe('M0,10 C50,10 50,50 100,50');
  });

  it('rounds to one decimal place', () => {
    expect(linePath(0.04, 10.26, 100.56, 50.01)).toBe('M0,10.3 C50.3,10.3 50.3,50 100.6,50');
  });

  it('curves back when the row is above the box', () => {
    expect(linePath(200, 300, 400, 20)).toBe('M200,300 C300,300 300,20 400,20');
  });
});
