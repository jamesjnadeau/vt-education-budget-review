import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { FOUNDATION_YEARS, type DeflatorRecord, type FoundationYear } from '@vt-budget/model';
import { describe, expect, it } from 'vitest';

import { gluedWords } from '../lib/glued-words.ts';
import type { CombinerData } from './combiner-view.ts';
import { fy2025Slice, trimDeflator } from './foundation-data.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { compareMergers, mergerSources, type GroupComparison, type MergerBoxes, type MergerSources } from './merger-comparison.ts';
import { MERGER_COPY, differenceText, filledInMarkup, mergerListMarkup, leavesOutMarkup, messageMarkup, tablesMarkup } from './merger-comparison-view.ts';

const dir = (name: string): string => fileURLToPath(new URL(`../generated/${name}`, import.meta.url));
const HAVE_DATA = ['combiner.json', 'parameters.json', 'resolved-adm.json', 'deflator.json'].every((f) => existsSync(dir(f)));
const read = <T>(name: string): T => JSON.parse(readFileSync(dir(name), 'utf8')) as T;
const START: MergerBoxes = { suFactor: 1, groupFactor: 1, statewideRate: 1, supplementalYield: 8596 };

type Ready = Extract<GroupComparison, { kind: 'ready' }>;
function load(ctx: { skip: (m: string) => never }): { data: CombinerData; sources: MergerSources } {
  if (!HAVE_DATA) ctx.skip('site/src/generated is missing: run `npm run build:data`');
  const data = read<CombinerData>('combiner.json');
  const resolved = read<{ spending: Record<string, Record<string, never>> }>('resolved-adm.json');
  const sources = mergerSources(read<RawParameterSet[]>('parameters.json'), data, fy2025Slice(resolved.spending, Object.keys(data.districts)), trimDeflator(read<DeflatorRecord>('deflator.json'), 2025));
  return { data, sources: sources as MergerSources };
}
const ready = (c: GroupComparison): Ready => {
  if (c.kind !== 'ready') throw new Error(c.kind);
  return c;
};
/** What a reader sees: the markup without tags. */
const visible = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const count = (hay: string, needle: string): number => hay.split(needle).length - 1;

describe('differenceText', () => {
  it.each([
    [-0.325063, '$0.3251 less'],
    [0.007824, '$0.0078 more'],
    [0.00004, 'no change'],
    [-0.00004, 'no change'],
    [0, 'no change'],
    [null, '—'],
  ])('%s → %s', (d, want) => expect(differenceText(d)).toBe(want));
});

describe('merger comparison markup, real build', () => {
  it('Group 2 at 2034: 24 town rows in each table, with the pinned figures', (ctx) => {
    const { data, sources } = load(ctx);
    const c = ready(compareMergers(2, START, sources));
    const html = tablesMarkup(c, 2034, data);
    expect(count(html, '<table')).toBe(2);
    expect(count(html, 'scope="row"')).toBe(48);
    expect(html).toContain('<caption>Under today’s rules</caption>');
    expect(html).toContain('<caption>Under the new formula, 2034</caption>');
    const v = visible(html);
    expect(v).toContain('$1.7139');
    expect(v).toContain('$1.3888');
    expect(v).toContain('$0.3251 less');
    expect(html).toContain('<th scope="rowgroup" colspan="5">');
    for (const h of ['Town', 'Rate today', 'If each supervisory union merged', 'If the whole group merged', 'Difference']) expect(html).toContain(`>${h}</th>`);
  });

  it('names the district outside the group', (ctx) => {
    const { data, sources } = load(ctx);
    const v = visible(mergerListMarkup(ready(compareMergers(2, START, sources)), data));
    expect(v).toContain('Not in this group:');
    expect(v).toMatch(/Wells Spring/i);
  });

  it('Group 1 says already one district for all three SUs', (ctx) => {
    const { data, sources } = load(ctx);
    const c = ready(compareMergers(1, START, sources));
    expect(c.sus).toHaveLength(3);
    expect(count(mergerListMarkup(c, data), MERGER_COPY.alreadyOne!)).toBe(3);
  });

  it('Group 11 prints Stannard’s reason', (ctx) => {
    const { data, sources } = load(ctx);
    const html = tablesMarkup(ready(compareMergers(11, START, sources)), 2034, data);
    expect(html).toContain('Stannard');
    expect(html).toContain('A school district outside this merger also taxes this town, so its rate can’t be shown as one number.');
    expect(html).toContain('<details');
  });

  it('Group 3 says who was left out', (ctx) => {
    const { data, sources } = load(ctx);
    const v = visible(mergerListMarkup(ready(compareMergers(3, START, sources)), data));
    expect(v).toContain('Left out: Somerset. It has no school district budget of its own, so we can’t work out its numbers.');
  });

  it('the floor line shows for 2031 to 2033 and not for 2030 or 2034', (ctx) => {
    const { data, sources } = load(ctx);
    const c = ready(compareMergers(2, START, sources));
    for (const y of FOUNDATION_YEARS) {
      const has = tablesMarkup(c, y, data).includes(MERGER_COPY.floorLine!);
      expect(has, String(y)).toBe(y >= 2031 && y <= 2033);
    }
  });

  it('the new-formula side says it is not law yet', (ctx) => {
    const { data, sources } = load(ctx);
    expect(visible(tablesMarkup(ready(compareMergers(2, START, sources)), 2034, data))).toContain('This is not law yet.');
  });

  it('messages for Group 14 and a group we do not have', (ctx) => {
    const { data, sources } = load(ctx);
    expect(visible(messageMarkup(compareMergers(14, START, sources) as Exclude<GroupComparison, Ready>, data))).toContain('Group 14 is one school district, so there is no merger to compare.');
    expect(messageMarkup({ kind: 'unknown_group' }, data)).toContain('<p');
  });

  it('what we filled in names its sources and glosses the common level of appraisal', (ctx) => {
    const { data, sources } = load(ctx);
    const html = filledInMarkup(ready(compareMergers(13, START, sources)), sources);
    const v = visible(html);
    expect(v).toContain('how close the town’s listed property values are to what homes really sell for');
    expect(v).toContain('AOE FY2026 weighting file');
    expect(v).toContain('Agency of Education EdSpend education spending');
    expect(v).toContain('13,497');
    expect(v).toContain('Vermont Tax Department');
    void data;
  });

  it('over all 18 groups and 5 years: no slugs, no NaN, no banned words, no glued words', (ctx) => {
    const { data, sources } = load(ctx);
    const banned = /saving|\bbest\b|\bbetter\b|\bworse\b|\brank|\bscor(e|ing)\b/i;
    const leaks = /town\/|ud\/|su\/|NaN|undefined|null/;
    for (const g of data.groupings) {
      const c = compareMergers(g.number, START, sources);
      const parts =
        c.kind === 'ready'
          ? [mergerListMarkup(c, data), filledInMarkup(c, sources), ...FOUNDATION_YEARS.map((y: FoundationYear) => tablesMarkup(c, y, data))]
          : c.kind === 'one_district'
            ? [messageMarkup(c, data)]
            : [];
      for (const html of parts) {
        const v = visible(html);
        expect(v, `group ${g.number}`).not.toMatch(leaks);
        expect(v, `group ${g.number}`).not.toMatch(banned);
        expect(gluedWords(html), `group ${g.number}`).toEqual([]);
      }
    }
    const fixed = visible(`${Object.values(MERGER_COPY).join(' ')} ${leavesOutMarkup()}`);
    expect(fixed).not.toMatch(banned);
  });
});
