import { describe, expect, it } from 'vitest';

import { countStatutoryParameters, isForecastSet, isFoundationSet, isRecommendationSet, parameterSetLabel } from './parameter-sets.ts';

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

  it('leaves out a year whose yield is not set yet, so its draft numbers do not swell the count', () => {
    const fy2028 = {
      file: 'model/parameters/fy2028.yaml',
      fiscal_year: 2028,
      unverified_count: 25,
      parameters: [{ key: 'yield.property_dollar_equivalent', value: null }, ...new Array(24).fill(null)],
    };
    expect(countStatutoryParameters([...SETS, fy2028])).toEqual(countStatutoryParameters(SETS));
  });

  it('still counts a year whose yield is set', () => {
    const fy2027 = { ...SETS[2]!, unverified_count: 1, parameters: [{ key: 'yield.property_dollar_equivalent', value: 9401 }] };
    expect(countStatutoryParameters([fy2027])).toEqual({ unverified: 1, total: 1 });
  });
});

describe('isForecastSet', () => {
  it('is true only when the property yield has no value', () => {
    expect(isForecastSet({ parameters: [{ key: 'yield.property_dollar_equivalent', value: null }] })).toBe(true);
    expect(isForecastSet({ parameters: [{ key: 'yield.property_dollar_equivalent', value: 9401 }] })).toBe(false);
    expect(isForecastSet(SETS[0]!)).toBe(false);
  });
});

describe('parameterSetLabel', () => {
  it('keeps the plain year for a main year file', () => {
    expect(parameterSetLabel(SETS[2]!)).toBe('FY2027');
  });

  it('says a main year file is a forecast when its yield is not set', () => {
    const fy2028 = { file: 'model/parameters/fy2028.yaml', fiscal_year: 2028, parameters: [{ key: 'yield.property_dollar_equivalent', value: null }] };
    expect(parameterSetLabel(fy2028)).toBe('FY2028 (the state has not set its yields yet)');
  });

  it('tells the two FY2030 files apart', () => {
    expect(parameterSetLabel(SETS[4]!)).toBe('FY2030, the foundation formula if it starts (not law yet)');
    expect(parameterSetLabel(SETS[3]!)).toBe('FY2030, small and sparse school grants (not law yet)');
  });

  it('does not hide a file with an unknown suffix', () => {
    expect(parameterSetLabel(set('model/parameters/fy2031-other.yaml', 0, 1, 2031))).toBe('FY2031 (other.yaml)');
  });
});

describe('the AIR recommended formula set', () => {
  const air = set('model/parameters/fy2030-air-recommended.yaml', 14, 14);

  it('is a recommendation set, and no other file is', () => {
    expect(isRecommendationSet(air)).toBe(true);
    for (const s of SETS) expect(isRecommendationSet(s), s.file).toBe(false);
  });

  it('is labelled as a recommendation, not law', () => {
    expect(parameterSetLabel(air)).toBe('FY2030, the AIR recommended formula (a report’s recommendation, not law)');
  });

  it('is left out of the count of numbers the homestead calculations draw on', () => {
    expect(countStatutoryParameters([...SETS, air])).toEqual(countStatutoryParameters(SETS));
  });
});
