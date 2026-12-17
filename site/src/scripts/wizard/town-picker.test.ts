/**
 * The town picker's pure state, shared by the combiner and (phase 2) `/model/`.
 * No DOM: ticks are a set of town slugs; a town with a `reason` can never be ticked.
 */

import { describe, expect, it } from 'vitest';

import { activeTown, initialTicks, setAll, tabStyle, toggleTick, type PickerTown } from './town-picker.ts';

function town(slug: string, reason: string | null = null, cla: number | null = 1): PickerTown {
  return { slug, label: slug.replace('town/', ''), cla, reason };
}

const A = town('town/a');
const B = town('town/b');
const C = town('town/c');
const NO_CLA = town('town/nocla', 'This town has no common level of appraisal.', null);
const TWO = town('town/two', 'Two districts tax this town.');
const TOWNS = [A, NO_CLA, B, TWO, C];

describe('initialTicks', () => {
  it('ticks every town that has no reason, and skips the ones that do', () => {
    expect([...initialTicks(TOWNS)]).toEqual(['town/a', 'town/b', 'town/c']);
  });

  it('is empty when every town has a reason', () => {
    expect(initialTicks([NO_CLA, TWO]).size).toBe(0);
    expect(initialTicks([]).size).toBe(0);
  });
});

describe('toggleTick', () => {
  it('ticks an unticked town', () => {
    const next = toggleTick(new Set(['town/a']), 'town/b', TOWNS);
    expect([...next].sort()).toEqual(['town/a', 'town/b']);
  });

  it('unticks a ticked town when another stays ticked', () => {
    const next = toggleTick(new Set(['town/a', 'town/b']), 'town/a', TOWNS);
    expect([...next]).toEqual(['town/b']);
  });

  it('refuses to untick the last ticked town', () => {
    const next = toggleTick(new Set(['town/a']), 'town/a', TOWNS);
    expect([...next]).toEqual(['town/a']);
  });

  it('refuses to tick a town that has a reason', () => {
    const next = toggleTick(new Set(['town/a']), 'town/nocla', TOWNS);
    expect([...next]).toEqual(['town/a']);
    expect(toggleTick(new Set(['town/a']), 'town/two', TOWNS).has('town/two')).toBe(false);
  });

  it('ignores a slug that is not in the list', () => {
    expect([...toggleTick(new Set(['town/a']), 'town/ghost', TOWNS)]).toEqual(['town/a']);
  });

  it('does not change the set it was given', () => {
    const ticks = new Set(['town/a', 'town/b']);
    const next = toggleTick(ticks, 'town/a', TOWNS);
    expect(next).not.toBe(ticks);
    expect([...ticks]).toEqual(['town/a', 'town/b']);
  });

  it('counts only towns still in the list, so a stale tick does not hide a last-town untick', () => {
    // 'town/gone' is no longer a town; the only live tick is town/a.
    const next = toggleTick(new Set(['town/a', 'town/gone']), 'town/a', TOWNS);
    expect(next.has('town/a')).toBe(true);
  });
});

describe('setAll', () => {
  it('on ticks every town without a reason and never one with a reason', () => {
    const all = setAll(TOWNS, true);
    expect([...all]).toEqual(['town/a', 'town/b', 'town/c']);
    expect(all.has('town/nocla')).toBe(false);
    expect(all.has('town/two')).toBe(false);
  });

  it('off keeps the first town that can be ticked, never zero', () => {
    expect([...setAll(TOWNS, false)]).toEqual(['town/a']);
    expect([...setAll([NO_CLA, B, C], false)]).toEqual(['town/b']);
  });

  it('is empty when no town can be ticked', () => {
    expect(setAll([NO_CLA, TWO], true).size).toBe(0);
    expect(setAll([NO_CLA, TWO], false).size).toBe(0);
  });
});

describe('tabStyle', () => {
  it('uses tabs up to five towns and a select above five', () => {
    expect(tabStyle(0)).toBe('tabs');
    expect(tabStyle(1)).toBe('tabs');
    expect(tabStyle(5)).toBe('tabs');
    expect(tabStyle(6)).toBe('select');
    expect(tabStyle(40)).toBe('select');
  });
});

describe('activeTown', () => {
  it('keeps the current town while it is ticked', () => {
    expect(activeTown(new Set(['town/a', 'town/b']), TOWNS, 'town/b')).toBe('town/b');
  });

  it('falls back to the first ticked town, in list order, when the current one is unticked', () => {
    expect(activeTown(new Set(['town/c', 'town/b']), TOWNS, 'town/a')).toBe('town/b');
  });

  it('falls back when there is no current town', () => {
    expect(activeTown(new Set(['town/c']), TOWNS, null)).toBe('town/c');
  });

  it('never returns a town that has a reason, even if it is in the ticks', () => {
    expect(activeTown(new Set(['town/nocla', 'town/c']), TOWNS, 'town/nocla')).toBe('town/c');
  });

  it('is null when nothing is ticked', () => {
    expect(activeTown(new Set(), TOWNS, 'town/a')).toBeNull();
    expect(activeTown(new Set(['town/ghost']), TOWNS, null)).toBeNull();
  });
});
