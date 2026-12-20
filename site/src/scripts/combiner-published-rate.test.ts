import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { RawParameterSet } from './model-tool.ts';
import { PUBLISHED_RATE_GAP, nameOf, planCombiner, publishedRateNote, type CombinerData } from './combiner-view.ts';
import { RESIDUAL_CAUSES, causeSentence } from '../lib/rate-residuals.ts';
import { addTownRate, todayAverage, todayPlanState, todayPools, townRatesToday, type TownRateToday } from './combiner-rates-today.ts';
import { FIXTURE_DATA } from './report/fixtures.ts';

/**
 * Owner decision (2026-12-20, PR #172): where this page's rate today is not the
 * homestead rate the State published for a town, the town's row says so, with
 * both numbers. The note is worked out from the row on screen, so it follows the
 * boxes; with the boxes as the page fills them it names exactly the districts
 * docs/act-127-transition.md lists (Norwich shares its town with Dresden, so it
 * has no rate today).
 */
const today = (value: number | null) => ({ billedRate: { value } }) as never;
const town = Object.keys(FIXTURE_DATA.towns).find((t) => FIXTURE_DATA.towns[t]!.published_homestead_rate !== null)!;
const published = FIXTURE_DATA.towns[town]!.published_homestead_rate!;

describe('publishedRateNote', () => {
  it('says nothing when the rates agree to rounding, or one side is missing', () => {
    expect(PUBLISHED_RATE_GAP).toBe(0.0005);
    expect(publishedRateNote({ town, today: null }, FIXTURE_DATA)).toBeNull();
    expect(publishedRateNote({ town, today: today(null) }, FIXTURE_DATA)).toBeNull();
    expect(publishedRateNote({ town, today: today(published + 0.0005) }, FIXTURE_DATA)).toBeNull();
    expect(publishedRateNote({ town, today: today(published - 0.0001) }, FIXTURE_DATA)).toBeNull();
    const none = Object.keys(FIXTURE_DATA.towns).find((t) => FIXTURE_DATA.towns[t]!.published_homestead_rate === null)!;
    expect(publishedRateNote({ town: none, today: today(9) }, FIXTURE_DATA)).toBeNull();
    expect(publishedRateNote({ town: 'town/nowhere', today: today(9) }, FIXTURE_DATA)).toBeNull();
  });

  it('names the town and both rates, in plain words, when they differ', () => {
    const note = publishedRateNote({ town, today: today(published + 0.1) }, FIXTURE_DATA);
    const name = nameOf(town, FIXTURE_DATA);
    expect(note).toBe(
      `The State published $${published.toFixed(4)} for ${name}. This page gets $${(published + 0.1).toFixed(4)}. ` +
        'They are not the same, so this page’s math does not match the State’s for this town. ' +
        'The rate if combined uses this page’s math too.',
    );
  });
});

describe('publishedRateNote and the cause table (owner decision Q8)', () => {
  const EXCLUSION_TEXT =
    'The State may leave some costs, like paying back a loan for a school building, out of the extra charge for high spending. ' +
    'We don’t have those amounts yet, so this site’s math still counts them.';
  const withHartford: CombinerData = {
    ...FIXTURE_DATA,
    towns: { ...FIXTURE_DATA.towns, 'town/hartford': { ...FIXTURE_DATA.towns[town]!, label: 'Hartford', published_homestead_rate: 1.259 } },
  };

  it('adds the cause sentence for a town in the cause table', () => {
    expect(publishedRateNote({ town: 'town/hartford', today: today(1.2679) }, withHartford)).toBe(
      'The State published $1.2590 for Hartford. This page gets $1.2679. ' +
        'They are not the same, so this page’s math does not match the State’s for this town. ' +
        'The rate if combined uses this page’s math too. ' +
        EXCLUSION_TEXT,
    );
    // Within rounding, still no note at all.
    expect(publishedRateNote({ town: 'town/hartford', today: today(1.2593) }, withHartford)).toBeNull();
  });

  it('leaves a town outside the cause table as it was, whatever the boxes', () => {
    expect(Object.hasOwn(RESIDUAL_CAUSES, town)).toBe(false);
    for (const delta of [0.1, -0.1, 0.0006]) {
      const note = publishedRateNote({ town, today: today(published + delta) }, FIXTURE_DATA)!;
      expect(note.endsWith('The rate if combined uses this page’s math too.'), String(delta)).toBe(true);
    }
  });
});

