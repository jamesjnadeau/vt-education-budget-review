import { describe, expect, it } from 'vitest';

import {
  densityOverMunicipalities,
  densityYearFor,
  sparsityArea,
  SPARSITY_YEARS_BEFORE_FISCAL_YEAR,
} from './population-density.ts';

describe('densityOverMunicipalities', () => {
  const part = (municipality: string, population: number, land_sq_mi: number, water_sq_mi: number) => ({
    municipality,
    population,
    land_sq_mi,
    water_sq_mi,
  });

  it('densityOverMunicipalities counts a municipality once: Barton ID and Orleans ID with Barton give Barton’s figure', () => {
    // Two village entries carry their whole town's figures: Barton counted twice would still give
    // 66.7 here, so add a third town to show the double count would move the figure.
    expect(densityOverMunicipalities([part('Barton', 2800, 40, 2), part('Barton', 2800, 40, 2)])).toBe(66.7);
    expect(
      densityOverMunicipalities([part('Barton', 2800, 40, 2), part('Barton', 2800, 40, 2), part('Glover', 1000, 38, 0)]),
    ).toBe(47.5); // (2,800 + 1,000) / (42 + 38); counting Barton twice would give 6,600 / 122 = 54.1
  });

  it('the last entry for a municipality wins, as the combiner’s map does', () => {
    expect(densityOverMunicipalities([part('Barton', 1000, 10, 0), part('Barton', 2000, 10, 0)])).toBe(200);
  });

  it('rounds to 1 decimal: 5,496 people over 100 sq mi is 55.0', () => {
    expect(densityOverMunicipalities([part('A', 5496, 100, 0)])).toBe(55);
    expect(densityOverMunicipalities([part('A', 5494, 100, 0)])).toBe(54.9);
  });

  it('adds water to land', () => {
    expect(densityOverMunicipalities([part('A', 1000, 20, 5)])).toBe(40);
  });

  it('is null with no parts or zero area', () => {
    expect(densityOverMunicipalities([])).toBeNull();
    expect(densityOverMunicipalities([part('A', 1000, 0, 0)])).toBeNull();
  });
});

describe('sparsityArea', () => {
  it('sparsityArea adds land and water', () => {
    expect(sparsityArea({ land_sq_mi: 41.587, water_sq_mi: 7.401 })).toBeCloseTo(48.988, 9);
    expect(sparsityArea({ land_sq_mi: 10, water_sq_mi: 0 })).toBe(10);
  });
});

describe('densityYearFor', () => {
  it('densityYearFor gives 2022 for FY2025, 2023 for FY2026, 2024 for FY2027', () => {
    expect(SPARSITY_YEARS_BEFORE_FISCAL_YEAR).toBe(3);
    expect(densityYearFor(2025)).toBe(2022);
    expect(densityYearFor(2026)).toBe(2023);
    expect(densityYearFor(2027)).toBe(2024);
  });
});
