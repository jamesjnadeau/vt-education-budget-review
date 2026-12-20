import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { runCombiner, type DeflatorRecord } from '@vt-budget/model';

import { combinerFy2025 } from '../combiner-foundation.ts';
import { fy2025Fill } from '../combiner-result.ts';
import { encodeCombiner } from '../combiner-share.ts';
import { MIN_DISTRICTS_MESSAGE, combinedDensity, combinedSubgroupEstimate, planCombiner, pooledAct84Start, readyPicks, stateDensity, type CombinerData, type CountMode } from '../combiner-view.ts';
import { foundationOrNull, foundationSetOf, homesteadBaseRate, liveSets, publishedStatewideAverage, toParameterSet, type RawParameterSet } from '../model-tool.ts';
import { nextStatewideAverage } from '../statewide-average.ts';
import { initialTicks } from '../wizard/town-picker.ts';
import { openedCombinerState, rebuildCombiner, type CombinerStarts } from './combiner-rebuild.ts';
import { FIXTURE_DATA, FIXTURE_SPENDING, linkState } from './fixtures.ts';

const generated = (name: string): string => fileURLToPath(new URL(`../../generated/${name}`, import.meta.url));
const SETS = JSON.parse(readFileSync(generated('parameters.json'), 'utf8')) as RawParameterSet[];
const set2026 = liveSets(SETS).find((s) => s.fiscal_year === 2026) as RawParameterSet;
const params2026 = toParameterSet(set2026);
const STARTS: CombinerStarts = {
  publishedAverage: publishedStatewideAverage(set2026),
  baseRate: homesteadBaseRate(params2026),
  spending: FIXTURE_SPENDING,
};
const inputs = { data: FIXTURE_DATA, sets: SETS, spending: FIXTURE_SPENDING, series: null };
const ready = readyPicks(['town/alpha', 'ud/beta-1'], FIXTURE_DATA);

describe('openedCombinerState', () => {
  it('fills what the page fills, and keeps what the link carries', () => {
    const opened = openedCombinerState(linkState(), FIXTURE_DATA, STARTS);
    expect(opened.factor).toBe('1');
    expect(opened.act84).toBe('0');
    expect(opened.avg).toBe(nextStatewideAverage(STARTS.publishedAverage, '', null)?.field);
    expect(opened.avg).not.toBe('');
    expect(opened.frate).toBe(nextStatewideAverage(STARTS.baseRate, '', null)?.field);
    expect(opened.density).toBe(String(stateDensity(ready, FIXTURE_DATA)?.density));
    // The State's figure, land plus water (2510 people over 98 square miles); the Census 2020 figure over land was 27.8.
    expect(opened.density).toBe('25.6');
    expect(combinedDensity(ready, FIXTURE_DATA)?.density2020).toBe(27.8);
    expect(opened.fy2025).toBe(fy2025Fill(false, combinerFy2025(ready, FIXTURE_SPENDING), ready.length).value);
    expect(opened.fy2025).toBe('3700000');
    expect(opened.poverty).toBe('');

    const flagged = openedCombinerState(linkState({ povertyEstimate: true, elEstimate: true }), FIXTURE_DATA, STARTS);
    expect(flagged.poverty).toBe(String(combinedSubgroupEstimate(ready, FIXTURE_DATA, 'frl')?.sum));
    expect(flagged.el).toBe(String(combinedSubgroupEstimate(ready, FIXTURE_DATA, 'ell')?.sum));

    const carried = linkState({
      factor: '0.9',
      act84: '0.02',
      density: '33',
      statePlaced: '2',
      poverty: '50',
      el: '7',
      avg: '14000',
      frate: '1.1',
      fyield: '12000',
      fy2025: '3500000',
    });
    expect(openedCombinerState(carried, FIXTURE_DATA, STARTS)).toEqual(carried);
  });

  it('ignores a linked FY2025 figure that is not a number, as the page does', () => {
    expect(openedCombinerState(linkState({ fy2025: 'abc' }), FIXTURE_DATA, STARTS).fy2025).toBe('3700000');
  });
});

