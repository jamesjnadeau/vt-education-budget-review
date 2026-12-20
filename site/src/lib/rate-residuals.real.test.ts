import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { CombinerData } from '../scripts/combiner-view.ts';
import type { RawParameterSet } from '../scripts/model-tool.ts';
import { townRatesToday } from '../scripts/combiner-rates-today.ts';
import { RESIDUAL_CAUSES, causePredictsStateLower, residualNoteText } from './rate-residuals.ts';
import { rateResidualsForYear } from './rate-residuals-year.ts';

/**
 * The rate notes on the real FY2026 build (plan docs/superpowers/plans/2026-12-20-rate-residual-notes.md,
 * "Pins"). Gaps are pinned to 3 places so they hold on both sides of #175's rounding (the largest
 * move there is 0.0002); this site's rate itself is never pinned to 4 places here.
 */

const generated = (name: string): string => fileURLToPath(new URL(`../generated/${name}`, import.meta.url));
const HAVE = ['combiner.json', 'parameters.json', 'journey-years.json'].every((f) => existsSync(generated(f)));

const read = <T,>(name: string): T => JSON.parse(readFileSync(generated(name), 'utf8')) as T;

/** Town, published (Tax table, FY2026), gap (this site's billed rate today minus published) on 7464d50. */
const PINS: ReadonlyArray<readonly [string, number, number]> = [
  ['town/barnard', 1.5399, 0.0587],
  ['town/bridgewater', 1.4148, 0.0539],
  ['town/buels-gore', 0.7146, 0.5977],
  ['town/canaan', 1.6809, 0.0245],
  ['town/hartford', 1.259, 0.0089],
  ['town/killington', 3.3006, 0.1258],
  ['town/plymouth', 3.1044, 0.1184],
  ['town/pomfret', 1.6511, 0.063],
  ['town/reading', 1.5494, 0.0592],
  ['town/woodstock', 2.667, 0.1019],
];

// Skips without site/src/generated: run `npm run build:data`.
describe.skipIf(!HAVE)('rate notes on the real FY2026 build', () => {
  const data = HAVE ? read<CombinerData>('combiner.json') : (null as never);
  const sets = HAVE ? read<RawParameterSet[]>('parameters.json') : (null as never);
  const residuals = HAVE ? rateResidualsForYear(data.fiscal_year, data, sets) : (null as never);

  it('flags exactly the 10 towns in the plan, each with its published rate and gap', () => {
    expect(data.fiscal_year).toBe(2026);
    expect([...residuals.keys()]).toEqual(PINS.map(([t]) => t));
    for (const [town, published, gap] of PINS) {
      const r = residuals.get(town)!;
      expect(r.published, town).toBe(published);
      expect(r.ours - r.published, town).toBeCloseTo(gap, 3);
    }
  });

  it('has a cause for every flagged town and a flagged town for every cause', () => {
    const flagged = [...residuals.keys()].sort();
    expect(flagged.filter((t) => residuals.get(t)!.cause === null)).toEqual([]);
    expect(Object.keys(RESIDUAL_CAUSES).sort()).toEqual(flagged);
    for (const t of flagged) expect(residualNoteText(residuals.get(t)!), t).not.toBeNull();
  });

  it('has every gap on the side its cause predicts', () => {
    for (const r of residuals.values()) {
      if (r.cause && causePredictsStateLower(r.cause)) expect(r.ours > r.published, r.town).toBe(true);
    }
    expect([...residuals.values()].every((r) => r.ours > r.published)).toBe(true);
  });

  it('gives no note to Norwich or to the join-error towns', () => {
    for (const t of ['norwich', 'rockingham', 'stannard', 'cambridge', 'north-bennington', 'brighton', 'windham', 'hardwick']) {
      expect(residuals.has(`town/${t}`), t).toBe(false);
    }
  });

  it('compares with the rate /my/ shows', () => {
    const years = read<{ years: { fiscal_year: number; towns: Record<string, { homestead_rate: number | null }> }[] }>('journey-years.json');
    const fy = years.years.find((y) => y.fiscal_year === 2026)!.towns;
    const today = townRatesToday(data, sets);
    expect(today.size).toBe(201);
    const differ = [...today.keys()].filter((t) => data.towns[t]!.published_homestead_rate !== fy[t]?.homestead_rate);
    expect(differ).toEqual([]);
  });

  it('gives notes only for the combiner’s year', () => {
    expect(rateResidualsForYear(2025, data, sets).size).toBe(0);
    expect(rateResidualsForYear(2027, data, sets).size).toBe(0);
    expect(rateResidualsForYear(2026, data, sets).size).toBe(10);
  });
});
