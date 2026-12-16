import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import {
  fiscalYearIndex,
  fiscalYearQuarters,
  lastQuarter,
  latestFullFiscalYear,
  restate,
  type DeflatorRecord,
} from './deflator.ts';

const WAREHOUSE_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'warehouse',
  'bea-deflator',
  'state-local-deflator.yaml',
);

/** The real warehouse record: a normal tracked file, so a missing file is a failure. */
function loadReal(): DeflatorRecord {
  return parseYaml(readFileSync(WAREHOUSE_FILE, 'utf8')) as DeflatorRecord;
}

/** A small inline series built from the pinned real values (2024Q3 to 2026Q3). */
function inline(quarters: Record<string, number>): DeflatorRecord {
  return {
    series: { id: 'TEST', table: 'test', name: 'test series', base: '2017=100' },
    released: '2026-11-25',
    credit: 'Source: U.S. Bureau of Economic Analysis',
    source: 'inline',
    quarters,
  };
}

// FY2025 = 2024Q3..2025Q2; FY2026 = 2025Q3..2026Q2. 2026Q3 starts FY2027 (incomplete).
const SMALL = inline({
  '2024Q3': 131.29,
  '2024Q4': 131.7,
  '2025Q1': 132.5,
  '2025Q2': 132.51,
  '2025Q3': 134.0,
  '2025Q4': 135.5,
  '2026Q1': 137.0,
  '2026Q2': 139.164,
  '2026Q3': 142.997,
});

describe('fiscalYearQuarters', () => {
  it('lists the four quarters of a fiscal year, July to June', () => {
    expect(fiscalYearQuarters(2026)).toEqual(['2025Q3', '2025Q4', '2026Q1', '2026Q2']);
  });
});

describe('fiscalYearIndex', () => {
  it('is the mean of the four quarters (inline series)', () => {
    expect(fiscalYearIndex(SMALL, 2025)).toBeCloseTo((131.29 + 131.7 + 132.5 + 132.51) / 4, 9);
    expect(fiscalYearIndex(SMALL, 2026)).toBeCloseTo((134.0 + 135.5 + 137.0 + 139.164) / 4, 9);
  });

  it('is null when any quarter is missing (FY2027 has only 2026Q3)', () => {
    expect(fiscalYearIndex(SMALL, 2027)).toBeNull();
    expect(fiscalYearIndex(SMALL, 1990)).toBeNull();
  });

  it('matches the pinned real values', () => {
    const real = loadReal();
    expect(fiscalYearIndex(real, 2025)).toBeCloseTo(132.00075, 5);
    expect(fiscalYearIndex(real, 2026)).toBeCloseTo(136.416, 5);
    expect(fiscalYearIndex(real, 2027)).toBeNull();
  });
});

describe('latestFullFiscalYear', () => {
  it('is 2026 for the real record', () => {
    expect(latestFullFiscalYear(loadReal())).toBe(2026);
  });

  it('is 2025 when the quarters stop after 2025Q2', () => {
    const q = Object.fromEntries(Object.entries(SMALL.quarters).filter(([k]) => k <= '2025Q2'));
    expect(latestFullFiscalYear(inline(q))).toBe(2025);
  });

  it('is null with no quarters, or with no full fiscal year', () => {
    expect(latestFullFiscalYear(inline({}))).toBeNull();
    expect(latestFullFiscalYear(inline({ '2025Q3': 1, '2025Q4': 1, '2026Q1': 1 }))).toBeNull();
  });

  it('is 2025 when the last quarter is Q1 (2026Q1) or Q4 (2025Q4)', () => {
    const upTo = (last: string) =>
      inline(Object.fromEntries(Object.entries(SMALL.quarters).filter(([k]) => k <= last)));
    expect(latestFullFiscalYear(upTo('2026Q1'))).toBe(2025);
    expect(latestFullFiscalYear(upTo('2025Q4'))).toBe(2025);
  });

  it('skips a year with a gap quarter and falls back to the last whole year', () => {
    // 2026Q3 exists, but FY2026 lacks 2026Q1, so FY2025 is the latest full year.
    const { '2026Q1': _gap, ...rest } = SMALL.quarters;
    expect(latestFullFiscalYear(inline(rest))).toBe(2025);
  });
});

