/**
 * What the combiner island does when the count mode changes, replayed without a DOM.
 *
 * The island draws every list, count and gate from `mode` and `picked` each time (it keeps no
 * list of ready districts across a change), so replaying the same calls with the new mode is
 * what a click on the switch does.
 *
 * Most of these run on the frozen FY2026 copy of the switch's inputs
 * (`fixtures/combiner-lower-limit.fixture.json`, cut from combiner.json at origin/main 9eb803e:
 * the 30 `lower_limit_ok` districts, Alburgh, the members of groups 13 and 17, their towns and
 * SUs, and groupings 13 and 17; see `fixtures/combiner-lower-limit-fixture.ts`). The blocked
 * count stays on the real data, because it pins today's count; it is skipped when
 * site/src/generated/combiner.json is missing (run `npm run build:data`).
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { mergeParameterSets, runCombiner } from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';
import { describe, expect, it } from 'vitest';

import { blockedCount, canLeaveDistricts, checkSummary, groupRows, readyCountText, togglePick } from './combiner-groups.ts';
import { lowerNotice } from './combiner-lower-limit.ts';
import { loadLowerLimitFixture } from './fixtures/combiner-lower-limit-fixture.ts';
import type { CombinerShareState } from './combiner-share.ts';
import { blockedReason, planCombiner, readyPicks, type CombinerData, type CountMode } from './combiner-view.ts';

const file = fileURLToPath(new URL('../generated/combiner.json', import.meta.url));
const load = (ctx: { skip: (message: string) => never }): CombinerData => {
  if (!existsSync(file)) ctx.skip('site/src/generated/combiner.json is missing: run `npm run build:data`');
  return JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
};

/** What the island reads at each step of the switch, from the picks and the mode alone. */
const view = (picked: string[], data: CombinerData, mode: CountMode) => ({
  ready: readyPicks(picked, data, mode),
  canLeave: canLeaveDistricts(picked, data, mode),
  summary: checkSummary(picked, data, mode),
});

describe('the island’s mode change, replayed on the real data', () => {
  it('turning the switch off keeps the picks, moves lower-limit districts to the left-out list with today’s sentence, and re-gates Next', (ctx) => {
    const data = loadLowerLimitFixture();
    const lowerOnly = Object.values(data.districts).filter((d) => d.lower_limit_ok === true);
    expect(lowerOnly.length).toBeGreaterThanOrEqual(2);
    const picks = lowerOnly.slice(0, 2).map((d) => d.entity);

    // On: both run and Next is open.
    const on = view(picks, data, 'lower_limits');
    expect(on.ready).toEqual(picks);
    expect(on.canLeave).toBe(true);
    expect(on.summary.leftOut).toEqual([]);

    // Off, same picks (the island never changes `picked` on a mode change).
    const off = view(picks, data, 'published');
    expect(off.ready).toEqual([]);
    expect(off.canLeave).toBe(false);
    expect(off.summary.leftOut.map((l) => l.slug)).toEqual(picks);
    for (const l of off.summary.leftOut) {
      const d = data.districts[l.slug];
      expect(d, l.slug).toBeDefined();
      expect(l.reason).toBe(blockedReason(d as NonNullable<typeof d>, 'published'));
      expect(l.reason).toMatch(/^The State hides \d+ of its student counts\.$/);
    }

    // Back on: nothing was lost.
    expect(view(picks, data, 'lower_limits')).toEqual(on);
  });

  it('keeps a published district running when the switch goes off, so a mixed group drops only the lower-limit ones', (ctx) => {
    const data = loadLowerLimitFixture();
    const published = Object.values(data.districts).filter((d) => d.blockers.length === 0).slice(0, 2).map((d) => d.entity);
    const lower = Object.values(data.districts).find((d) => d.lower_limit_ok === true)?.entity as string;
    const picks = [...published, lower];
    expect(view(picks, data, 'lower_limits').ready).toEqual(picks);
    const off = view(picks, data, 'published');
    expect(off.ready).toEqual(published);
    expect(off.canLeave).toBe(true);
    expect(off.summary.leftOut.map((l) => l.slug)).toEqual([lower]);
  });

  it('adds a lower-limit district only while the mode is on, and takes one out in either mode', (ctx) => {
    const data = loadLowerLimitFixture();
    const lower = Object.values(data.districts).find((d) => d.lower_limit_ok === true)?.entity as string;
    expect(togglePick([], lower, data, 'published')).toEqual([]);
    expect(togglePick([], lower, data, 'lower_limits')).toEqual([lower]);
    expect(togglePick([lower], lower, data, 'published')).toEqual([]);
  });

  it('counts the districts that can’t be combined by the mode: 0 off, 0 on', (ctx) => {
    // Was 11 / 11 (P1): those 11 are not listed now (Q28/Q32), and every listed district can be combined.
    const data = load(ctx);
    expect(blockedCount(data, 'published')).toBe(0);
    expect(blockedCount(data, 'lower_limits')).toBe(0);
  });

  it('words the Group 13 card by the mode: “3 of 3 can run” off, “3 of 3 can run, 2 with lowest counts” on', (ctx) => {
    const data = loadLowerLimitFixture();
    const g13 = (mode: CountMode) => groupRows(data, mode).find((g) => g.number === 13);
    expect(g13('published')).toBeDefined();
    expect(readyCountText(g13('lower_limits') as NonNullable<ReturnType<typeof g13>>)).toBe('3 of 3 can run, 2 with lowest counts');
    const off = g13('published') as NonNullable<ReturnType<typeof g13>>;
    expect(readyCountText(off)).toBe(`${off.ready} of ${off.total} can run`);
  });
});

