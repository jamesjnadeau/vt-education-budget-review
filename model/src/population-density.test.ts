import { describe, expect, it } from 'vitest';

import { densityYearFor, SPARSITY_YEARS_BEFORE_FISCAL_YEAR } from './population-density.ts';

describe('densityYearFor', () => {
  it('densityYearFor gives 2022 for FY2025, 2023 for FY2026, 2024 for FY2027', () => {
    expect(SPARSITY_YEARS_BEFORE_FISCAL_YEAR).toBe(3);
    expect(densityYearFor(2025)).toBe(2022);
    expect(densityYearFor(2026)).toBe(2023);
    expect(densityYearFor(2027)).toBe(2024);
  });
});
