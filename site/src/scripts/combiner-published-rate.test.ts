import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { runCombiner } from '@vt-budget/model';

import { liveSets, publishedStatewideAverage, toParameterSet, type RawParameterSet } from './model-tool.ts';
import { nextStatewideAverage } from './statewide-average.ts';
import { PUBLISHED_RATE_GAP, nameOf, planCombiner, pooledAct84Start, publishedRateNote, readyPicks, stateDensity, type CombinerData } from './combiner-view.ts';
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

const generated = (name: string): string => fileURLToPath(new URL(`../generated/${name}`, import.meta.url));
const SKIP = 'site/src/generated is missing: run `npm run build:data`';

describe('publishedRateNote on the real FY2026 data, with the boxes as the page fills them', () => {
  it('marks exactly the towns of the districts whose published rate this page does not reproduce', (ctx) => {
    if (!existsSync(generated('combiner.json')) || !existsSync(generated('parameters.json'))) ctx.skip(SKIP);
    const data = JSON.parse(readFileSync(generated('combiner.json'), 'utf8')) as CombinerData;
    const sets = JSON.parse(readFileSync(generated('parameters.json'), 'utf8')) as RawParameterSet[];
    const set = liveSets(sets).find((s) => s.fiscal_year === data.fiscal_year) as RawParameterSet;
    const params = toParameterSet(set);
    const avg = nextStatewideAverage(publishedStatewideAverage(set), '', null)!.field;
    const pools = [...data.groupings.map((g) => g.members), ...Object.values(data.sus).map((s) => s.districts)];
    const withToday = new Set<string>();
    const marked = new Map<string, string>();
    for (const members of pools) {
      const density = stateDensity(members, data)?.density;
      const plan = planCombiner(
        {
          year: data.fiscal_year,
          districts: members,
          factor: '1',
          // The page's start (Act 84 Sec. 3(g)(1)): it moves only the rate if combined, never a member's rate today.
          act84: String(pooledAct84Start(readyPicks(members, data), data).value),
          density: density === undefined ? '' : String(density),
          statePlaced: '',
          poverty: '',
          el: '',
          school: '',
          enrollment: '',
          schoolIn: '',
          avg,
          povertyEstimate: false,
          elEstimate: false,
        },
        data,
      );
      if (plan.kind !== 'ready') continue;
      for (const row of runCombiner(params, plan.members, plan.options).towns) {
        if (row.today?.billedRate.value == null) continue;
        withToday.add(row.town);
        if (publishedRateNote(row, data) !== null) marked.set(row.town, row.district);
      }
    }
    expect(withToday.size).toBe(201);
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
    expect(withToday.has('town/norwich')).toBe(false);
  });
});
