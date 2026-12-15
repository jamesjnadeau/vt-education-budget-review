import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import { PATHS } from './paths.ts';
import { aoeSuSpending, type AoeSuRecord } from './su-spending.ts';

// Guards the real AOE EdSpend files, so it does not skip when they are absent.
const records = [2023, 2024, 2025, 2026].map(
  (fy) => parseYaml(readFileSync(join(PATHS.warehouse, 'aoe-edspend', `fy${fy}.yaml`), 'utf8')) as AoeSuRecord,
);
const aoe = aoeSuSpending(records);
const years = (slug: string) => (aoe[slug] ?? []).map((p) => p.fiscal_year);

describe('aoeSuSpending on the real AOE records', () => {
  it('gives Addison Central the four AOE figures', () => {
    expect(aoe['addison-central']).toEqual([
      { fiscal_year: 2023, education_spending: 34_563_318, status: 'aoe' },
      { fiscal_year: 2024, education_spending: 36_997_236, status: 'aoe' },
      { fiscal_year: 2025, education_spending: 40_041_512, status: 'aoe' },
      { fiscal_year: 2026, education_spending: 41_372_610, status: 'aoe' },
    ]);
  });

  it('sums a multi-district SU: Hartford FY2025', () => {
    expect(aoe['hartford']?.find((p) => p.fiscal_year === 2025)?.education_spending).toBe(29_849_518);
  });

  it('withholds the years it cannot trust', () => {
    expect(years('essex-north')).toEqual([2023, 2024, 2025]);
    expect(years('windham-southwest')).toEqual([2023, 2024, 2025]);
    // Stowe's FY2023 spending is inside the one Lamoille South district row, so FY2023 is kept.
    expect(years('lamoille-south')).toEqual([2023, 2024, 2025, 2026]);
    // Lincoln left Mt. Abraham for its own SU in FY2024, and the Essex Junction city joined the Essex Westford rows in FY2024.
    expect(years('mt-abraham')).toEqual([2024, 2025, 2026]);
    expect(years('essex-westford')).toEqual([2024, 2025, 2026]);
    expect(years('lincoln')).toEqual([2024, 2025, 2026]);
  });

  it('covers 52 SUs and has none for Battenkill Valley, with no figure at or below zero', () => {
    expect(Object.keys(aoe)).toHaveLength(52);
    expect(aoe['battenkill-valley']).toBeUndefined();
    expect(Object.values(aoe).flat().every((p) => p.education_spending > 0)).toBe(true);
  });
});
