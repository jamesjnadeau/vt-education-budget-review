import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { loadYearFallback, planAdmPrefill, STATE_COUNTS_YEAR, type PrefillRow, type PrefillSpending } from './adm-prefill.ts';
import type { CombinerData } from './combiner-view.ts';

const GEN = join(dirname(fileURLToPath(import.meta.url)), '..', 'generated');
const resolved = JSON.parse(readFileSync(join(GEN, 'resolved-adm.json'), 'utf8')) as {
  entities: Record<string, Record<string, PrefillRow>>;
  spending: Record<string, Record<string, PrefillSpending>>;
};
const combiner = JSON.parse(readFileSync(join(GEN, 'combiner.json'), 'utf8')) as CombinerData;
const YEARS = [2025, 2026, 2027];

const fallback = (entity: string, year: string) =>
  loadYearFallback(entity, year, resolved.entities[entity], YEARS, resolved.spending[entity], combiner.districts[entity]?.adm_long_term != null);

describe('loadYearFallback (real data; the three districts measured on 2026-12-21)', () => {
  it('leaves a district whose two years are complete on the year the reader picked', () => {
    expect(fallback('town/alburgh', '2027')).toBeNull();
  });

  it('moves a district with a hidden grade band in FY2027 to FY2026, and says why', () => {
    const got = fallback('town/buels-gore', '2027');
    expect(got?.year).toBe(STATE_COUNTS_YEAR);
    expect(got?.note).toBe(
      'The State’s FY2027 grade counts for this district are hidden or missing, so this loaded FY2026 instead. For FY2026, AOE’s own counts cover every district.',
    );
  });

  it('moves a district with no FY2027 row the same way', () => {
    expect(resolved.entities['town/brighton']?.['2027']).toBeUndefined();
    expect(fallback('town/brighton', '2027')?.year).toBe(STATE_COUNTS_YEAR);
  });

  it('never moves a pick of FY2026 or earlier', () => {
    expect(fallback('town/buels-gore', '2026')).toBeNull();
    expect(fallback('town/buels-gore', '2025')).toBeNull();
  });

  it('does not move when FY2026 could not load either (no State counts for the district)', () => {
    expect(loadYearFallback('town/buels-gore', '2027', resolved.entities['town/buels-gore'], YEARS, resolved.spending['town/buels-gore'], false)).toBeNull();
  });

  it('does not move when there is no parameter set for FY2026', () => {
    expect(loadYearFallback('town/buels-gore', '2027', resolved.entities['town/buels-gore'], [2027], resolved.spending['town/buels-gore'], true)).toBeNull();
  });

  it('never moves a pick with no district, or a year that is not a number', () => {
    expect(loadYearFallback('', '2027', undefined, YEARS, undefined, true)).toBeNull();
    expect(fallback('town/buels-gore', '')).toBeNull();
  });

  it('what it moves to is a load that fills: FY2026 gives a plan for each of the 120 listed districts that has one for FY2027', () => {
    const listed = Object.keys(combiner.districts).filter((k) => (combiner.districts[k]?.blockers ?? ['x']).length === 0);
    let moved = 0;
    for (const k of listed) {
      const got = fallback(k, '2027');
      if (got === null) continue;
      moved += 1;
      expect(planAdmPrefill(k, got.year, resolved.entities[k], YEARS, resolved.spending[k]).kind, k).toBe('fill');
    }
    // Re-derive with /workspace/scratch/adm-gap.py (FY2027 default): 22 districts have no row for FY2026 or FY2027,
    // 49 have a hidden or empty band, 49 are complete. 22 + 49 = 71 move.
    expect(moved).toBe(71);
  });
});
