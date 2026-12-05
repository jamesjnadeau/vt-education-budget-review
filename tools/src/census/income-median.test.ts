import { describe, expect, it } from 'vitest';

import { ACS_INCOME_BRACKETS, SF3_INCOME_BRACKETS } from './income-brackets.ts';
import { combinedMedianFromBrackets, sumMargins } from './income-median.ts';

type Bracket = { lower: number; upper: number | null; households: number };

/** Households per bracket (16 values) laid over the standard Census bounds. */
const over = (counts: readonly number[]): Bracket[] =>
  ACS_INCOME_BRACKETS.map((b, i) => ({ lower: b.lower, upper: b.upper, households: counts[i] as number }));

const sum = (...rows: number[][]): number[] =>
  (rows[0] as number[]).map((_, i) => rows.reduce((n, r) => n + (r[i] as number), 0));

describe('combinedMedianFromBrackets', () => {
  it('matches the textbook grouped-data median: L + (N/2 - F) / f * w', () => {
    // Marks 0-10:4, 10-20:8, 20-30:10, 30-40:12, 40-50:6. N = 40, N/2 = 20,
    // cumulative before the median class (20-30) F = 12, so 20 + (20 - 12) / 10 * 10 = 28.
    const median = combinedMedianFromBrackets([
      { lower: 0, upper: 10, households: 4 },
      { lower: 10, upper: 20, households: 8 },
      { lower: 20, upper: 30, households: 10 },
      { lower: 30, upper: 40, households: 12 },
      { lower: 40, upper: 50, households: 6 },
    ]);
    expect(median).toBeCloseTo(28, 10);
  });

  it('puts a median that falls exactly on a bracket boundary on that boundary', () => {
    // 50 below 10, 50 above: the 50th-percentile household sits at the seam.
    expect(
      combinedMedianFromBrackets([
        { lower: 0, upper: 10, households: 50 },
        { lower: 10, upper: 20, households: 50 },
      ]),
    ).toBe(10);
    // Same with a bracket in the middle that holds nobody.
    expect(
      combinedMedianFromBrackets([
        { lower: 0, upper: 10, households: 50 },
        { lower: 10, upper: 20, households: 0 },
        { lower: 20, upper: 30, households: 50 },
      ]),
    ).toBe(10);
  });

  it('returns null with no brackets, no households, or all zero households', () => {
    expect(combinedMedianFromBrackets([])).toBeNull();
    expect(combinedMedianFromBrackets(over(Array(16).fill(0)))).toBeNull();
  });

  it('returns null when the median falls in the open-ended top bracket', () => {
    const counts = Array(16).fill(0) as number[];
    counts[0] = 10;
    counts[15] = 90; // $200,000 or more holds 90% of households
    expect(combinedMedianFromBrackets(over(counts))).toBeNull();
  });

  it('still answers when the top bracket is occupied but the median is below it', () => {
    const counts = Array(16).fill(0) as number[];
    counts[8] = 60; // $45,000 to $49,999
    counts[15] = 40;
    const median = combinedMedianFromBrackets(over(counts)) as number;
    // N/2 = 50 of the 60 households in the bracket: 45,000 + 50/60 * 5,000.
    expect(median).toBeCloseTo(45000 + (50 / 60) * 5000, 6);
  });

  it('is unchanged by brackets given in any order', () => {
    const counts = [3, 5, 9, 14, 20, 22, 18, 11, 8, 6, 5, 4, 3, 2, 1, 1];
    const shuffled = over(counts).reverse();
    expect(combinedMedianFromBrackets(shuffled)).toBe(combinedMedianFromBrackets(over(counts)));
  });

  it('gives a median for two towns summed that lies between the two towns\' own medians', () => {
    const poor = [20, 30, 25, 20, 15, 10, 8, 6, 4, 3, 2, 1, 0, 0, 0, 0];
    const rich = [0, 0, 1, 2, 3, 4, 6, 8, 10, 14, 20, 25, 20, 15, 8, 4];
    const lo = combinedMedianFromBrackets(over(poor)) as number;
    const hi = combinedMedianFromBrackets(over(rich)) as number;
    const both = combinedMedianFromBrackets(over(sum(poor, rich))) as number;
    expect(lo).toBeLessThan(hi);
    expect(both).toBeGreaterThan(lo);
    expect(both).toBeLessThan(hi);
  });

  it('is not the mean of the two medians (that is why medians cannot be summed)', () => {
    const small = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 2, 1, 0, 0]; // 8 households, median ~ $75k
    const big = [30, 30, 30, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; // 100 households, median ~ $12k
    const a = combinedMedianFromBrackets(over(small)) as number;
    const b = combinedMedianFromBrackets(over(big)) as number;
    const both = combinedMedianFromBrackets(over(sum(small, big))) as number;
    expect(both).toBeLessThan((a + b) / 2);
  });
});

