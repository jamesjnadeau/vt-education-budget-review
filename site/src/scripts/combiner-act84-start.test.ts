import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { runCombiner } from '@vt-budget/model';

import { linkFigureNote } from './combiner-share.ts';
import {
  COUNT_MISTAKE_LINK,
  COUNT_MISTAKE_PATH,
  COUNT_MISTAKE_TEXT,
  countMistakeLine,
  planCombiner,
  pooledAct84Start,
  pooledAct84Text,
  readyPicks,
  stateDensity,
  type CombinerData,
} from './combiner-view.ts';
import { liveSets, publishedStatewideAverage, toParameterSet, type RawParameterSet } from './model-tool.ts';
import { nextStatewideAverage } from './statewide-average.ts';
import { FIXTURE_DATA, linkState } from './report/fixtures.ts';
import { openedCombinerState } from './report/combiner-rebuild.ts';

/**
 * The pooled Act 84 box's start (owner decision on PR #172, 2026-12-20; review PR #171 findings C1 and E5):
 * 2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17 (snapshot
 * model/statute/2026-10-22/act-2024-183-secs-16-17-25.txt): "In the event that a district with an equalized
 * homestead property tax rate that was decreased by this section merges with another district or districts,
 * the combined district shall receive the greatest decrease under the section available to any of the merged
 * districts." Sec. 25(a)(3) makes Sec. 17 take effect on passage; Act 84 Sec. 3(c) runs the decrease FY2025-FY2029,
 * so it applies to FY2026, the page's year.
 */

/** FIXTURE_DATA with each district's FY2025 Act 84 decrease set as given (null: not on file). */
function withDecreases(decreases: Record<string, number | null>): CombinerData {
  const districts = Object.fromEntries(
    Object.entries(FIXTURE_DATA.districts).map(([slug, d]) => [slug, slug in decreases ? { ...d, act84_decrease: decreases[slug] as number | null } : d]),
  );
  return { ...FIXTURE_DATA, districts };
}

describe('pooledAct84Start', () => {
  it('is the largest decrease of the picks, naming each district that has it', () => {
    const data = withDecreases({ 'town/alpha': 0.05, 'ud/beta-1': 0.12 });
    expect(pooledAct84Start(['town/alpha', 'ud/beta-1'], data)).toEqual({ value: 0.12, from: ['ud/beta-1'], unknown: [] });
    const tie = withDecreases({ 'town/alpha': 0.12, 'ud/beta-1': 0.12 });
    expect(pooledAct84Start(['town/alpha', 'ud/beta-1'], tie)).toEqual({ value: 0.12, from: ['town/alpha', 'ud/beta-1'], unknown: [] });
  });

  it('is 0 when no pick has a decrease, and for no picks', () => {
    expect(pooledAct84Start(['town/alpha', 'ud/beta-1'], FIXTURE_DATA)).toEqual({ value: 0, from: [], unknown: [] });
    expect(pooledAct84Start([], FIXTURE_DATA)).toEqual({ value: 0, from: [], unknown: [] });
  });

  it('leaves a decrease that is not on file out of the start, and names it', () => {
    const data = withDecreases({ 'town/alpha': null, 'ud/beta-1': 0.04 });
    expect(pooledAct84Start(['town/alpha', 'ud/beta-1'], data)).toEqual({ value: 0.04, from: ['ud/beta-1'], unknown: ['town/alpha'] });
    const none = withDecreases({ 'town/alpha': null, 'ud/beta-1': null });
    expect(pooledAct84Start(['town/alpha', 'ud/beta-1'], none)).toEqual({ value: 0, from: [], unknown: ['town/alpha', 'ud/beta-1'] });
  });
});

