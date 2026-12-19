/**
 * What the combiner island does when the count mode changes, replayed without a DOM.
 *
 * The island draws every list, count and gate from `mode` and `picked` each time (it keeps no
 * list of ready districts across a change), so replaying the same calls with the new mode is
 * what a click on the switch does. Real data; skipped when site/src/generated/combiner.json is
 * missing (run `npm run build:data`).
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { blockedCount, canLeaveDistricts, checkSummary, groupRows, readyCountText, togglePick } from './combiner-groups.ts';
import { blockedReason, readyPicks, type CombinerData, type CountMode } from './combiner-view.ts';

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
    const data = load(ctx);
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
    const data = load(ctx);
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
    const data = load(ctx);
    const lower = Object.values(data.districts).find((d) => d.lower_limit_ok === true)?.entity as string;
    expect(togglePick([], lower, data, 'published')).toEqual([]);
    expect(togglePick([], lower, data, 'lower_limits')).toEqual([lower]);
    expect(togglePick([lower], lower, data, 'published')).toEqual([]);
  });

  it('counts the districts that can’t be combined by the mode: 78 off, 48 on', (ctx) => {
    const data = load(ctx);
    expect(blockedCount(data, 'published')).toBe(78);
    expect(blockedCount(data, 'lower_limits')).toBe(48);
  });

  it('words the Group 13 card by the mode: “3 of 3 can run” off, “3 of 3 can run, 2 with lowest counts” on', (ctx) => {
    const data = load(ctx);
    const g13 = (mode: CountMode) => groupRows(data, mode).find((g) => g.number === 13);
    expect(g13('published')).toBeDefined();
    expect(readyCountText(g13('lower_limits') as NonNullable<ReturnType<typeof g13>>)).toBe('3 of 3 can run, 2 with lowest counts');
    const off = g13('published') as NonNullable<ReturnType<typeof g13>>;
    expect(readyCountText(off)).toBe(`${off.ready} of ${off.total} can run`);
  });
});
