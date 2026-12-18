/**
 * Pins the built combiner.json's `lower_limit_ok` flag. The expected answer is
 * derived here from each district's `adm_years` and `blockers`, not read from
 * the flag, so a wrong flag in the build fails this test.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { CombinerData, CombinerDistrict } from './combiner-view.ts';

const NO_COUNT = 'No average daily membership';
const NO_SPENDING = 'No published education spending.';
const NO_TOWNS = 'No member towns';

/**
 * A district is usable on lower limits when it has blockers, none of them is a
 * no-count, no-spending or no-towns blocker, and in its two latest membership
 * years up to the fiscal year every withheld band has a limit above 0.
 */
function derivedUsable(d: CombinerDistrict, fiscalYear: number): boolean {
  if (d.blockers.length === 0) return false;
  const hard = d.blockers.some((b) => b.startsWith(NO_COUNT) || b === NO_SPENDING || b.startsWith(NO_TOWNS));
  if (hard) return false;
  const latest = (d.adm_years ?? [])
    .filter((y) => y.year <= fiscalYear)
    .sort((a, b) => b.year - a.year)
    .slice(0, 2);
  return latest.every((y) =>
    Object.values(y.bands).every((b) => b.source !== 'withheld' || (b.range?.low ?? 0) > 0),
  );
}

describe('the real lower_limit_ok flag', () => {
  const file = fileURLToPath(new URL('../generated/combiner.json', import.meta.url));
  const SKIP = 'site/src/generated/combiner.json is missing: run `npm run build:data` to test the lower-limit flag';
  const load = (ctx: { skip: (message: string) => never }): CombinerData => {
    if (!existsSync(file)) ctx.skip(SKIP);
    return JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
  };

  it('has 131 districts, 53 with no blockers and 30 flagged', (ctx) => {
    const data = load(ctx);
    const all = Object.values(data.districts);
    expect(all).toHaveLength(131);
    expect(all.filter((d) => d.blockers.length === 0)).toHaveLength(53);
    expect(all.filter((d) => d.lower_limit_ok === true)).toHaveLength(30);
  });

  it('sets the flag exactly where the derived answer says a district is usable', (ctx) => {
    const data = load(ctx);
    const mismatches = Object.entries(data.districts)
      .filter(([, d]) => (d.lower_limit_ok === true) !== derivedUsable(d, data.fiscal_year))
      .map(([slug]) => slug);
    expect(mismatches).toEqual([]);
  });

  it('never flags a district that has no blockers', (ctx) => {
    const data = load(ctx);
    const flagged = Object.entries(data.districts)
      .filter(([, d]) => d.blockers.length === 0 && d.lower_limit_ok === true)
      .map(([slug]) => slug);
    expect(flagged).toEqual([]);
  });

  it('counts the members of each study group that are ready or flagged', (ctx) => {
    const data = load(ctx);
    const groups = [...data.groupings].sort((a, b) => a.number - b.number);
    const counts = groups.map((g) => {
      const n = g.members.filter((s) => {
        const d = data.districts[s];
        return d !== undefined && (d.blockers.length === 0 || d.lower_limit_ok === true);
      }).length;
      return `${g.number}:${n}`;
    });
    expect(counts.join(' ')).toBe(
      '1:3 2:6 3:6 4:3 5:4 7:4 8:5 9:6 10:7 11:4 12:3 13:3 14:1 15:6 17:7 18:3 19:5 20:6',
    );
    expect(groups.filter((g, i) => Number(counts[i]!.split(':')[1]) >= 2)).toHaveLength(17);
  });
});