describe('pooledAct84Text', () => {
  it('says where the start comes from in plain words', () => {
    const data = withDecreases({ 'town/alpha': 0.05, 'ud/beta-1': 0.12 });
    const picks = ['town/alpha', 'ud/beta-1'];
    expect(pooledAct84Text(picks, data)).toBe(
      'It starts at $0.12, the FY2025 cut for Beta Unified Union School District #1. That is the largest cut of the districts you picked.',
    );
    const tie = withDecreases({ 'town/alpha': 0.12, 'ud/beta-1': 0.12 });
    expect(pooledAct84Text(picks, tie)).toBe(
      'It starts at $0.12, the FY2025 cut for Alpha and Beta Unified Union School District #1. That is the largest cut of the districts you picked.',
    );
    expect(pooledAct84Text(picks, FIXTURE_DATA)).toBe('It starts at 0, because none of the districts you picked got a cut.');
    expect(pooledAct84Text([], FIXTURE_DATA)).toBe('Pick districts and this box starts at the largest cut among them.');
  });

  it('names a district whose cut is not on file, and says the start leaves it out', () => {
    const picks = ['town/alpha', 'ud/beta-1'];
    expect(pooledAct84Text(picks, withDecreases({ 'town/alpha': null, 'ud/beta-1': 0.04 }))).toBe(
      'It starts at $0.04, the FY2025 cut for Beta Unified Union School District #1. That is the largest cut of the districts you picked. ' +
        'The cut for Alpha is not on file, so the start leaves it out.',
    );
    expect(pooledAct84Text(picks, withDecreases({ 'town/alpha': null, 'ud/beta-1': null }))).toBe(
      'No cut is on file for Alpha and Beta Unified Union School District #1, so it starts at 0.',
    );
  });
});

describe('openedCombinerState: the Act 84 box', () => {
  const starts = { publishedAverage: 15000, baseRate: 1.1, spending: {} };

  it('starts at the picks’ largest decrease when the link carries none', () => {
    const data = withDecreases({ 'town/alpha': 0.05, 'ud/beta-1': 0.12 });
    expect(openedCombinerState(linkState(), data, starts).act84).toBe('0.12');
    expect(openedCombinerState(linkState(), FIXTURE_DATA, starts).act84).toBe('0');
  });

  it('keeps a linked figure, even 0', () => {
    const data = withDecreases({ 'town/alpha': 0.05, 'ud/beta-1': 0.12 });
    expect(openedCombinerState(linkState({ act84: '0' }), data, starts).act84).toBe('0');
    expect(openedCombinerState(linkState({ act84: '0.3' }), data, starts).act84).toBe('0.3');
  });

  it('reads only the ready picks', () => {
    // The withheld district is left out with the switch off, so its decrease is not the start.
    const data = withDecreases({ 'town/alpha': 0.01, 'ud/beta-1': 0.02, 'ud/withheld-2': 0.2 });
    const picks = ['town/alpha', 'ud/beta-1', 'ud/withheld-2'];
    expect(openedCombinerState(linkState({ districts: picks }), data, starts).act84).toBe('0.02');
    expect(openedCombinerState(linkState({ districts: picks, lowerLimits: true }), data, starts).act84).toBe('0.2');
  });
});

describe('linkFigureNote: a linked Act 84 figure', () => {
  it('is listed only when it is not where the page starts for those picks', () => {
    const state = linkState({ act84: '0.12' });
    expect(linkFigureNote(state, null, 0.12)).toBeNull();
    expect(linkFigureNote(state, null, 0)?.items).toEqual(['Pooled Act 84 decrease: 0.12 dollars per $100.']);
    expect(linkFigureNote(linkState({ act84: '0' }), null, 0.12)?.items).toEqual(['Pooled Act 84 decrease: 0 dollars per $100.']);
    // With no start given, 0 is the start, as before.
    expect(linkFigureNote(linkState({ act84: '0' }), null)).toBeNull();
  });
});

describe('the count-mistake line', () => {
  it('says the State’s weighted counts include the mistake, and links /ltwadm-error/', () => {
    expect(COUNT_MISTAKE_TEXT).toBe('The State’s FY2026 weighted student counts, which this page uses for each district, include the counting mistake the State has said it made.');
    expect(COUNT_MISTAKE_LINK).toBe('Read about the mistake.');
    expect(COUNT_MISTAKE_PATH).toBe('/ltwadm-error/');
  });

  it('shows only when some pick uses the State’s weighted counts', () => {
    expect(countMistakeLine(['town/alpha', 'ud/beta-1'], FIXTURE_DATA)).toBe(false);
    const data: CombinerData = {
      ...FIXTURE_DATA,
      districts: { ...FIXTURE_DATA.districts, 'town/alpha': { ...FIXTURE_DATA.districts['town/alpha']!, aoe_weights: {} as never } },
    };
    expect(countMistakeLine(['town/alpha', 'ud/beta-1'], data)).toBe(true);
    expect(countMistakeLine([], data)).toBe(false);
  });
});

