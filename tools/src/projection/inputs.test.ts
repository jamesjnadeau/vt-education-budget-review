import { describe, expect, it } from 'vitest';

import { findDoubledSchools, loadProjectionInputs, type GradeGroup } from './inputs.ts';

const inputs = loadProjectionInputs();
const sum = (xs: Iterable<number>): number => [...xs].reduce((a, b) => a + b, 0);
const count = (groups: readonly GradeGroup[]): number => sum(groups.map((g) => g.count));
const total = (m: ReadonlyMap<string, readonly GradeGroup[]>): number => sum([...m.values()].map(count));

describe('statewide grade counts', () => {
  it('collapses the early years\u2019 repeated rows', () => {
    expect(sum(inputs.stateGrades.get(2026) ?? [])).toBe(68199);
    expect(sum(inputs.stateGrades.get(2004) ?? [])).toBe(91840);
  });

  it('finds the 10 schools the 2017-18 file counts twice, and leaves them out of the clean years', () => {
    expect(inputs.doubledSchools).toEqual(['PS033', 'PS056', 'PS091', 'PS181', 'PS232', 'PS233', 'PS258', 'PS305', 'PS331', 'PS357']);
    expect([...inputs.stateGradesClean.keys()]).toEqual([2017, 2018, 2019]);
    expect(sum(inputs.stateGradesClean.get(2018) ?? [])).toBeLessThan(78154 - 4000);
  });

  it('does not call a school doubled when it only grew, or has no year beside it', () => {
    const school = (a: number, b: number, c: number) => new Map([[2017, [a]], [2018, [b]], [2019, [c]]]);
    expect(findDoubledSchools(new Map([['GREW', school(100, 200, 200)], ['TWICE', school(100, 200, 100)], ['NEW', new Map([[2018, [200]]])]]))).toEqual(['TWICE']);
  });
});

describe('births', () => {
  it('uses the average of the last three years for a year not yet published, never the last year again', () => {
    expect(inputs.births(null, 2027, 1)).toBeCloseTo((5312 + 5062 + 5023) / 3, 6);
    expect(inputs.births(null, 2027, 0.9)).toBeCloseTo((0.9 * (5312 + 5062 + 5023)) / 3, 6);
  });

  it('leaves a published year alone whatever the birth case', () => {
    expect(inputs.births(null, 2024, 0.9)).toBe(5023);
  });

  it('uses the first year for any year before it', () => expect(inputs.births(null, 2007, 1)).toBe(6109));

  it('adds Essex (91) and Essex Junction (104) together', () => expect(inputs.births('essex', 2024, 1)).toBe(195));

  it('throws for a place with no birth row instead of calling it 0', () => {
    expect(() => inputs.births('atlantis', 2020, 1)).toThrow(/atlantis/);
  });
});

describe('town counts', () => {
  it('reads both AOE calculators whole', () => {
    expect(inputs.calculators.get(2028)?.size).toBe(248);
    expect(total(inputs.calculators.get(2028) ?? new Map())).toBeCloseTo(79076.4, 1);
    expect(total(inputs.calculators.get(2026) ?? new Map())).toBeCloseTo(82460.3, 1);
  });

  it('leaves out a town-year with any count AOE withheld', () => {
    const withYear = (y: number): number => [...inputs.townYears.values()].filter((v) => v.has(y)).length;
    // Somerset is only in the last of the older files.
    expect([2019, 2022, 2023].map(withYear)).toEqual([249, 249, 250]);
    expect([2024, 2025, 2026].map(withYear)).toEqual([169, 171, 167]);
  });

  it('knows each unit\u2019s supervisory union', () => {
    expect(inputs.supervisoryUnion.get('burlington')).toBe('su/burlington');
    expect(new Set(inputs.supervisoryUnion.values()).size).toBeGreaterThan(45);
  });

  it('says why a place with students is not projected', () => {
    const towns = inputs.notProjected.map((x) => x.town);
    expect(towns).toContain('town/ferdinand');
    for (const x of inputs.notProjected) expect(x.reason.length).toBeGreaterThan(10);
  });
});
