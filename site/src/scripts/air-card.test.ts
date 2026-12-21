import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { exampleDeflator, loadAirSetForTest } from './air-card.test-support.ts';
import { describe, expect, it } from 'vitest';

import { AIR_DEPARTURES, airCountsFor, buildAirCardModel } from './air-card.ts';
import type { CombinerData } from './combiner-view.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = JSON.parse(readFileSync(join(HERE, '..', 'generated', 'combiner.json'), 'utf8')) as CombinerData;
const listed = Object.keys(DATA.districts).filter((k) => (DATA.districts[k]?.blockers.length ?? 1) === 0);

describe('airCountsFor (real combiner data)', () => {
  // Re-derive with /workspace/scratch/air-counts.py (an independent script) if the data moves.
  it('has every count AOE publishes for the 120 listed districts, and names the ones it lacks', () => {
    expect(listed).toHaveLength(120);
    const have = (pick: (c: NonNullable<ReturnType<typeof airCountsFor>>) => number | null) =>
      listed.filter((k) => pick(airCountsFor(k, DATA)!) !== null).length;
    expect(have((c) => c.longTerm)).toBe(120);
    expect(have((c) => c.economicDisadvantage)).toBe(120);
    expect(have((c) => c.englishLearners)).toBe(120);
    expect(have((c) => c.prekindergarten)).toBe(120);
    expect(have((c) => c.grades6to8)).toBe(120);
    expect(have((c) => c.grades9to12)).toBe(120);
    expect(have((c) => c.schoolScale)).toBe(118);
    expect(have((c) => c.suScale)).toBe(110);
  });

  it('counts a district with no school as 0 for school size, not as missing', () => {
    const none = listed.filter((k) => (DATA.districts[k]!.schools ?? []).length === 0);
    expect(none).toHaveLength(18);
    for (const k of none) expect(airCountsFor(k, DATA)!.schoolScale).toBe(0);
  });

  it('works Alburgh out the way Exhibit 11 does: 150 x district / union, and the first 50 of its school', () => {
    const c = airCountsFor('town/alburgh', DATA)!;
    expect(c.longTerm).toBe(280.89);
    expect(c.schoolScale).toBe(50);
    expect(c.suScale).toBeCloseTo((150 * 280.89) / 913.98, 4);
  });

  it('returns null for a place the combiner does not hold', () => {
    expect(airCountsFor('town/nowhere', DATA)).toBeNull();
  });
});

describe('buildAirCardModel', () => {
  const series = exampleDeflator();

  it('asks for a district first', () => {
    const m = buildAirCardModel({ entity: null, data: DATA, set: loadAirSetForTest(false), series });
    expect(m.state).toBe('no_district');
    expect(m.paymentLine).toBeNull();
  });

  it('shows no dollar figure while the entries are unsigned, but still shows the counts', () => {
    const m = buildAirCardModel({ entity: 'town/alburgh', data: DATA, set: loadAirSetForTest(false), series });
    expect(m.state).toBe('unsigned');
    expect(m.payment).toBeNull();
    expect(m.paymentLine).toBeNull();
    expect(m.counts.find((c) => c.label === 'Long-term pupils')?.value).toBe(280.89);
    expect(JSON.stringify(m)).not.toMatch(/\$\d/);
  });

  it('gives an at-least figure, naming what is left out, once the entries are signed', () => {
    const m = buildAirCardModel({ entity: 'town/alburgh', data: DATA, set: loadAirSetForTest(true), series });
    expect(m.state).toBe('ready');
    expect(m.paymentLine).toMatch(/^At least \$[\d,]+ a year$/);
    expect(m.missing).toEqual(['special education counts by cost tier', 'career and technical education counts']);
  });

  it('adds typed counts, and drops "at least" only when nothing is left out', () => {
    const set = loadAirSetForTest(true);
    const base = buildAirCardModel({ entity: 'town/alburgh', data: DATA, set, series });
    const typed = buildAirCardModel({
      entity: 'town/alburgh',
      data: DATA,
      set,
      series,
      typed: { sped: [10, null, null, null], cteStandard: 2, cteHigh: null },
    });
    expect(typed.payment! - base.payment!).toBeGreaterThan(0);
    expect(typed.missing).toEqual([]);
    expect(typed.paymentLine).toMatch(/^\$[\d,]+ a year$/);
  });

  it('says why when a district lacks a count, instead of showing 0', () => {
    const data = structuredClone(DATA) as { districts: Record<string, { english_learners: number | null }> } & CombinerData;
    data.districts['town/alburgh']!.english_learners = null;
    const m = buildAirCardModel({ entity: 'town/alburgh', data, set: loadAirSetForTest(true), series });
    expect(m.state).toBe('blocked');
    expect(m.payment).toBeNull();
    expect(m.why).toMatch(/not published/);
  });

  it('always lists how its inputs differ from the report’s, in words a reader can follow', () => {
    const m = buildAirCardModel({ entity: 'town/alburgh', data: DATA, set: loadAirSetForTest(false), series });
    expect(m.departures).toBe(AIR_DEPARTURES);
    expect(m.departures.length).toBeGreaterThanOrEqual(5);
    expect(m.heading).toMatch(/not law/);
  });
});