describe('rebuildCombiner', () => {
  it("the rebuild of a page's link is the page's run", () => {
    const states = [
      linkState({ factor: '0.95', povertyEstimate: true }),
      linkState({ factor: '0.95', povertyEstimate: true, lowerLimits: true, districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'] }),
      linkState({ districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'] }),
    ];
    for (const s of states) {
      const rebuilt = rebuildCombiner(`?${encodeCombiner(s)}`, inputs);
      expect(rebuilt.kind).toBe('ran');
      if (rebuilt.kind !== 'ran') continue;
      const plan = planCombiner(openedCombinerState(s, FIXTURE_DATA, STARTS), FIXTURE_DATA);
      if (plan.kind !== 'ready') throw new Error('fixture plan did not run');
      const params = foundationOrNull(params2026, foundationSetOf(SETS), false, null, () => {})?.parameters ?? params2026;
      const page = runCombiner(params, plan.members, plan.options);
      expect(rebuilt.result.towns.map((r) => r.town)).toEqual(page.towns.map((r) => r.town));
      expect(rebuilt.result.townTrees.map((t) => t.pooled.billedRate.value)).toEqual(page.townTrees.map((t) => t.pooled.billedRate.value));
      expect(rebuilt.result.townTrees.map((t) => t.pooled.billedRate.status)).toEqual(page.townTrees.map((t) => t.pooled.billedRate.status));
    }
  });

  it('starts the pooled Act 84 decrease where the page does: the picks’ largest (Act 84 Sec. 3(g)(1)), and runs it', () => {
    const data: CombinerData = {
      ...FIXTURE_DATA,
      districts: {
        ...FIXTURE_DATA.districts,
        'town/alpha': { ...FIXTURE_DATA.districts['town/alpha']!, act84_decrease: 0.05 },
        'ud/beta-1': { ...FIXTURE_DATA.districts['ud/beta-1']!, act84_decrease: 0.12 },
      },
    };
    const s = linkState({ factor: '1', povertyEstimate: true, elEstimate: true, statePlaced: '0' });
    const rebuilt = rebuildCombiner(`?${encodeCombiner(s)}`, { ...inputs, data });
    if (rebuilt.kind !== 'ran') throw new Error('did not run');
    expect(rebuilt.state.act84).toBe(String(pooledAct84Start(readyPicks(s.districts, data), data).value));
    expect(rebuilt.state.act84).toBe('0.12');
    const params = foundationOrNull(params2026, foundationSetOf(SETS), false, null, () => {})?.parameters ?? params2026;
    const runWith = (act84: string) => {
      const plan = planCombiner({ ...openedCombinerState(s, data, STARTS), act84 }, data);
      if (plan.kind !== 'ready') throw new Error('fixture plan did not run');
      return runCombiner(params, plan.members, plan.options);
    };
    const page = runWith('0.12');
    expect(rebuilt.result.townTrees.map((t) => t.pooled.billedRate.value)).toEqual(page.townTrees.map((t) => t.pooled.billedRate.value));
    expect(rebuilt.result.assumptions.find((a) => a.key === 'pooled_act84_decrease')?.value).toBe(0.12);
    // The fixture's equalized rate sits at Act 84's $1.00 floor (Sec. 3(d)), so its rates do not move with the
    // decrease; combiner-act84-start.test.ts shows real towns' rates moving.
    const zero = runWith('0');
    expect(zero.assumptions.find((a) => a.key === 'pooled_act84_decrease')?.value).toBe(0);
    // A link that carries a figure keeps it.
    const linked = rebuildCombiner(`?${encodeCombiner({ ...s, act84: '0' })}`, { ...inputs, data });
    if (linked.kind !== 'ran') throw new Error('did not run');
    expect(linked.state.act84).toBe('0');
    expect(linked.result.townTrees.map((t) => t.pooled.billedRate.value)).toEqual(zero.townTrees.map((t) => t.pooled.billedRate.value));
  });

  it('ticks follow t, and every town without it', () => {
    const one = rebuildCombiner(`?${encodeCombiner({ ...linkState(), towns: ['town/beta'] })}`, inputs);
    if (one.kind !== 'ran') throw new Error('did not run');
    expect(one.ticks).toEqual(new Set(['town/beta']));
    const all = rebuildCombiner(`?${encodeCombiner(linkState())}`, inputs);
    if (all.kind !== 'ran') throw new Error('did not run');
    expect(all.ticks).toEqual(initialTicks(all.towns));
    expect(all.ticks.has('town/gamma')).toBe(false);
  });

  it('says why a link cannot run', () => {
    const single = rebuildCombiner('?y=2026&d=town/alpha', inputs);
    expect(single).toMatchObject({ kind: 'none', message: MIN_DISTRICTS_MESSAGE });
    expect(rebuildCombiner('', inputs)).toMatchObject({ kind: 'none', message: MIN_DISTRICTS_MESSAGE });
    const year = rebuildCombiner('?y=1999&d=town/alpha,ud/beta-1', inputs);
    expect(year.notes.ignoredYear).toBe('1999');
    expect(year.kind).toBe('ran');
    const unknown = rebuildCombiner('?y=2026&d=town/alpha,ud/nope,ud/beta-1', inputs);
    expect(unknown.notes.unknown).toEqual(['ud/nope']);
    const bad = rebuildCombiner('?y=2026&d=town/alpha,ud/beta-1&factor=-2', inputs);
    expect(bad).toMatchObject({ kind: 'none', message: 'The spending factor must be a number above 0, like 1 or 0.95.' });
    expect(rebuildCombiner('?d=town/alpha,ud/beta-1', { ...inputs, sets: [] })).toMatchObject({ kind: 'none', message: 'No law numbers are on file for this year.' });
  });
});

describe('rebuildCombiner on the real build', () => {
  const combinerPath = generated('combiner.json');
  // Counts by script, not pinned: the real counts move as the data does. Each group runs
  // exactly when the page's own plan for it is ready.
  it('runs every study group the page can run, in both count modes', (ctx) => {
    if (!existsSync(combinerPath)) ctx.skip();
    const data = JSON.parse(readFileSync(combinerPath, 'utf8')) as CombinerData;
    const deflator = JSON.parse(readFileSync(generated('deflator.json'), 'utf8')) as DeflatorRecord;
    const real = { data, sets: SETS, spending: {}, series: deflator };
    const starts: CombinerStarts = { publishedAverage: STARTS.publishedAverage, baseRate: STARTS.baseRate, spending: {} };
    for (const mode of ['published', 'lower_limits'] as CountMode[]) {
      let ran = 0;
      let expected = 0;
      for (const g of data.groupings) {
        const s = linkState({ districts: g.members, ...(mode === 'lower_limits' ? { lowerLimits: true } : {}) });
        const rebuilt = rebuildCombiner(`?${encodeCombiner(s)}`, real);
        const plan = planCombiner(openedCombinerState(s, data, starts), data);
        if (plan.kind === 'ready') expected += 1;
        expect(rebuilt.kind, `group ${g.number} ${mode}`).toBe(plan.kind === 'ready' ? 'ran' : 'none');
        if (rebuilt.kind === 'ran') {
          ran += 1;
          expect(rebuilt.towns).toHaveLength(rebuilt.result.towns.length);
        }
      }
      expect(ran).toBe(expected);
      expect(ran).toBeGreaterThan(0);
    }
  }, 60_000);

  it('a link with poverty, EL and school entries opens; the engine ignores them when every pick has AOE figures', (ctx) => {
    if (!existsSync(combinerPath)) ctx.skip();
    const data = JSON.parse(readFileSync(combinerPath, 'utf8')) as CombinerData;
    const real = { data, sets: SETS, spending: {}, series: null };
    const group = data.groupings.find((g) => g.number === 1);
    expect(group).toBeDefined();
    const plain = linkState({ districts: group!.members });
    const withEntries = linkState({
      districts: group!.members,
      poverty: '5000',
      el: '700',
      school: 'Hilltop School',
      enrollment: '40',
      schoolIn: group!.members[0]!,
      povertyEstimate: true,
    });
    const a = rebuildCombiner(`?${encodeCombiner(plain)}`, real);
    const b = rebuildCombiner(`?${encodeCombiner(withEntries)}`, real);
    if (a.kind !== 'ran' || b.kind !== 'ran') throw new Error('group 1 did not run');
    // The entries ride along in the opened boxes, but change no number.
    expect(b.state.poverty).not.toBe('');
    expect(b.result.towns.map((r) => [r.town, r.today?.billedRate.value ?? null, r.pooled?.billedRate.value ?? null, r.delta])).toEqual(
      a.result.towns.map((r) => [r.town, r.today?.billedRate.value ?? null, r.pooled?.billedRate.value ?? null, r.delta]),
    );
    expect(b.result.pooled.membership.total.value).toBe(a.result.pooled.membership.total.value);
    expect(b.result.assumptions.map((x) => x.key)).toEqual(a.result.assumptions.map((x) => x.key));
    // A bad hidden entry does not stop the run either.
    const bad = rebuildCombiner(`?${encodeCombiner(linkState({ districts: group!.members, poverty: '-3', school: 'Hilltop School', schoolIn: 'ud/nowhere' }))}`, real);
    expect(bad.kind).toBe('ran');
  });

  it('the rebuild of a real group link is the page’s run, rate today and change included', (ctx) => {
    if (!existsSync(combinerPath)) ctx.skip();
    const data = JSON.parse(readFileSync(combinerPath, 'utf8')) as CombinerData;
    const real = { data, sets: SETS, spending: {}, series: null };
    const starts: CombinerStarts = { publishedAverage: STARTS.publishedAverage, baseRate: STARTS.baseRate, spending: {} };
    const params = foundationOrNull(params2026, foundationSetOf(SETS), false, null, () => {})?.parameters ?? params2026;
    let todays = 0;
    for (const number of [1, 12, 17]) {
      const g = data.groupings.find((x) => x.number === number)!;
      const s = linkState({ districts: g.members });
      const rebuilt = rebuildCombiner(`?${encodeCombiner(s)}`, real);
      const plan = planCombiner(openedCombinerState(s, data, starts), data);
      if (rebuilt.kind !== 'ran' || plan.kind !== 'ready') throw new Error(`group ${number} did not run`);
      const page = runCombiner(params, plan.members, plan.options);
      const view = (r: typeof page) => r.towns.map((t) => [t.town, t.today?.billedRate.value ?? null, t.pooled?.billedRate.value ?? null, t.delta, t.direction]);
      expect(view(rebuilt.result), `group ${number}`).toEqual(view(page));
      todays += page.towns.filter((t) => t.today !== null).length;
    }
    expect(todays).toBeGreaterThan(0);
  });
});
