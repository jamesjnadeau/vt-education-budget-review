import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { foundationSetOf, liveSets, defaultLiveYear, publishedStatewideAverage, type RawParameterSet } from '../model-tool.ts';
import { encodeScenario } from '../share-link.ts';
import { boxTexts } from '../wizard/matrix-reader.ts';
import { treeMatrix } from '../wizard/tree-matrix.ts';
import { NO_CHOICES_MESSAGE, openedFoundation, rebuildFoundation } from './foundation-rebuild.ts';

const SETS = JSON.parse(readFileSync(fileURLToPath(new URL('../../generated/parameters.json', import.meta.url)), 'utf8')) as RawParameterSet[];
const FOUNDATION = { set: foundationSetOf(SETS), series: null };
const DEFAULT_YEAR = defaultLiveYear(liveSets(SETS));

describe('openedFoundation', () => {
  it('a link with no mode opens on the default year', () => {
    const opened = openedFoundation('?econ=30', SETS, FOUNDATION);
    expect(opened.mode).toEqual({ kind: 'live', year: DEFAULT_YEAR, adjusted: false });
    expect(opened.scenario['parameter-mode']).toBe(String(DEFAULT_YEAR));
  });

  it('mode=example opens the example; mode=2099 falls back', () => {
    expect(openedFoundation('?mode=example', SETS, FOUNDATION).mode).toEqual({ kind: 'example' });
    expect(openedFoundation('?mode=2099&econ=1', SETS, FOUNDATION).mode).toEqual({ kind: 'live', year: DEFAULT_YEAR, adjusted: false });
    expect(openedFoundation('?mode=2026-adjusted', SETS, FOUNDATION).mode).toEqual({ kind: 'live', year: 2026, adjusted: true });
  });

  it('a blank statewide average gets the published figure, and a carried one stays', () => {
    const published = publishedStatewideAverage(SETS.find((s) => s.fiscal_year === 2027));
    expect(published).not.toBeNull();
    expect(openedFoundation('?mode=2027', SETS, FOUNDATION).scenario['statewide-avg']).toBe(String(published));
    expect(openedFoundation('?mode=2027', SETS, FOUNDATION).filled).toEqual(new Set(['statewide-avg', 'foundation-rate']));
    expect(openedFoundation('?mode=2027&statewide_avg=12345&foundation_rate=1', SETS, FOUNDATION).filled).toEqual(new Set());
    expect(openedFoundation('?mode=2027&statewide_avg=12345', SETS, FOUNDATION).scenario['statewide-avg']).toBe('12345');
    expect(openedFoundation('?mode=2027', SETS, FOUNDATION).scenario['foundation-rate']).toBeDefined();
    expect(openedFoundation('?mode=2027&foundation_rate=1.2', SETS, FOUNDATION).scenario['foundation-rate']).toBe('1.2');
    // No foundation set: the card cannot show, so its rate box is not filled.
    expect(openedFoundation('?mode=2027', SETS, { set: null, series: null }).scenario['foundation-rate']).toBeUndefined();
  });

  it('keeps the estimates the link marks', () => {
    const opened = openedFoundation('?mode=2027&econ=30&el=5&est=econ&est_low=el', SETS, FOUNDATION);
    expect(opened.estimates.get('econ')?.how).toBe('a suggestion carried in the shared link');
    expect(opened.estimates.get('econ')?.lowerLimit).toBeUndefined();
    expect(opened.estimates.get('el')?.lowerLimit).toBe(true);
  });
});

describe('rebuildFoundation', () => {
  it("the rebuild of a scenario's link has the scenario's billed rate", () => {
    const names = ['FY2026 file', 'FY2027 file', 'FY2027 file, capital reserve and bonds'];
    const scenarios = treeMatrix().filter((s) => names.includes(s.name));
    expect(scenarios).toHaveLength(3);
    for (const s of scenarios) {
      const query = encodeScenario({ ...boxTexts(s.boxes, s.foundation), 'parameter-mode': String(s.parameters.fiscal_year) });
      const rebuilt = rebuildFoundation(`?${query}`, { sets: SETS, foundation: FOUNDATION });
      if (rebuilt.kind !== 'ran') throw new Error(`${s.name} did not run`);
      expect(rebuilt.computed.result.billed.value, s.name).toBe(s.result.rate.billedRate.value);
      expect(rebuilt.computed.result.billed.value, s.name).not.toBeNull();
      expect(rebuilt.computed.result.compare, s.name).not.toBeNull();
    }
  });

  it('says why an empty link cannot run, and carries the report params', () => {
    expect(rebuildFoundation('', { sets: SETS, foundation: FOUNDATION })).toEqual({ kind: 'none', message: NO_CHOICES_MESSAGE });
    expect(rebuildFoundation('?ps=v', { sets: SETS, foundation: FOUNDATION })).toEqual({ kind: 'none', message: NO_CHOICES_MESSAGE });
    const ran = rebuildFoundation('?mode=2027&econ=3&ps=d&district=ud/x&filled=statewide_avg', { sets: SETS, foundation: FOUNDATION });
    if (ran.kind !== 'ran') throw new Error('did not run');
    expect(ran.extras).toEqual({ token: 'd', district: 'ud/x', filled: new Set(['statewide-avg']) });
  });
});