describe('cross-check against published medians (live API values)', () => {
  // 2000 SF3 P052002-P052017, Plymouth town (5002756050), read from the live API.
  // Published P053001 = 43,438. P052001 (total households) = 249.
  const PLYMOUTH_2000 = [19, 10, 28, 17, 15, 13, 14, 16, 8, 27, 31, 25, 20, 2, 2, 2];

  it('Plymouth 2000: interpolated median is within 3% of the published 43,438', () => {
    const median = combinedMedianFromBrackets(
      SF3_INCOME_BRACKETS.map((b, i) => ({ ...b, households: PLYMOUTH_2000[i] as number })),
    ) as number;
    expect(PLYMOUTH_2000.reduce((a, b) => a + b, 0)).toBe(249);
    expect(Math.abs(median - 43438) / 43438).toBeLessThan(0.03);
  });

  // ACS B19001_002E-017E and B19013_001E, read from the live API.
  const ACS: Array<{ town: string; vintage: number; counts: number[]; published: number }> = [
    { town: 'Burlington city', vintage: 2024, published: 71109,
      counts: [1307, 589, 620, 863, 556, 630, 703, 655, 537, 1107, 1676, 2038, 1382, 1337, 1588, 1916] },
    { town: 'Colchester town', vintage: 2024, published: 97891,
      counts: [162, 269, 76, 105, 307, 45, 242, 119, 364, 347, 688, 876, 777, 1013, 887, 815] },
    { town: 'Brattleboro town', vintage: 2024, published: 58241,
      counts: [229, 381, 291, 158, 312, 224, 324, 320, 268, 324, 325, 696, 607, 201, 250, 593] },
    { town: 'Montpelier city', vintage: 2024, published: 81030,
      counts: [78, 88, 101, 76, 143, 276, 84, 53, 182, 313, 317, 460, 465, 315, 398, 372] },
    { town: 'Rutland city', vintage: 2012, published: 39811,
      counts: [589, 532, 597, 702, 569, 283, 374, 441, 318, 498, 829, 811, 375, 170, 135, 51] },
    { town: 'Middlebury town', vintage: 2012, published: 48418,
      counts: [205, 188, 229, 206, 76, 81, 165, 198, 124, 276, 295, 287, 169, 145, 106, 94] },
  ];

  it('ACS towns: interpolated median is within 3% of B19013 for a handful of towns', () => {
    const errors = ACS.map(({ town, vintage, counts, published }) => {
      const median = combinedMedianFromBrackets(
        ACS_INCOME_BRACKETS.map((b, i) => ({ ...b, households: counts[i] as number })),
      ) as number;
      return { town, vintage, error: Math.abs(median - published) / published };
    });
    const worst = errors.reduce((a, b) => (b.error > a.error ? b : a));
    expect(worst.error, `${worst.town} ${worst.vintage}`).toBeLessThan(0.03);
  });

  it('Granville + Hancock 2024 summed: a median between the two towns\' medians', () => {
    const granville = [19, 1, 31, 4, 3, 4, 8, 12, 11, 9, 28, 16, 17, 30, 11, 2];
    const hancock = [4, 2, 3, 8, 4, 2, 0, 9, 0, 1, 71, 26, 22, 7, 30, 21];
    const g = combinedMedianFromBrackets(over(granville)) as number;
    const h = combinedMedianFromBrackets(over(hancock)) as number;
    const both = combinedMedianFromBrackets(over(sum(granville, hancock))) as number;
    expect(both).toBeGreaterThan(Math.min(g, h));
    expect(both).toBeLessThan(Math.max(g, h));
  });
});

describe('sumMargins', () => {
  it('is the square root of the sum of the squares', () => {
    expect(sumMargins([3, 4])).toBe(5);
    expect(sumMargins([117, 92, 0])).toBeCloseTo(Math.sqrt(117 ** 2 + 92 ** 2), 10);
  });

  it('one margin is itself', () => {
    expect(sumMargins([22])).toBe(22);
  });

  it('is null if any margin is null (a missing margin cannot be guessed)', () => {
    expect(sumMargins([3, null, 4])).toBeNull();
    expect(sumMargins([null])).toBeNull();
  });

  it('is null for an empty list', () => {
    expect(sumMargins([])).toBeNull();
  });
});
