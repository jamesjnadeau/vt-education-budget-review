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
