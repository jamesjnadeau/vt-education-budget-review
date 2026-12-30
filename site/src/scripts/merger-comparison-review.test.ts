/** Review fixes: a blank State rate or yield, a missing price series, and a missing SU entry. */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { DeflatorRecord } from '@vt-budget/model';
import { describe, expect, it } from 'vitest';

import type { CombinerData } from './combiner-view.ts';
import { fy2025Slice, trimDeflator } from './foundation-data.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { drawableBoxes, startForm } from './merger-comparison-form.ts';
import { compareMergers, mergerSources, type GroupComparison, type MergerBoxes } from './merger-comparison.ts';
import { tablesMarkup, mergerListMarkup } from './merger-comparison-view.ts';

const dir = (name: string): string => fileURLToPath(new URL(`../generated/${name}`, import.meta.url));
const HAVE = ['combiner.json', 'parameters.json', 'resolved-adm.json', 'deflator.json'].every((f) => existsSync(dir(f)));
const read = <T>(name: string): T => JSON.parse(readFileSync(dir(name), 'utf8')) as T;
const START: MergerBoxes = { suFactor: 1, groupFactor: 1, statewideRate: 1, supplementalYield: 8596 };
type Ready = Extract<GroupComparison, { kind: 'ready' }>;
const ready = (c: GroupComparison): Ready => {
  if (c.kind !== 'ready') throw new Error(c.kind);
  return c;
};

function load(ctx: { skip: (m: string) => never }) {
  if (!HAVE) ctx.skip('site/src/generated is missing: run `npm run build:data`');
  const data = read<CombinerData>('combiner.json');
  const raw = read<RawParameterSet[]>('parameters.json');
  const spending = fy2025Slice(read<{ spending: Record<string, Record<string, never>> }>('resolved-adm.json').spending, Object.keys(data.districts));
  const series = trimDeflator(read<DeflatorRecord>('deflator.json'), 2025);
  return { data, raw, spending, series };
}

describe('a blank State rate or yield does not hide today’s rules', () => {
  it('drawableBoxes keeps the factors and nulls the bad box; a bad factor gives none', (ctx) => {
    const { data, raw, spending, series } = load(ctx);
    const start = startForm(mergerSources(raw, data, spending, series)!);
    const blankYield = drawableBoxes({ ...start, supplementalYield: '' });
    expect(blankYield.boxes).toEqual({ suFactor: 1, groupFactor: 1, statewideRate: 1, supplementalYield: null });
    expect(blankYield.problems.map((p) => p.box)).toEqual(['merger-yield']);
    expect(drawableBoxes({ ...start, suFactor: '0' }).boxes).toBeNull();
    expect(drawableBoxes(start)).toEqual({ boxes: { ...START }, problems: [] });
  });
  it('a null yield or rate gives today’s rates and dashes with a reason for the new formula', (ctx) => {
    const { data, raw, spending, series } = load(ctx);
    const sources = mergerSources(raw, data, spending, series)!;
    for (const boxes of [{ ...START, supplementalYield: null }, { ...START, statewideRate: null }]) {
      const c = ready(compareMergers(2, boxes, sources));
      for (const r of c.rows) {
        expect(r.today.su.value).not.toBeNull();
        expect(r.years[2034].su.value).toBeNull();
        expect(r.years[2034].su.reason).toBeTruthy();
      }
    }
  });
  it('a build with an unsigned base rate starts with a blank rate and still draws today’s rules', (ctx) => {
    const { data, raw, spending, series } = load(ctx);
    const unsigned = raw.map((s) => ({
      ...s,
      parameters: s.parameters.map((p) => (p.key === 'tax.homestead_base_rate' ? { ...p, citation: { ...p.citation, verified: false } } : p)),
    })) as RawParameterSet[];
    const sources = mergerSources(unsigned, data, spending, series)!;
    expect(sources.baseRate).toBeNull();
    const form = startForm(sources);
    expect(form.statewideRate).toBe('');
    const { boxes } = drawableBoxes({ ...form, group: 2 });
    expect(boxes).not.toBeNull();
    const c = ready(compareMergers(2, boxes!, sources));
    // The base rate is part of today's rules too, so unsigned it blocks those cells: each shows a dash and a reason,
    // and the page still draws its tables instead of asking for a box the reader did not blank.
    expect(c.rows.length).toBeGreaterThan(0);
    for (const r of c.rows) for (const cell of [r.today.su, r.today.group]) expect(cell.value !== null || Boolean(cell.reason)).toBe(true);
  });
});

describe('the new-formula cells without a price series', () => {
  it('every row of Group 2 has today’s rates and dashes with a reason on both sides', (ctx) => {
    const { data, raw, spending } = load(ctx);
    const c = ready(compareMergers(2, START, mergerSources(raw, data, spending, null)!));
    for (const r of c.rows) {
      expect(r.today.su.value).not.toBeNull();
      expect(r.today.group.value).not.toBeNull();
      for (const side of [r.years[2034].su, r.years[2034].group]) {
        expect(side.value).toBeNull();
        expect(side.reason).toBeTruthy();
      }
    }
  });
});

describe('a supervisory union missing from the data', () => {
  it('still runs on the group’s own members and never shows a slug', (ctx) => {
    const { data, raw, spending, series } = load(ctx);
    const gone = Object.keys(data.sus).find((k) => data.groupings.find((g) => g.number === 2)!.members.some((m) => data.districts[m]?.su === k))!;
    const without = { ...data, sus: Object.fromEntries(Object.entries(data.sus).filter(([k]) => k !== gone)) } as CombinerData;
    const c = ready(compareMergers(2, START, mergerSources(raw, without, spending, series)!));
    const su = c.sus.find((s) => s.su === gone)!;
    expect(su.run.districts.length).toBeGreaterThan(0);
    expect(su.label.startsWith('Supervisory union of ')).toBe(true);
    const text = (mergerListMarkup(c, without) + tablesMarkup(c, 2034, without)).replace(/<[^>]+>/g, ' ');
    expect(text).not.toMatch(/\bsu\/|\bud\/|\btown\//);
    expect(c.rows.filter((r) => r.su === gone).every((r) => r.today.su.value !== null)).toBe(true);
  });
});
