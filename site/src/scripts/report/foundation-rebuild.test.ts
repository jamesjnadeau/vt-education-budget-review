import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { foundationSetOf, liveSets, defaultLiveYear, publishedStatewideAverage, type RawParameterSet, type ResolvedAdmData } from '../model-tool.ts';
import type { AoeCountsData } from '../aoe-count-plans.ts';
import type { CombinerData } from '../combiner-view.ts';
import { encodeScenario, type Scenario } from '../share-link.ts';
import { stateDistrictTable, type StateDistrictTable } from '../state-parts.ts';
import { boxTexts } from '../wizard/matrix-reader.ts';
import { treeMatrix } from '../wizard/tree-matrix.ts';
import { NO_CHOICES_MESSAGE, openedFoundation, rebuildFoundation, type FoundationRebuild } from './foundation-rebuild.ts';
import { foundationReport } from './foundation-report.ts';

const generated = (name: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(`../../generated/${name}`, import.meta.url)), 'utf8'));
const SETS = generated('parameters.json') as RawParameterSet[];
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
    // The yield box also starts at the year's property yield (a what-if; Task 7 of the stand-in plan).
    expect(openedFoundation('?mode=2027', SETS, FOUNDATION).filled).toEqual(new Set(['statewide-avg', 'foundation-rate', 'foundation-yield']));
    expect(openedFoundation('?mode=2027&statewide_avg=12345&foundation_rate=1&foundation_yield=8000', SETS, FOUNDATION).filled).toEqual(new Set());
    expect(openedFoundation('?mode=2027&statewide_avg=12345', SETS, FOUNDATION).scenario['statewide-avg']).toBe('12345');
    expect(openedFoundation('?mode=2027', SETS, FOUNDATION).scenario['foundation-rate']).toBeDefined();
    expect(openedFoundation('?mode=2027&foundation_rate=1.2', SETS, FOUNDATION).scenario['foundation-rate']).toBe('1.2');
    // No foundation set: the card cannot show, so its rate box is not filled.
    expect(openedFoundation('?mode=2027', SETS, { set: null, series: null }).scenario['foundation-rate']).toBeUndefined();
    expect(openedFoundation('?mode=2027', SETS, { set: null, series: null }).scenario['foundation-yield']).toBeUndefined();
  });

  it('the yield box starts at the year’s property yield, a carried yield stays, and a year with no yield leaves it blank', () => {
    expect(openedFoundation('?mode=2027', SETS, FOUNDATION).scenario['foundation-yield']).toBe('9401');
    expect(openedFoundation('?mode=2027&foundation_yield=8000', SETS, FOUNDATION).scenario['foundation-yield']).toBe('8000');
    // FY2028 carries its yield only as a forecast (value null): nothing to start from.
    expect(openedFoundation('?mode=2028', SETS, FOUNDATION).scenario['foundation-yield']).toBeUndefined();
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

  it('a link that carries only a district (and report params) has no choices in it', () => {
    expect(rebuildFoundation('?district=town%2Fmilton', { sets: SETS, foundation: FOUNDATION })).toEqual({ kind: 'none', message: NO_CHOICES_MESSAGE });
    expect(rebuildFoundation('?district=town%2Fmilton&ps=v&filled=econ', { sets: SETS, foundation: FOUNDATION })).toEqual({
      kind: 'none',
      message: NO_CHOICES_MESSAGE,
    });
  });
});

