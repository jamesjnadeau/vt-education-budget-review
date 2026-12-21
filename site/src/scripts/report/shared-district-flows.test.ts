/**
 * Task 9 fix round 1: the sharer's page, the link it makes, the page that link opens and the
 * report built from it agree, for Milton (FY2026), on the real data. The page is emulated with the
 * island's own pure functions (districtLoadValues for what a load or a mode switch writes,
 * stateLoadFor / stateLoadAfterModeSwitch for the State load, linkScenario for the link,
 * sharedDistrictOpen for the open, stateLoadFromTable / rebuildFoundation for the report).
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import type { Mode } from '../adjusted-mode.ts';
import type { AoeCountsData } from '../aoe-count-plans.ts';
import type { CombinerData } from '../combiner-view.ts';
import { computeModel, parametersFor, type ModelComputed } from '../model-compute.ts';
import { foundationSetOf, liveSets, publishedStatewideAverage, type RawParameterSet, type ResolvedAdmData } from '../model-tool.ts';
import { SHARE_FIELDS, decodeEstimated, decodeScenario, encodeScenario, type Scenario } from '../share-link.ts';
import {
  DISTRICT_INPUT_IDS,
  districtLoadValues,
  linkScenario,
  sharedDistrictOpen,
  someStatePart,
  stateDistrictTable,
  stateFiguresLine,
  stateLoadAfterModeSwitch,
  stateLoadFor,
  type DistrictLoadData,
  type StateDistrictTable,
  type StateLoad,
} from '../state-parts.ts';
import { rebuildFoundation, type FoundationRebuild } from './foundation-rebuild.ts';
import { foundationReport } from './foundation-report.ts';

const at = (name: string): string => fileURLToPath(new URL(`../../generated/${name}`, import.meta.url));
const NAMES = ['parameters.json', 'resolved-adm.json', 'combiner.json', 'aoe-counts.json'];
const HAVE_DATA = NAMES.every((n) => existsSync(at(n)));

const PLAIN: Mode = { kind: 'live', year: 2026, adjusted: false };
const ADJUSTED: Mode = { kind: 'live', year: 2026, adjusted: true };
const FY2027: Mode = { kind: 'live', year: 2027, adjusted: false };
const MILTON = 'town/milton';
const SOURCE_ITEM = 'State’s weighted pupil count';
const MIXED_ITEM = 'Weighted pupil count';
const PARTS_ITEM = 'State’s figures';

const modeValue = (mode: Mode): string => (mode.kind === 'live' ? `${mode.year}${mode.adjusted ? '-adjusted' : ''}` : 'example');

describe.skipIf(!HAVE_DATA)('Milton: page, link, opened link and report agree', () => {
  let data: DistrictLoadData;
  let sets: RawParameterSet[];
  let table: StateDistrictTable;
  let options: Set<string>;
  let foundation: { set: RawParameterSet | null; series: null };

  beforeAll(() => {
    const read = <T>(name: string): T => JSON.parse(readFileSync(at(name), 'utf8')) as T;
    sets = read<RawParameterSet[]>('parameters.json');
    data = {
      resolved: read<ResolvedAdmData>('resolved-adm.json'),
      combiner: read<CombinerData>('combiner.json'),
      aoeCounts: read<AoeCountsData>('aoe-counts.json'),
      sets: liveSets(sets),
    };
    table = stateDistrictTable(data);
    options = new Set(Object.keys(data.combiner.districts));
    foundation = { set: foundationSetOf(sets), series: null };
  });

  /** The page's boxes after a fresh load of Milton in `mode`, as the island holds them (state-placed's 0, the year's average). */
  const loadedPage = (mode: Mode): Scenario => {
    const average = publishedStatewideAverage(data.sets.find((s) => s.fiscal_year === 2026));
    const page: Scenario = { 'parameter-mode': modeValue(mode), 'load-entity': MILTON, 'state-placed': '0', 'statewide-avg': String(average) };
    for (const [id, value] of Object.entries(districtLoadValues(MILTON, mode, data) ?? {})) if (value !== '') page[id] = value;
    return page;
  };
  /** The island's run on `page` (only shared boxes count; the pickers do not feed the math). */
  const runPage = (page: Scenario, mode: Mode, stateLoad: StateLoad | null): ModelComputed => {
    const computed = computeModel((id) => page[id] ?? '', {
      mode,
      parameters: parametersFor(mode, data.sets),
      foundation,
      estimates: new Map(),
      stateLoad,
    });
    if (computed === null) throw new Error('no run');
    return computed;
  };
  /** What the share button copies: the page's non-blank shared boxes, through linkScenario, with the boxes it marks as estimates. */
  const shareQuery = (page: Scenario, stateLoad: StateLoad | null, mode: Mode, estimated?: ReadonlySet<string>): string => {
    const shared = Object.fromEntries(SHARE_FIELDS.filter((f) => (page[f.id] ?? '') !== '').map((f) => [f.id, page[f.id] as string]));
    return encodeScenario(linkScenario(shared, stateLoad, mode), estimated);
  };
  /** The receiver's page: the link's boxes, the left-out ones blank, and the State load sharedDistrictOpen decides. */
  const openLink = (query: string, mode: Mode): { page: Scenario; stateLoad: StateLoad | null; open: ReturnType<typeof sharedDistrictOpen> } => {
    const linked = decodeScenario(query);
    const open = sharedDistrictOpen(linked, options, mode, data, decodeEstimated(query));
    if (open === null) {
      const { 'load-entity': _dropped, ...page } = linked;
      return { page, stateLoad: null, open };
    }
    // The island also writes the density an old link's Census figure gives way to (plan 2026-12-21-model-aoe-density, Task 2.4).
    const page: Scenario = { ...linked, ...Object.fromEntries(open.blank.map((id) => [id, ''])) };
    if (open.densityRefresh !== null) page['density'] = open.densityRefresh;
    return { page, stateLoad: open.stateLoad, open };
  };
  const rebuild = (query: string): Extract<FoundationRebuild, { kind: 'ran' }> => {
    const rebuilt = rebuildFoundation(`?${query}`, { sets, foundation, stateDistricts: table });
    if (rebuilt.kind !== 'ran') throw new Error('report did not run');
    return rebuilt;
  };
  const reportOf = (query: string, rebuilt: Extract<FoundationRebuild, { kind: 'ran' }>) => {
    const mode = rebuilt.mode;
    return foundationReport({
      computed: rebuilt.computed,
      mode,
      set: mode.kind === 'example' ? null : (liveSets(sets).find((s) => s.fiscal_year === mode.year) ?? null),
      foundationSet: foundation.set,
      scenario: rebuilt.scenario,
      estimates: rebuilt.estimates,
      filled: new Set([...rebuilt.extras.filled, ...rebuilt.filled]),
      district: rebuilt.extras.district,
      districtName: null,
      link: `https://x/model/foundation/report/?${query}`,
      dataBuilt: '2026-12-20',
      linkToken: rebuilt.extras.token,
      now: new Date('2026-12-20T12:00:00Z'),
    });
  };
  const count = (c: ModelComputed): number => c.membership.total.value as number;
  const billed = (c: ModelComputed): number => c.rate.billedRate.value as number;

  it('State load active: the link carries the district and opens at 2,417.47 / $1.2462; the report agrees and names AOE’s file', () => {
    const page = loadedPage(PLAIN);
    const stateLoad = stateLoadFor(MILTON, PLAIN, data, new Set());
    const sharer = runPage(page, PLAIN, stateLoad);
    expect(Math.abs(count(sharer) - 2417.47)).toBeLessThanOrEqual(0.01);
    expect(billed(sharer)).toBeCloseTo(1.2462, 4);

    const query = shareQuery(page, stateLoad, PLAIN);
    expect(query.startsWith('mode=2026&district=town%2Fmilton&')).toBe(true);
    const opened = openLink(query, PLAIN);
    expect(opened.open).not.toBeNull();
    const receiver = runPage(opened.page, PLAIN, opened.stateLoad);
    expect(count(receiver)).toBe(count(sharer));
    expect(billed(receiver)).toBe(billed(sharer));
    expect(receiver.state?.fully).toBe(true);

    const report = rebuild(query);
    expect(count(report.computed)).toBe(count(sharer));
    expect(billed(report.computed)).toBe(billed(sharer));
    expect(reportOf(query, report).lines.find((l) => l.item === SOURCE_ITEM)?.note).toBe('AOE FY2026 weighting file');
  });

  // Plan 2026-12-21-model-aoe-density, Task 2.4 (decision Q4): a link made before the change, which
  // marked the ticked density as an estimate (est=density; the owner's narrowing 2026-12-21, review 2a).
  it('the report page rebuilds the same: Milton’s link with 207.9 marked as an estimate gives the State’s count and no "you changed" line', () => {
    const page = { ...loadedPage(PLAIN), density: '207.9' };
    const query = shareQuery(page, stateLoadFor(MILTON, PLAIN, data, new Set()), PLAIN, new Set(['density']));
    expect(new URLSearchParams(query).get('density')).toBe('207.9');
    expect(new URLSearchParams(query).get('est')).toBe('density');
    const opened = openLink(query, PLAIN);
    expect(opened.page['density']).toBe('176.7');
    const receiver = runPage(opened.page, PLAIN, opened.stateLoad);
    expect(Math.abs(count(receiver) - 2417.47)).toBeLessThanOrEqual(0.01);
    expect(receiver.state?.fully).toBe(true);

    const report = rebuild(query);
    expect(report.scenario['density']).toBe('176.7');
    expect(report.computed.state?.fully).toBe(true);
    expect(report.computed.state?.edited).toEqual(new Set());
    expect(count(report.computed)).toBe(count(receiver));
    expect(billed(report.computed)).toBe(billed(receiver));
    const lines = reportOf(query, report).lines;
    expect(lines.find((l) => l.item === SOURCE_ITEM)?.note).toBe('AOE FY2026 weighting file');
    expect(lines.some((l) => l.item === MIXED_ITEM || l.item === PARTS_ITEM)).toBe(false);
    for (const l of lines) expect(`${l.note} ${l.shown}`).not.toMatch(/you changed|your numbers/i);
    // A density the sharer typed (50) still counts as theirs on the report.
    const typed = rebuild(shareQuery({ ...loadedPage(PLAIN), density: '50' }, stateLoadFor(MILTON, PLAIN, data, new Set()), PLAIN));
    expect(typed.scenario['density']).toBe('50');
    expect(typed.computed.state?.edited).toEqual(new Set(['density']));
  });

  it('a typed 207.9 (no estimate mark) is the sharer’s: the page and the report keep it and count it as edited', () => {
    const query = shareQuery({ ...loadedPage(PLAIN), density: '207.9' }, stateLoadFor(MILTON, PLAIN, data, new Set()), PLAIN);
    expect(new URLSearchParams(query).has('est')).toBe(false);
    const opened = openLink(query, PLAIN);
    expect(opened.page['density']).toBe('207.9');
    expect(opened.open?.typed.has('density')).toBe(true);
    const receiver = runPage(opened.page, PLAIN, opened.stateLoad);
    const report = rebuild(query);
    expect(report.scenario['density']).toBe('207.9');
    expect(report.computed.state?.edited).toEqual(new Set(['density']));
    expect(count(report.computed)).toBe(count(receiver));
    expect(billed(report.computed)).toBe(billed(receiver));
  });

  it('FY2026 → FY2027 → FY2026: the page shows its own 2,397.13 / $1.2573; the link has no district, and the opened page and report agree', () => {
    // The trip clears the State load (Task 6's rule) and the district inputs are refilled for FY2026.
    const first = stateLoadFor(MILTON, PLAIN, data, new Set());
    const away = stateLoadAfterModeSwitch(first, MILTON, FY2027, data, new Set());
    const back = stateLoadAfterModeSwitch(away, MILTON, PLAIN, data, new Set());
    expect(away).toBeNull();
    expect(back).toBeNull();
    const page = loadedPage(PLAIN);
    const sharer = runPage(page, PLAIN, back);
    expect(sharer.state).toBeNull();
    expect(Math.abs(count(sharer) - 2397.13)).toBeLessThanOrEqual(0.005);
    expect(billed(sharer)).toBeCloseTo(1.2573, 4);

    const query = shareQuery(page, back, PLAIN);
    expect(new URLSearchParams(query).has('district')).toBe(false);
    const opened = openLink(query, PLAIN);
    expect(opened.open).toBeNull();
    const receiver = runPage(opened.page, PLAIN, opened.stateLoad);
    expect(count(receiver)).toBe(count(sharer));
    expect(billed(receiver)).toBe(billed(sharer));
    expect(receiver.state).toBeNull();

    const report = rebuild(query);
    expect(report.computed.state).toBeNull();
    expect(count(report.computed)).toBe(count(sharer));
    expect(billed(report.computed)).toBe(billed(sharer));
    expect(reportOf(query, report).lines.some((l) => l.item === SOURCE_ITEM)).toBe(false);
    expect(report.extras.district).toBeNull();
  });

  /** The receiver's page after switching FY2026 plain → adjusted: applyDistrictInputs refills every untyped district input. */
  const switchToAdjusted = (opened: ReturnType<typeof openLink>): { page: Scenario; stateLoad: StateLoad | null } => {
    const open = opened.open!;
    const refill = districtLoadValues(MILTON, ADJUSTED, data) ?? {};
    const page: Scenario = { ...opened.page, 'parameter-mode': '2026-adjusted' };
    for (const id of DISTRICT_INPUT_IDS) if (!open.typed.has(id) && refill[id] !== undefined) page[id] = refill[id] as string;
    return { page, stateLoad: stateLoadAfterModeSwitch(opened.stateLoad, MILTON, ADJUSTED, data, open.typed) };
  };

  it('an opened link switched to FY2026 adjusted gives what a real load gives: 2,374.29 / $1.2700', () => {
    const page = loadedPage(PLAIN);
    const query = shareQuery(page, stateLoadFor(MILTON, PLAIN, data, new Set()), PLAIN);
    const switched = switchToAdjusted(openLink(query, PLAIN));
    expect(switched.page['econ-prior']).toBe('548.25');
    expect(switched.page['el-prior']).toBe('41.95');
    const receiver = runPage(switched.page, ADJUSTED, switched.stateLoad);
    expect(receiver.membership.total.value).toBeCloseTo(2374.28615, 6);
    expect(billed(receiver)).toBeCloseTo(1.27, 4);
    // A real load in the adjusted option.
    const real = runPage(loadedPage(ADJUSTED), ADJUSTED, stateLoadFor(MILTON, ADJUSTED, data, new Set()));
    expect(count(receiver)).toBe(count(real));
    expect(billed(receiver)).toBe(billed(real));
    expect(receiver.state?.computed).toEqual(real.state?.computed);
  });

  it("the switch keeps the sharer's typed number (econ 700) and counts it as edited", () => {
    const page = { ...loadedPage(PLAIN), econ: '700' };
    const query = shareQuery(page, stateLoadFor(MILTON, PLAIN, data, new Set()), PLAIN);
    const opened = openLink(query, PLAIN);
    expect(opened.open?.typed).toEqual(new Set(['econ']));
    const switched = switchToAdjusted(opened);
    expect(switched.page.econ).toBe('700');
    expect(switched.page['econ-prior']).toBe('548.25');
    const receiver = runPage(switched.page, ADJUSTED, switched.stateLoad);
    expect(receiver.state?.edited).toEqual(new Set(['econ']));
    expect(receiver.state?.computed).toEqual(new Set(['poverty', 'english']));
  });

  it('all five parts the page’s (k5-1 600, econ 700, el 50, density 40): no State line on the page, no source line on the report', () => {
    const page = { ...loadedPage(PLAIN), 'k5-1': '600', econ: '700', el: '50', density: '40' };
    const stateLoad = stateLoadFor(MILTON, PLAIN, data, new Set());
    const sharer = runPage(page, PLAIN, stateLoad);
    expect(sharer.state?.computed.size).toBe(5);
    expect(someStatePart(sharer.state)).toBe(false);
    expect(stateFiguresLine(sharer.state, false)).toBeNull();
    const query = shareQuery(page, stateLoad, PLAIN);
    const report = rebuild(query);
    expect(billed(report.computed)).toBe(billed(sharer));
    expect(reportOf(query, report).lines.some((l) => l.item === SOURCE_ITEM)).toBe(false);
    // Four of five: both still say it (the report as the page's sentence, plus the one part that is AOE's).
    const four = { ...loadedPage(PLAIN), 'k5-1': '600', econ: '700', el: '50' };
    const fourQuery = shareQuery(four, stateLoad, PLAIN);
    const fourLine = stateFiguresLine(runPage(four, PLAIN, stateLoad).state, false);
    expect(fourLine).not.toBeNull();
    const fourReport = reportOf(fourQuery, rebuild(fourQuery));
    expect(fourReport.lines.find((l) => l.item === MIXED_ITEM)?.note).toBe(fourLine);
    expect(fourReport.lines.find((l) => l.item === PARTS_ITEM)?.note).toBe('AOE FY2026 weighting file, for the extra for small schools');
    expect(fourReport.lines.some((l) => l.item === SOURCE_ITEM)).toBe(false);
    for (const item of [MIXED_ITEM, PARTS_ITEM]) expect(reportOf(query, report).lines.some((l) => l.item === item), item).toBe(false);
  });

  // Final review I1: the report says which parts are the reader's, in the page's own sentence.
  describe('the report’s lines about the count', () => {
    const linesFor = (over: Scenario, mode: Mode = PLAIN) => {
      const page = { ...loadedPage(mode), ...over };
      const stateLoad = stateLoadFor(MILTON, mode, data, new Set());
      const sharer = runPage(page, mode, stateLoad);
      const query = shareQuery(page, stateLoad, mode);
      const rebuilt = rebuild(query);
      expect(count(rebuilt.computed)).toBe(count(sharer));
      const lines = reportOf(query, rebuilt).lines.filter((l) => [SOURCE_ITEM, MIXED_ITEM, PARTS_ITEM].includes(l.item));
      return { sharer, lines: lines.map((l) => [l.section, l.item, l.note]) };
    };

    it('all the State’s: today’s one line', () => {
      expect(linesFor({}).lines).toEqual([['source', SOURCE_ITEM, 'AOE FY2026 weighting file']]);
    });

    it('Milton with poverty 700 (one part): 2,497.49, the page’s sentence, and the source for the other four parts', () => {
      const { sharer, lines } = linesFor({ econ: '700' });
      expect(sharer.membership.total.value).toBeCloseTo(2497.49, 6);
      expect(lines).toEqual([
        ['source', MIXED_ITEM, 'This uses the State’s own figures, except for the extra for low-income homes. That part now uses your numbers.'],
        ['source', PARTS_ITEM, 'AOE FY2026 weighting file, for the student counts, the extra for English learners, the extra for sparse areas and the extra for small schools'],
      ]);
      expect(lines[0]?.[2]).toBe(stateFiguresLine(sharer.state, false));
    });

    it('two parts (poverty 700, English learners 50): the sentence names both', () => {
      const { sharer, lines } = linesFor({ econ: '700', el: '50' });
      expect(lines).toEqual([
        ['source', MIXED_ITEM, 'This uses the State’s own figures, except for the extra for low-income homes and the extra for English learners. Those parts now use your numbers.'],
        ['source', PARTS_ITEM, 'AOE FY2026 weighting file, for the student counts, the extra for sparse areas and the extra for small schools'],
      ]);
      expect(lines[0]?.[2]).toBe(stateFiguresLine(sharer.state, false));
    });

    it('the adjusted option: its own sentence, and the parts that stay AOE’s', () => {
      const { sharer, lines } = linesFor({}, ADJUSTED);
      expect(lines).toEqual([
        ['source', MIXED_ITEM, stateFiguresLine(sharer.state, true)],
        ['source', PARTS_ITEM, 'AOE FY2026 weighting file, for the student counts, the extra for sparse areas and the extra for small schools'],
      ]);
      expect(lines[0]?.[2]).toMatch(/^This uses the State’s own figures, except the counts of students in low-income homes and English learners\./);
    });

    it('all five the reader’s: none of the three lines', () => {
      expect(linesFor({ 'k5-1': '600', econ: '700', el: '50', density: '40' }).lines).toEqual([]);
    });
  });
});
