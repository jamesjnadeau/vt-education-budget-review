import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { EXPLAIN, groupRateReason, showsGroupRateCard, showsTownRateNotes } from './rate-copy.ts';
import { buildJourney } from './journey.ts';

const levels = ['district', 'union', 'grouping'] as const;

describe('groupRateReason', () => {
  it.each(levels)('%s reason keeps the old wording out', (level) => {
    expect(groupRateReason(level)).not.toContain('sets ' + 'its own');
  });

  it.each(levels)('%s reason has no semicolon', (level) => {
    expect(groupRateReason(level)).not.toContain(';');
  });

  it('district reason names the voters and the CLA', () => {
    const text = groupRateReason('district');
    expect(text).toContain('Voters approve');
    expect(text).toContain('CLA');
  });
});

describe('EXPLAIN', () => {
  it('points at the two FAQ answers', () => {
    expect(EXPLAIN.cla).toBe('/faq/#cla');
    expect(EXPLAIN.credit).toBe('/faq/#property-tax-credit');
  });
});

describe('rate furniture guards', () => {
  it('shows town rate notes only for a rate value', () => {
    expect(showsTownRateNotes({ kind: 'value' })).toBe(true);
    expect(showsTownRateNotes({ kind: 'blank' })).toBe(false);
  });
  it('shows the group rate card only when there is no range', () => {
    expect(showsGroupRateCard({ kind: 'value' })).toBe(false);
    expect(showsGroupRateCard({ kind: 'blank' })).toBe(true);
  });
});

describe('rate furniture on real towns', () => {
  const generated = new URL('../generated/', import.meta.url).pathname;
  const have = ['registry.json', 'combiner.json', 'adm-subgroups.json', 'groupings.json'].every((f) =>
    existsSync(generated + f),
  );
  const load = (f: string) => JSON.parse(readFileSync(generated + f, 'utf8'));
  const journey = (combiner: { towns: Record<string, object> }) =>
    buildJourney({
      registry: load('registry.json').entities,
      combiner: combiner as never,
      subgroups: load('adm-subgroups.json'),
      groupings: load('groupings.json'),
    });
  /**
   * combiner.json's published rate came from AOE's EdSpend copy, which had none for
   * North Bennington. Since owner decision Q9 (2026-12-20) it comes from the Tax table,
   * which has one (1.4691), so the blank-rate premise is put back here: the town's rate
   * as AOE's copy had it. The assertions are unchanged.
   */
  const undoQ9 = (c: { towns: Record<string, object> }) => ({
    ...c,
    towns: { ...c.towns, 'town/north-bennington': { ...c.towns['town/north-bennington'], published_homestead_rate: null } },
  });
  it.skipIf(!have)('gives North Bennington no notes and Milton the notes', () => {
    const j = journey(undoQ9(load('combiner.json')));
    expect(j.towns['north-bennington']?.rate.kind).toBe('blank');
    expect(showsTownRateNotes(j.towns['north-bennington']!.rate)).toBe(false);
    expect(showsTownRateNotes(j.towns['milton']!.rate)).toBe(true);
  });
  it.skipIf(!have)('gives North Bennington a rate, and so the notes, from the Tax table (Q9)', () => {
    const j = journey(load('combiner.json'));
    expect(j.towns['north-bennington']?.rate).toMatchObject({ kind: 'value', value: 1.4691 });
    expect(showsTownRateNotes(j.towns['north-bennington']!.rate)).toBe(true);
  });
});