// Plan 2026-12-20-model-matches-state, Task 9 (owner's decision Q3): the report re-applies the
// State's parts for the link's district, from the page's build-time table, by the island's rule.
describe("rebuildFoundation with the State's parts", () => {
  const TABLE: StateDistrictTable = stateDistrictTable({
    resolved: generated('resolved-adm.json') as ResolvedAdmData,
    combiner: generated('combiner.json') as CombinerData,
    aoeCounts: generated('aoe-counts.json') as AoeCountsData,
    sets: liveSets(SETS),
  });
  const milton = TABLE['town/milton']!;
  /** A link holding Milton's loaded boxes (blank ones left out, as a share link does), plus `over`. */
  const link = (over: Scenario, loaded: Record<string, string> = milton.loaded.plain): string =>
    `?${encodeScenario({ 'parameter-mode': '2026', 'load-entity': 'town/milton', ...loaded, ...over })}`;
  /** Rebuild `query` with the table, or with no `stateDistricts` input at all when `table` is 'none' (the run before Task 9). */
  const run = (query: string, table: StateDistrictTable | 'none' = TABLE): Extract<FoundationRebuild, { kind: 'ran' }> => {
    const rebuilt = rebuildFoundation(query, table === 'none' ? { sets: SETS, foundation: FOUNDATION } : { sets: SETS, foundation: FOUNDATION, stateDistricts: table });
    if (rebuilt.kind !== 'ran') throw new Error(`${query} did not run`);
    return rebuilt;
  };
  /** The report the page draws from a rebuild (as index.astro builds it), at a fixed time. */
  const reportOf = (query: string, rebuilt: Extract<FoundationRebuild, { kind: 'ran' }>) => {
    const mode = rebuilt.mode;
    return foundationReport({
      computed: rebuilt.computed,
      mode,
      set: mode.kind === 'example' ? null : (liveSets(SETS).find((s) => s.fiscal_year === mode.year) ?? null),
      foundationSet: FOUNDATION.set,
      scenario: rebuilt.scenario,
      estimates: rebuilt.estimates,
      filled: new Set([...rebuilt.extras.filled, ...rebuilt.filled]),
      district: rebuilt.extras.district,
      districtName: null,
      link: `https://x/model/foundation/report/${query}`,
      dataBuilt: '2026-12-20',
      linkToken: rebuilt.extras.token,
      now: new Date('2026-12-20T12:00:00Z'),
    });
  };
  const SOURCE_ITEM = 'State’s weighted pupil count';

  it("Milton's loaded boxes in FY2026: AOE's count, every part the State's", () => {
    const rebuilt = run(link({}));
    expect(Math.abs((rebuilt.computed.membership.total.value as number) - 2417.47)).toBeLessThanOrEqual(0.01);
    expect(rebuilt.computed.state?.fully).toBe(true);
    expect(rebuilt.computed.state?.edited).toEqual(new Set());
  });

  it('a box the link holds that differs from the load counts as edited: econ 700 switches only poverty', () => {
    const rebuilt = run(link({ econ: '700' }));
    expect(rebuilt.computed.state?.computed).toEqual(new Set(['poverty']));
    expect(rebuilt.computed.state?.edited).toEqual(new Set(['econ']));
    expect(rebuilt.computed.membership.total.value).toBeCloseTo(2497.49, 6);
  });

  it("the adjusted option uses the adjusted load's boxes", () => {
    const rebuilt = run(link({ 'parameter-mode': '2026-adjusted' }, milton.loaded.adjusted));
    expect(rebuilt.computed.state?.computed).toEqual(new Set(['poverty', 'english']));
    expect(rebuilt.computed.membership.total.value).toBeCloseTo(2374.28615, 6);
  });

  it('no State parts for FY2027, su/milton, town/nowhere, Object names, or with no table (as before)', () => {
    expect(run(link({ 'parameter-mode': '2027' })).computed.state).toBeNull();
    for (const district of ['su/milton', 'town/nowhere', '__proto__', 'constructor', '<b>x</b>']) {
      expect(run(link({ 'load-entity': district })).computed.state, district).toBeNull();
    }
    expect(run(link({}), 'none').computed.state).toBeNull();
  });

  it('a link with no district, or a district or year with no parts, draws the same report with or without the table', () => {
    const queries = [
      // No district.
      `?${encodeScenario({ 'parameter-mode': '2026', ...milton.loaded.plain })}`,
      '?mode=2027&econ=3&ps=d&filled=statewide_avg',
      '?mode=example&spending=14000000',
      // A district or year with no published parts.
      link({ 'parameter-mode': '2027' }),
      link({ 'load-entity': 'su/milton' }),
      link({ 'load-entity': 'town/nowhere' }),
      link({ 'load-entity': 'town/averill' }),
      link({ 'load-entity': '__proto__' }),
    ];
    for (const query of queries) {
      const withTable = run(query);
      const without = run(query, 'none');
      expect(withTable.computed.state, query).toBeNull();
      expect(withTable.computed.result.billed.value, query).toBe(without.computed.result.billed.value);
      expect(withTable.computed.membership.total.value, query).toBe(without.computed.membership.total.value);
      expect(JSON.stringify(reportOf(query, withTable)), query).toBe(JSON.stringify(reportOf(query, without)));
      expect(reportOf(query, withTable).lines.some((l) => l.item === SOURCE_ITEM), query).toBe(false);
    }
  });

  it("the report names AOE's weighting file as the source of the count while the State's parts are in use", () => {
    const query = link({});
    const line = reportOf(query, run(query)).lines.find((l) => l.item === SOURCE_ITEM);
    expect(line?.section).toBe('source');
    expect(line?.note).toBe('AOE FY2026 weighting file');
    // Final review I1: with one part the reader's, the report names AOE's file only for the other parts.
    const edited = reportOf(query, run(link({ econ: '700' }))).lines;
    expect(edited.some((l) => l.item === SOURCE_ITEM)).toBe(false);
    expect(edited.find((l) => l.item === 'State’s figures')?.note).toMatch(/^AOE FY2026 weighting file, for /);
    expect(reportOf(query, run(query, 'none')).lines.some((l) => l.item === SOURCE_ITEM)).toBe(false);
  });
});

// Plan 2026-12-21-model-aoe-density, Task 2.3: the report page embeds combiner.json's
// `district_density_sources` (window.__VT_DENSITY_SOURCES__) and the rebuild hands the year's entry on.
describe('the density source on the report page', () => {
  const SOURCES = (generated('combiner.json') as CombinerData).district_density_sources ?? {};

  it('the report page reads the density source from the embedded table', () => {
    const at = (query: string, densitySources?: CombinerData['district_density_sources']) => {
      const rebuilt = rebuildFoundation(query, { sets: SETS, foundation: FOUNDATION, densitySources });
      if (rebuilt.kind !== 'ran') throw new Error(`${query} did not run`);
      return rebuilt.densitySource;
    };
    expect(at('?mode=2026&density=176.7', SOURCES)).toEqual(SOURCES['2026']);
    expect(at('?mode=2026&density=176.7', SOURCES)).toMatchObject({ kind: 'sparsity_file', population_year: 2023 });
    expect(at('?mode=2028&density=174.6', SOURCES)).toMatchObject({ kind: 'weighting_calculator', data_as_of: '2026-12-18' });
    expect(at('?mode=example&density=30', SOURCES)).toBeNull();
    expect(at('?mode=2026&density=176.7')).toBeNull();
    // A key only on Object's prototype is not a year.
    expect(at('?mode=2026&density=1', { ...SOURCES, ['2026']: undefined } as unknown as CombinerData['district_density_sources'])).toBeNull();
  });
});
