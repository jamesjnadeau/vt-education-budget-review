/**
 * The merger rows on the real FY2026 build. The pins were derived on 2026-12-30 with
 * data/underhill-town-cla in place (docs/superpowers/plans/2026-12-30-merger-comparisons.md, Task 2).
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { DeflatorRecord, FoundationYear } from '@vt-budget/model';
import { describe, expect, it } from 'vitest';

import { townRatesToday } from './combiner-rates-today.ts';
import { nameOf, type CombinerData } from './combiner-view.ts';
import { fy2025Slice, trimDeflator } from './foundation-data.ts';
import type { RawParameterSet } from './foundation-params.ts';
import {
  compareMergers,
  mergerSources,
  runMerger,
  type GroupComparison,
  type MergerBoxes,
  type MergerSources,
} from './merger-comparison.ts';

const dir = (name: string): string => fileURLToPath(new URL(`../generated/${name}`, import.meta.url));
const FILES = ['combiner.json', 'parameters.json', 'resolved-adm.json', 'deflator.json'];
const HAVE_DATA = FILES.every((f) => existsSync(dir(f)));
const read = <T>(name: string): T => JSON.parse(readFileSync(dir(name), 'utf8')) as T;

const START: MergerBoxes = { suFactor: 1, groupFactor: 1, statewideRate: 1, supplementalYield: 8596 };
const YEARS: FoundationYear[] = [2030, 2031, 2032, 2033, 2034];

function build(ctx: { skip: (m: string) => never }, only?: (raw: RawParameterSet[]) => RawParameterSet[]) {
  if (!HAVE_DATA) ctx.skip('site/src/generated is missing: run `npm run build:data` to test the real merger rows');
  const data = read<CombinerData>('combiner.json');
  const raw = read<RawParameterSet[]>('parameters.json');
  const resolved = read<{ spending: Record<string, Record<string, never>> }>('resolved-adm.json');
  const series = trimDeflator(read<DeflatorRecord>('deflator.json'), 2025);
  const spending = fy2025Slice(resolved.spending, Object.keys(data.districts));
  const sources = mergerSources(only ? only(raw) : raw, data, spending, series);
  return { data, raw, sources: sources as MergerSources, spending, series };
}

const ready = (c: GroupComparison): Extract<GroupComparison, { kind: 'ready' }> => {
  if (c.kind !== 'ready') throw new Error(`expected ready, got ${c.kind}`);
  return c;
};
const r4 = (x: number): number => Math.round(x * 1e4) / 1e4;

describe('merger comparison rows, real build', () => {
  it('starting values', (ctx) => {
    const { sources } = build(ctx);
    expect(sources.statewideAverage).toBe(13497);
    expect(sources.baseRate).toBe(1);
    expect(sources.yield).toBe(8596);
  });

  it('reads the year from the data', (ctx) => {
    const { data, raw, spending, series } = build(ctx);
    expect(mergerSources(raw, { ...data, fiscal_year: 1999 }, spending, series)).toBeNull();
  });

  const all = (ctx: { skip: (m: string) => never }) => {
    const b = build(ctx);
    const groups = b.data.groupings.map((g) => ({ g, c: compareMergers(g.number, START, b.sources) }));
    return { ...b, groups };
  };

  // The plan's pins (248 rows, 244 with both rates, 3 no change, 150 the same in 2034) count Group 14's
  // three towns too. Group 14 is one district, so it has no merger to compare and no rows here
  // (`one_district`): its three towns are exactly the plan's difference, and in every plan pin they
  // are "no change" and "the same". The pins below are the plan's less those three.
  it('all 18 groups: 17 give rows, Group 14 is one district with 3 towns; 245 rows, 241 with both of today’s rates', (ctx) => {
    const { groups, data } = all(ctx);
    expect(groups).toHaveLength(18);
    const readyOnes = groups.map((x) => x.c).filter((c): c is Extract<GroupComparison, { kind: 'ready' }> => c.kind === 'ready');
    expect(readyOnes).toHaveLength(17);
    const rows = readyOnes.flatMap((c) => c.rows);
    const g14 = data.groupings.find((g) => g.number === 14)!;
    const g14Towns = g14.members.flatMap((m) => data.districts[m]!.towns);
    expect(g14Towns).toHaveLength(3);
    expect(rows.length + g14Towns.length).toBe(248);
    expect(rows.filter((r) => r.today.su.value !== null && r.today.group.value !== null).length + g14Towns.length).toBe(244);
  });

  it('today’s rules, group against SU, to 4 decimals: 100 more, 141 less, none unchanged (the plan’s 3 are Group 14)', (ctx) => {
    const { groups } = all(ctx);
    const rows = groups.flatMap((x) => (x.c.kind === 'ready' ? x.c.rows : []));
    const both = rows.filter((r) => r.today.su.value !== null && r.today.group.value !== null);
    const diff = (r: (typeof both)[number]) => r4(r.today.group.value as number) - r4(r.today.su.value as number);
    const sign = (d: number) => (Math.abs(d) < 5e-5 ? 0 : Math.sign(d));
    expect(both.filter((r) => sign(diff(r)) > 0)).toHaveLength(100);
    expect(both.filter((r) => sign(diff(r)) < 0)).toHaveLength(141);
    expect(both.filter((r) => sign(diff(r)) === 0)).toHaveLength(0);
  });

  it('2034, group against SU: 147 of 241 the same to 4 decimals (the plan’s 150 of 244 less Group 14)', (ctx) => {
    const { groups } = all(ctx);
    const rows = groups.flatMap((x) => (x.c.kind === 'ready' ? x.c.rows : []));
    const both = rows.filter((r) => r.today.su.value !== null && r.today.group.value !== null);
    const same = both.filter((r) => {
      const y = r.years[2034];
      return y.su.value !== null && y.group.value !== null && r4(y.su.value) === r4(y.group.value);
    });
    expect(same).toHaveLength(147);
  });

  it('group cell null, SU cell not: exactly Windham in Groups 3 and 5, Stannard in Groups 11 and 15', (ctx) => {
    const { groups, data } = all(ctx);
    const found: string[] = [];
    for (const { g, c } of groups) {
      if (c.kind !== 'ready') continue;
      for (const r of c.rows) {
        if (r.today.group.value === null && r.today.su.value !== null) {
          found.push(`${g.number}:${nameOf(r.town, data)}`);
          expect(r.today.group.reason).toBe('A school district outside this merger also taxes this town, so its rate can’t be shown as one number.');
          expect(r.today.difference).toBeNull();
        }
      }
    }
    expect(found.sort()).toEqual(['11:Stannard', '15:Stannard', '3:Windham', '5:Windham']);
  });

  it('outside is not empty for exactly Groups 2, 3, 4, 5, 7, 10, 11, 13, 15, 20', (ctx) => {
    const { groups } = all(ctx);
    const nums = groups.filter((x) => x.c.kind === 'ready' && x.c.sus.some((s) => s.outside.length > 0)).map((x) => x.g.number);
    expect(nums.sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 7, 10, 11, 13, 15, 20]);
  });

  it('Group 2: Greater Rutland County SU has Wells Spring outside', (ctx) => {
    const { sources } = build(ctx);
    const c = ready(compareMergers(2, START, sources));
    const su = c.sus.find((s) => s.label.includes('Greater Rutland County'));
    expect(su?.outside).toEqual(['ud/wells-spring-69']);
  });

  it('Group 3 leaves out Somerset', (ctx) => {
    const { sources } = build(ctx);
    expect(ready(compareMergers(3, START, sources)).leftOut).toEqual(['town/somerset']);
  });

  it('every SU is single in Groups 1 and 18; Group 14 is one district; group 6 is unknown', (ctx) => {
    const { sources } = build(ctx);
    for (const n of [1, 18]) expect(ready(compareMergers(n, START, sources)).sus.every((s) => s.run.single)).toBe(true);
    expect(compareMergers(14, START, sources).kind).toBe('one_district');
    expect(compareMergers(6, START, sources).kind).toBe('unknown_group');
  });

  describe('rates', () => {
    const at = (c: Extract<GroupComparison, { kind: 'ready' }>, data: CombinerData, name: string) => {
      const row = c.rows.find((r) => nameOf(r.town, data) === name);
      if (!row) throw new Error(`no row for ${name}`);
      return row;
    };
    const check = (row: ReturnType<typeof at>, want: number[]) => {
      const got = [
        row.today.su.value, row.today.group.value,
        row.years[2030].su.value, row.years[2030].group.value,
        row.years[2034].su.value, row.years[2034].group.value,
      ];
      want.forEach((w, i) => expect(got[i], `cell ${i}`).toBeCloseTo(w, 6));
    };

    it('Chittenden, start', (ctx) => {
      const { sources, data } = build(ctx);
      check(at(ready(compareMergers(2, START, sources)), data, 'Chittenden'), [1.71386, 1.388797, 1.654476, 1.331569, 1.293184, 1.102657]);
    });
    it('Chittenden, suFactor 0.95', (ctx) => {
      const { sources, data } = build(ctx);
      check(at(ready(compareMergers(2, { ...START, suFactor: 0.95 }, sources)), data, 'Chittenden'), [1.628184, 1.388797, 1.523079, 1.331569, 1.144919, 1.102657]);
    });
    it('Chittenden, groupFactor 0.95', (ctx) => {
      const { sources, data } = build(ctx);
      check(at(ready(compareMergers(2, { ...START, groupFactor: 0.95 }, sources)), data, 'Chittenden'), [1.71386, 1.309075, 1.654476, 1.267791, 1.293184, 1.102657]);
    });
    it('Chittenden, rate 1.2, yield 9401', (ctx) => {
      const { sources, data } = build(ctx);
      check(at(ready(compareMergers(2, { ...START, statewideRate: 1.2, supplementalYield: 9401 }, sources)), data, 'Chittenden'), [1.71386, 1.388797, 1.6932, 1.375675, 1.497401, 1.323189]);
    });
    it('Underhill Town (Group 13), start', (ctx) => {
      const { sources, data } = build(ctx);
      check(at(ready(compareMergers(13, START, sources)), data, 'Underhill Town'), [1.313301, 1.321125, 1.23969, 1.278499, 1.015162, 1.015162]);
    });
    it('Bristol (Group 1), start, and an SU multiplier does not move it (its SU is one district)', (ctx) => {
      const { sources, data } = build(ctx);
      const start = at(ready(compareMergers(1, START, sources)), data, 'Bristol');
      check(start, [1.89836, 1.822102, 1.756656, 1.737732, 1.326073, 1.326073]);
      const moved = at(ready(compareMergers(1, { ...START, suFactor: 0.95 }, sources)), data, 'Bristol');
      expect(moved.today.su.value).toBe(start.today.su.value);
      for (const y of YEARS) expect(moved.years[y].su.value).toBe(start.years[y].su.value);
    });
  });

  it('merged payments equal the members added up in 2034', (ctx) => {
    const { groups, sources } = all(ctx);
    let checked = 0;
    for (const { c } of groups) {
      if (c.kind !== 'ready') continue;
      if (c.group.districts.length < 2) continue;
      const total = c.group.districts.reduce((sum, d) => {
        const one = runMerger([d], 1, START, sources);
        return sum + (one.foundation.district?.years[2034].payment.value ?? NaN);
      }, 0);
      const merged = c.group.foundation.district?.years[2034].payment.value ?? NaN;
      expect(Math.abs(merged - total), `group ${c.number}`).toBeLessThan(1);
      checked++;
    }
    expect(checked).toBe(17);
  });

  it('a one-district SU matches that district’s rate today', (ctx) => {
    const { groups, data, raw } = all(ctx);
    const today = townRatesToday(data, raw);
    let compared = 0;
    for (const { c } of groups) {
      if (c.kind !== 'ready') continue;
      for (const su of c.sus.filter((s) => s.run.single)) {
        for (const row of c.rows.filter((r) => r.su === su.su)) {
          const have = today.get(row.town);
          const mine = row.today.su.value;
          if (have === undefined || mine === null) continue;
          expect(Math.abs(mine - have.billed), `${row.town}`).toBeLessThan(0.0005);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(0);
  });

  it('blocks only the new formula when the foundation set is missing', (ctx) => {
    const { sources } = build(ctx, (raw) => raw.filter((s) => !/fy2030-foundation\.yaml$/.test(s.file ?? '')));
    const c = ready(compareMergers(2, START, sources));
    const row = c.rows[0]!;
    expect(row.today.su.value).not.toBeNull();
    expect(row.today.group.value).not.toBeNull();
    for (const y of YEARS) {
      expect(row.years[y].su.value).toBeNull();
      expect(row.years[y].group.value).toBeNull();
      expect(row.years[y].su.reason).toBe('The new formula’s numbers are not ready to show.');
      expect(row.years[y].difference).toBeNull();
    }
  });
});