describe('restate', () => {
  it('rounds up to a whole dollar: 15,033 in FY2025 dollars is 15,536 in FY2026 dollars', () => {
    expect(restate(15033, 2025, 2026, loadReal(), { roundUp: true })).toBe(15536);
  });

  it('keeps the fraction without roundUp', () => {
    expect(restate(15033, 2025, 2026, loadReal())).toBeCloseTo(15535.8339, 3);
  });

  it('is null when either year is incomplete', () => {
    const real = loadReal();
    expect(restate(100, 2025, 2027, real)).toBeNull();
    expect(restate(100, 2027, 2025, real)).toBeNull();
  });

  it('is the amount itself when both years are the same', () => {
    expect(restate(15033, 2025, 2025, loadReal())).toBeCloseTo(15033, 9);
  });

  it('ignores float noise below 1e-9 when rounding up', () => {
    const real = loadReal();
    // Same year both ways: 63 × 132.00074999999998 ÷ 132.00074999999998 is 63.00000000000001.
    const raw = restate(63, 2025, 2025, real);
    expect(raw).not.toBe(63);
    expect(raw).toBeCloseTo(63, 9);
    expect(restate(63, 2025, 2025, real, { roundUp: true })).toBe(63);
    // A real fraction still rounds up.
    expect(restate(63.5, 2025, 2025, real, { roundUp: true })).toBe(64);
  });

  it('rounds a small fraction UP, never to the nearest (63.2 is 64, not 63)', () => {
    const real = loadReal();
    expect(restate(63.2, 2025, 2025, real, { roundUp: true })).toBe(64);
    expect(restate(63.01, 2025, 2025, real, { roundUp: true })).toBe(64);
    // Inline: 100 in FY2025 dollars at ratio 1.1 is 110.00000000000001 or so; 101 is 111.1.
    const flat = inline({
      '2024Q3': 100, '2024Q4': 100, '2025Q1': 100, '2025Q2': 100,
      '2025Q3': 110, '2025Q4': 110, '2026Q1': 110, '2026Q2': 110,
    });
    expect(restate(101, 2025, 2026, flat, { roundUp: true })).toBe(112);
  });

  it('pins the noise guard: above float noise (1e-13), below a real fraction (1e-3)', () => {
    const real = loadReal();
    // 15889 × idx ÷ idx exceeds 15889 by one float step (about 1.8e-12). A guard of 1e-13 is
    // lost in rounding at this size and would give 15890. (1e-12 happens to absorb it.)
    const raw = restate(15889, 2025, 2025, real);
    expect(raw).toBeGreaterThan(15889);
    expect(raw! - 15889).toBeLessThan(1e-9);
    expect(restate(15889, 2025, 2025, real, { roundUp: true })).toBe(15889);
    // A true fraction of one millionth must still round up (a guard of 1e-3 would not).
    expect(restate(63.000001, 2025, 2025, real, { roundUp: true })).toBe(64);
  });

  it('returns a plain 0, not -0, for a zero amount', () => {
    const real = loadReal();
    expect(restate(0, 2025, 2026, real, { roundUp: true })).toBe(0); // toBe uses Object.is
    expect(restate(0, 2025, 2026, real)).toBe(0);
  });
});

describe('lastQuarter', () => {
  it('is 2026Q3 for the real record', () => {
    expect(lastQuarter(loadReal())).toBe('2026Q3');
  });

  it('is the latest quarter even if keys are out of order', () => {
    expect(lastQuarter(inline({ '2026Q1': 1, '2024Q4': 1, '2025Q2': 1 }))).toBe('2026Q1');
  });
});

describe('the real warehouse record', () => {
  it('has 319 quarters with the pinned end points', () => {
    const real = loadReal();
    expect(Object.keys(real.quarters)).toHaveLength(319);
    expect(real.quarters['1947Q1']).toBe(5.184);
    expect(real.quarters['2024Q3']).toBe(131.29);
    expect(real.quarters['2026Q3']).toBe(142.997);
  });
});