describe('what Result and step 9 hold on the real data, replayed as renderResult does', () => {
  const GENERATED = join(dirname(file), '.');
  const PARAMETER_DIR = fileURLToPath(new URL('../../../model/parameters/', import.meta.url));
  const needs = [join(GENERATED, 'resolved-adm.json'), join(PARAMETER_DIR, 'fy2026.yaml')];

  /**
   * renderResult (combiner-tool.ts) reads the boxes into a state (`readState`, with `lowerLimits: true`
   * only in the lower mode), calls `planCombiner(state, data)` and then
   * `runCombiner(params, plan.members, plan.options)`. `readState` and the island's `params` are not
   * exported, so this replicates them: the state of combiner-result.test.ts's real-data block, and the
   * parameter set that test joins (FY2026 and the signed foundation file).
   */
  function replay(data: CombinerData, picks: readonly string[], mode: CountMode) {
    const params = mergeParameterSets(
      loadParameterFile(join(PARAMETER_DIR, 'fy2026.yaml')),
      loadParameterFile(join(PARAMETER_DIR, 'fy2030-foundation.yaml')),
    );
    const avg = loadParameterFile(join(PARAMETER_DIR, 'fy2026.yaml')).inputs.get('statewide_average_per_pupil')?.value ?? null;
    const state: CombinerShareState = {
      year: 2026, districts: [...picks], factor: '1', act84: '0', density: '80', statePlaced: '10', poverty: '2000', el: '150',
      school: '', enrollment: '', schoolIn: '', avg: avg === null ? '' : String(avg), povertyEstimate: false, elEstimate: false,
    };
    if (mode === 'lower_limits') state.lowerLimits = true;
    const plan = planCombiner(state, data);
    if (plan.kind !== 'ready') throw new Error(`not ready: ${plan.kind}`);
    const outcome = runCombiner(params, plan.members, plan.options);
    return { outcome, notice: lowerNotice(outcome, readyPicks(picks, data, mode), data) };
  }
  const skipUnlessFiles = (ctx: { skip: (message: string) => never }): CombinerData => {
    for (const f of needs) if (!existsSync(f)) ctx.skip(`${f} is missing: run \`npm run build:data\``);
    return loadLowerLimitFixture();
  };

  it('Group 13 in the lower mode: 4 counts in 2 districts, About 13 of every 100, an estimated rate, the assumptions entry', (ctx) => {
    const data = skipUnlessFiles(ctx);
    const picks = data.groupings.find((g) => g.number === 13)!.members;
    const { outcome, notice } = replay(data, picks, 'lower_limits');
    expect(outcome.lowerLimits).toHaveLength(4);
    expect(new Set(outcome.lowerLimits.map((l) => l.entity)).size).toBe(2);
    expect(notice).not.toBeNull();
    expect(notice?.text.startsWith('These rates use the lowest possible student counts for 4 counts in 2 districts. ')).toBe(true);
    expect(notice?.share?.startsWith('About 13 of every 100')).toBe(true);
    // The engine labels the rate itself: the pooled rate of a town is `estimated`.
    expect(outcome.townTrees.map((t) => t.pooled.billedRate.status)).toContain('estimated');
    expect(outcome.assumptions.map((a) => a.key)).toContain('adm.lower_limits');
  });

  it('Group 17 (nothing hidden) in the lower mode: no lower limits, no notice, no assumptions entry, the published-mode result', (ctx) => {
    const data = skipUnlessFiles(ctx);
    const picks = data.groupings.find((g) => g.number === 17)!.members;
    const lower = replay(data, picks, 'lower_limits');
    const published = replay(data, picks, 'published');
    expect(lower.outcome.lowerLimits).toEqual([]);
    expect(lower.notice).toBeNull();
    expect(lower.outcome.assumptions.map((a) => a.key)).not.toContain('adm.lower_limits');
    // `ctx.nextId` is a closure per run, so compare the context by its data (parameters and tags).
    const plain = (o: typeof lower.outcome) => ({ ...o, ctx: { parameters: o.ctx.parameters, tags: o.ctx.tags } });
    expect(plain(lower.outcome)).toEqual(plain(published.outcome));
  });
});
