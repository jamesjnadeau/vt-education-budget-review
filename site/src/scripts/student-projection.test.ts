import { describe, expect, it } from 'vitest';

import { offerProjection, projectedCounts, studentsLine, type ProjectionOffer, type TownProjections } from './student-projection.ts';

const YEARS = [2029, 2030, 2031, 2032, 2033, 2034];
const flat = (mid: number, low = mid, high = mid) => Object.fromEntries(YEARS.map((y) => [y, { mid, low, high }]));
const DATA: TownProjections = {
  start: { fiscal_year: 2028, status: 'preliminary' },
  years: YEARS,
  districts: {
    'ud/big': { base: { '2025': 1050, '2026': 1000, '2027': 980 }, students: flat(900, 880, 920) },
    'ud/mid': { base: { '2025': 510, '2026': 500, '2027': 490 }, students: flat(480, 470, 490) },
    'ud/tiny': { base: { '2025': null, '2026': 75, '2027': 70 }, students: flat(75, 75, 75) },
  },
  ranges: [
    { below: 100, by_years_ahead: [0.05, 0.1, 0.15, 0.2, 0.25, 0.3] },
    { below: 300, by_years_ahead: [0.05, 0.08, 0.1, 0.12, 0.14, 0.15] },
    { below: 1000, by_years_ahead: [0.03, 0.05, 0.055, 0.06, 0.07, 0.072] },
    { below: null, by_years_ahead: [0.02, 0.03, 0.04, 0.047, 0.049, 0.05] },
  ],
};
const name = (slug: string): string => ({ 'ud/big': 'Big', 'ud/none': 'Ferdinand', 'ud/tiny': 'Tiny' })[slug] ?? slug;
const offer = (districts: string[], year: number | null = 2026): ProjectionOffer => offerProjection(DATA, districts, year, name);
const ok = (o: ProjectionOffer): Extract<ProjectionOffer, { ok: true }> => {
  if (!o.ok) throw new Error(o.reason);
  return o;
};

describe('offerProjection', () => {
  it('adds the districts up before it divides', () => {
    expect(ok(offer(['ud/big', 'ud/mid'])).factor[2034]).toBeCloseTo(1380 / 1500, 9);
  });

  it('divides by the count for the budget year loaded', () => {
    expect(ok(offer(['ud/big'], 2025)).factor[2034]).toBeCloseTo(900 / 1050, 9);
    expect(ok(offer(['ud/big'], 2027)).factor[2034]).toBeCloseTo(900 / 980, 9);
  });

  it('widens the birth cases by the past miss for the group’s size today and the years ahead', () => {
    const o = ok(offer(['ud/big', 'ud/mid']));
    expect(o.low[2034]).toBeCloseTo((1350 / 1500) * 0.95, 9); // 1,000 or more, 6 years ahead
    expect(o.high[2034]).toBeCloseTo((1410 / 1500) * 1.05, 9);
    expect(o.high[2030]).toBeCloseTo((1410 / 1500) * 1.03, 9); // 2 years ahead
    expect(ok(offer(['ud/mid'])).low[2034]).toBeCloseTo((470 / 500) * (1 - 0.072), 9); // 300 to 999
  });

  it('refuses, and says why', () => {
    const why = (o: ProjectionOffer): string | null => (o.ok ? null : o.reason);
    expect(why(offer([]))).toBe('Load a district first to use our projection.');
    expect(why(offer(['ud/big'], 2028))).toBe('Our projection works with budget years 2025 to 2027.');
    expect(why(offer(['ud/big'], null))).toBe('Our projection works with budget years 2025 to 2027.');
    expect(why(offer(['ud/big', 'ud/none']))).toBe('We have no projection for Ferdinand.');
    expect(why(offer(['ud/tiny'], 2025))).toBe('We have no projection for Tiny.');
    expect(why(offerProjection(null, ['ud/big'], 2026, name))).toBe('We have no projection for Big.');
  });
});

describe('studentsLine', () => {
  it('gives a rounded count, today’s count and the likely range', () => {
    const o = ok(offer(['ud/big', 'ud/mid']));
    expect(studentsLine(o, 2034, 1500)).toEqual({
      rangeOnly: false,
      main: 'Students in 2034: about 1,380 (1,500 today)',
      range: 'Likely between 1,280 and 1,480. In past tests, about 4 out of 5 landed in a range this wide.',
    });
  });

  it('applies the change to the count in the boxes, when the reader edited it', () => {
    expect(studentsLine(ok(offer(['ud/big', 'ud/mid'])), 2034, 2000).main).toBe('Students in 2034: about 1,840 (2,000 today)');
  });

  it('shows only a range for a group under 100 today, even one that grows past it', () => {
    expect(studentsLine(ok(offer(['ud/tiny'])), 2034, 75)).toEqual({
      rangeOnly: true,
      main: 'Students in 2034: likely between 53 and 98 (75 today)',
      range: 'This is too few students for one number. Small groups are hard to project.',
    });
    expect(studentsLine(ok(offer(['ud/tiny'])), 2034, 150).main).toContain('likely between');
    expect(studentsLine(ok(offer(['ud/big'])), 2034, 60).main).toContain('likely between');
  });

  it('never prints a number in the exact counts for a group under 100', () => {
    expect(projectedCounts(ok(offer(['ud/tiny'])), 2034, 75)).toMatchObject({ mid: null });
    expect(projectedCounts(ok(offer(['ud/big'])), 2034, 1000).mid).toBeCloseTo(900, 9);
  });
});