describe('addTownRate', () => {
  it('keeps one rate for a town two pools agree on, and throws naming the town when they do not', () => {
    const out = new Map<string, TownRateToday>();
    addTownRate(out, 'town/aa', { district: 'ud/alpha', billed: 1.5 });
    addTownRate(out, 'town/aa', { district: 'ud/alpha', billed: 1.5 });
    expect([...out]).toEqual([['town/aa', { district: 'ud/alpha', billed: 1.5 }]]);
    expect(() => addTownRate(out, 'town/aa', { district: 'ud/alpha', billed: 1.6 })).toThrow(/town\/aa gets 1.5 .* and 1.6/);
    expect(() => addTownRate(out, 'town/aa', { district: 'ud/beta', billed: 1.5 })).toThrow(/town\/aa/);
  });
});

const generated = (name: string): string => fileURLToPath(new URL(`../generated/${name}`, import.meta.url));
const SKIP = 'site/src/generated is missing: run `npm run build:data`';

const loadReal = (ctx: { skip: (message: string) => never }) => {
  if (!existsSync(generated('combiner.json')) || !existsSync(generated('parameters.json'))) ctx.skip(SKIP);
  const data = JSON.parse(readFileSync(generated('combiner.json'), 'utf8')) as CombinerData;
  const sets = JSON.parse(readFileSync(generated('parameters.json'), 'utf8')) as RawParameterSet[];
  return { data, sets };
};

describe('publishedRateNote on the real FY2026 data, with the boxes as the page fills them', () => {
  it('marks exactly the towns of the districts whose published rate this page does not reproduce', (ctx) => {
    const { data, sets } = loadReal(ctx);
    const today = townRatesToday(data, sets);
    const marked = new Map<string, string>();
    for (const [town, { district, billed }] of today) {
      if (publishedRateNote({ town, today: { billedRate: { value: billed } } } as never, data) !== null) marked.set(town, district);
    }
    expect(today.size).toBe(201);
    expect([...new Set(marked.values())].sort()).toEqual(['town/buels-gore', 'town/canaan', 'town/hartford', 'ud/mountain-views']);
    expect([...marked.keys()].map((t) => nameOf(t, data)).sort()).toEqual([
      'Barnard',
      'Bridgewater',
      'Buels Gore',
      'Canaan',
      'Hartford',
      'Killington',
      'Plymouth',
      'Pomfret',
      'Reading',
      'Woodstock',
    ]);
    // Norwich is the fifth district the transition notes list; its town is shared with Dresden, so no rate today.
    expect(today.has('town/norwich')).toBe(false);
  });

  it('ends each of the 10 marked rows with its town’s cause', (ctx) => {
    const { data, sets } = loadReal(ctx);
    const ends: string[] = [];
    for (const [t, { billed }] of townRatesToday(data, sets)) {
      const note = publishedRateNote({ town: t, today: { billedRate: { value: billed } } } as never, data);
      if (note === null) continue;
      const cause = RESIDUAL_CAUSES[t];
      expect(cause, t).toBeDefined();
      expect(note.endsWith(`The rate if combined uses this page’s math too. ${causeSentence(nameOf(t, data), cause!)}`), t).toBe(true);
      ends.push(t);
    }
    expect(ends).toHaveLength(10);
  });

  it('gives each town one rate today, though 116 towns are in more than one pool', (ctx) => {
    const { data, sets } = loadReal(ctx);
    const avg = todayAverage(data, sets)!;
    const poolsOf = new Map<string, number>();
    for (const members of todayPools(data)) {
      const plan = planCombiner(todayPlanState(members, data, avg), data);
      if (plan.kind !== 'ready') continue;
      const towns = new Set(plan.members.flatMap((m) => m.towns.map((t) => t.town)));
      for (const t of towns) poolsOf.set(t, (poolsOf.get(t) ?? 0) + 1);
    }
    const today = townRatesToday(data, sets);
    const shared = [...today.keys()].filter((t) => (poolsOf.get(t) ?? 0) > 1);
    expect(shared).toHaveLength(116);
  });

  it('gives nothing when the parameter files have no live set for the year', (ctx) => {
    const { data, sets } = loadReal(ctx);
    expect(townRatesToday({ ...data, fiscal_year: 1999 }, sets).size).toBe(0);
  });
});
