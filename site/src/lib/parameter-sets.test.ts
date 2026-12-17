import { describe, expect, it } from 'vitest';

import { countStatutoryParameters, isFoundationSet, parameterSetLabel } from './parameter-sets.ts';

function set(file: string, unverified: number, total: number, fiscalYear = 2030) {
  return { file, fiscal_year: fiscalYear, unverified_count: unverified, parameters: new Array(total).fill(null) };
}

const SETS = [
  set('model/parameters/fy2025.yaml', 0, 27, 2025),
  set('model/parameters/fy2026.yaml', 0, 25, 2026),
  set('model/parameters/fy2027.yaml', 0, 27, 2027),
  set('model/parameters/fy2030-small-sparse.yaml', 12, 29),
  set('model/parameters/fy2030-foundation.yaml', 21, 21),
];

describe('isFoundationSet', () => {
  it('is true only for the foundation formula file', () => {
    expect(isFoundationSet(SETS[4]!)).toBe(true);
    for (const s of SETS.slice(0, 4)) expect(isFoundationSet(s), s.file).toBe(false);
  });
});

describe('countStatutoryParameters', () => {
  it('leaves the foundation set out and still counts every other set', () => {
    expect(countStatutoryParameters(SETS)).toEqual({ unverified: 12, total: 108 });
  });

  it('gives the same answer whether or not the foundation set is present', () => {
    expect(countStatutoryParameters(SETS)).toEqual(countStatutoryParameters(SETS.slice(0, 4)));
  });

  it('counts a foundation set alone as nothing', () => {
    expect(countStatutoryParameters([SETS[4]!])).toEqual({ unverified: 0, total: 0 });
  });
});

describe('parameterSetLabel', () => {
  it('keeps the plain year for a main year file', () => {
    expect(parameterSetLabel(SETS[2]!)).toBe('FY2027');
  });

  it('tells the two FY2030 files apart', () => {
    expect(parameterSetLabel(SETS[4]!)).toBe('FY2030, the foundation formula if it starts (not law yet)');
    expect(parameterSetLabel(SETS[3]!)).toBe('FY2030, small and sparse school grants (not law yet)');
  });

  it('does not hide a file with an unknown suffix', () => {
    expect(parameterSetLabel(set('model/parameters/fy2031-other.yaml', 0, 1, 2031))).toBe('FY2031 (other.yaml)');
  });
});
