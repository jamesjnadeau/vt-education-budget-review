/** The Rate today column: each town's rate under its own district, the figure /combiner/ shows as its rate today. */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { DeflatorRecord } from '@vt-budget/model';
import { describe, expect, it } from 'vitest';

import { townRatesToday } from './combiner-rates-today.ts';
import { nameOf, type CombinerData } from './combiner-view.ts';
import { fy2025Slice, trimDeflator } from './foundation-data.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { compareMergers, mergerSources, REASON_NO_RATE_TODAY, REASON_NO_RATE_TODAY_OTHER, type GroupComparison, type MergerBoxes } from './merger-comparison.ts';
import { tablesMarkup } from './merger-comparison-view.ts';

const dir = (name: string): string => fileURLToPath(new URL(`../generated/${name}`, import.meta.url));
const HAVE = ['combiner.json', 'parameters.json', 'resolved-adm.json', 'deflator.json'].every((f) => existsSync(dir(f)));
const read = <T>(name: string): T => JSON.parse(readFileSync(dir(name), 'utf8')) as T;
const START: MergerBoxes = { suFactor: 1, groupFactor: 1, statewideRate: 1, supplementalYield: 8596 };
type Ready = Extract<GroupComparison, { kind: 'ready' }>;

function load(ctx: { skip: (m: string) => never }) {
  if (!HAVE) ctx.skip('site/src/generated is missing: run `npm run build:data`');
  const data = read<CombinerData>('combiner.json');
  const raw = read<RawParameterSet[]>('parameters.json');
  const spending = fy2025Slice(read<{ spending: Record<string, Record<string, never>> }>('resolved-adm.json').spending, Object.keys(data.districts));
  const sources = mergerSources(raw, data, spending, trimDeflator(read<DeflatorRecord>('deflator.json'), 2025))!;
  const groups = data.groupings.map((g) => compareMergers(g.number, START, sources)).filter((c): c is Ready => c.kind === 'ready');
  return { data, raw, sources, groups };
}

describe('rate today column', () => {
  it('every row’s rate today is what townRatesToday gives, and a dash always has a reason', (ctx) => {
    const { data, raw, groups } = load(ctx);
    const today = townRatesToday(data, raw);
    let dashes = 0;
    for (const c of groups) {
      for (const r of c.rows) {
        const have = today.get(r.town);
        if (have) {
          expect(r.rateToday).toEqual({ value: have.billed, reason: null });
        } else {
          dashes++;
          expect(r.rateToday.value).toBeNull();
          expect([REASON_NO_RATE_TODAY, REASON_NO_RATE_TODAY_OTHER]).toContain(r.rateToday.reason);
        }
      }
    }
    expect(groups.flatMap((c) => c.rows).length - dashes).toBeGreaterThan(200);
  });

  it('Chittenden (Group 2) reads $1.8260, as /combiner/ shows, and Underhill Town is 1.3130', (ctx) => {
    const { data, groups } = load(ctx);
    const find = (n: number, name: string) => groups.find((c) => c.number === n)!.rows.find((r) => nameOf(r.town, data) === name)!;
    expect(find(2, 'Chittenden').rateToday.value).toBeCloseTo(1.826, 3);
    expect(find(13, 'Underhill Town').rateToday.value).toBeCloseTo(1.313, 3);
  });

  it('a town shared with a district outside the group says why it has no rate today', (ctx) => {
    const { data, groups } = load(ctx);
    const none = groups.flatMap((c) => c.rows).filter((r) => r.rateToday.value === null);
    expect(none.length).toBeGreaterThan(0);
    for (const r of none) expect(r.rateToday.reason, nameOf(r.town, data)).toBeTruthy();
  });

  it('both tables carry it as the second column, and each dash names its cell for a screen reader', (ctx) => {
    const { data, groups } = load(ctx);
    const g2 = groups.find((c) => c.number === 2)!;
    const html = tablesMarkup(g2, 2034, data);
    expect(html.split('>Rate today</th>').length - 1).toBe(2);
    expect(html).toContain('$1.8260');
    const withDash = groups.find((c) => c.rows.some((r) => r.rateToday.value === null))!;
    const dashHtml = tablesMarkup(withDash, 2034, data);
    expect(dashHtml).toMatch(/<span class="sr-only"> No rate for [^<]+, rate today<\/span>/);
  });
});