const generated = (name: string): string => fileURLToPath(new URL(`../generated/${name}`, import.meta.url));
const SKIP = 'site/src/generated is missing: run `npm run build:data`';

describe('the Act 84 start on the real FY2026 data', () => {
  it('starts a pool holding Norwich at Norwich’s 0.19', (ctx) => {
    if (!existsSync(generated('combiner.json'))) ctx.skip(SKIP);
    const data = JSON.parse(readFileSync(generated('combiner.json'), 'utf8')) as CombinerData;
    expect(data.districts['town/norwich']?.act84_decrease).toBe(0.19);
    expect(pooledAct84Start(['town/norwich', 'town/hartford'], data)).toEqual({ value: 0.19, from: ['town/norwich'], unknown: [] });
  });

  it('counts the study groups and unions that start above 0', (ctx) => {
    if (!existsSync(generated('combiner.json')) || !existsSync(generated('parameters.json'))) ctx.skip(SKIP);
    const data = JSON.parse(readFileSync(generated('combiner.json'), 'utf8')) as CombinerData;
    const sets = JSON.parse(readFileSync(generated('parameters.json'), 'utf8')) as RawParameterSet[];
    const set = liveSets(sets).find((s) => s.fiscal_year === data.fiscal_year) as RawParameterSet;
    const params = toParameterSet(set);
    const avg = nextStatewideAverage(publishedStatewideAverage(set), '', null)!.field;
    const pools = [...data.groupings.map((g) => g.members), ...Object.values(data.sus).map((s) => s.districts)];
    let runnable = 0;
    let nonzero = 0;
    let nonzeroRunnable = 0;
    let unknown = 0;
    for (const members of pools) {
      const ready = readyPicks(members, data);
      const start = pooledAct84Start(ready, data);
      if (start.unknown.length > 0) unknown += 1;
      if (start.value > 0) nonzero += 1;
      const plan = planCombiner(
        {
          ...linkState({ districts: members }),
          factor: '1',
          act84: String(start.value),
          density: String(stateDensity(ready, data)?.density ?? ''),
          avg,
        },
        data,
      );
      if (plan.kind !== 'ready') continue;
      runnable += 1;
      if (start.value > 0) nonzeroRunnable += 1;
      expect(runCombiner(params, plan.members, plan.options).assumptions.find((a) => a.key === 'pooled_act84_decrease')?.value).toBe(start.value);
    }
    expect(pools).toHaveLength(70);
    expect({ runnable, nonzero, nonzeroRunnable, unknown }).toEqual({ runnable: 42, nonzero: 45, nonzeroRunnable: 28, unknown: 0 });
  });

  it('moves the change for Group 10’s towns: Thetford’s cut is the start', (ctx) => {
    if (!existsSync(generated('combiner.json')) || !existsSync(generated('parameters.json'))) ctx.skip(SKIP);
    const data = JSON.parse(readFileSync(generated('combiner.json'), 'utf8')) as CombinerData;
    const sets = JSON.parse(readFileSync(generated('parameters.json'), 'utf8')) as RawParameterSet[];
    const set = liveSets(sets).find((s) => s.fiscal_year === data.fiscal_year) as RawParameterSet;
    const params = toParameterSet(set);
    const avg = nextStatewideAverage(publishedStatewideAverage(set), '', null)!.field;
    const members = data.groupings.find((g) => g.number === 10)!.members;
    const ready = readyPicks(members, data);
    expect(pooledAct84Start(ready, data)).toEqual({ value: 0.16, from: ['town/thetford'], unknown: [] });
    const change = (act84: string, town: string): number | null => {
      const plan = planCombiner({ ...linkState({ districts: members }), factor: '1', act84, density: String(stateDensity(ready, data)?.density ?? ''), avg }, data);
      if (plan.kind !== 'ready') throw new Error('Group 10 did not run');
      return runCombiner(params, plan.members, plan.options).towns.find((r) => r.town === town)?.delta ?? null;
    };
    // Before (the box at 0) and after (at 0.16): the rate today is each member's own and does not move.
    expect(change('0', 'town/thetford')).toBeCloseTo(-0.4408, 3);
    expect(change('0.16', 'town/thetford')).toBeCloseTo(-0.6422, 3);
    expect(change('0', 'town/corinth')).toBeCloseTo(0.3277, 3);
    expect(change('0.16', 'town/corinth')).toBeCloseTo(0.1472, 3);
  });
});
