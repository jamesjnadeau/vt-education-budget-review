/**
 * The foundation page's report model.
 *
 * Step 1 of the plan's Task 10: the source texts the district load writes on
 * /model/foundation/ (model-tool.ts, `fillBandRow`, `fillSpending`,
 * `fillFy2025Spending`, `fillAct84`, `applyDistrictInputs`):
 *   - grade counts: "from the state AOE count" / "from the state AOE count
 *     (preliminary)" / "from the district’s budget" (adm-prefill.ts SOURCE_NOTE)
 *   - education spending: "from the state AOE figure (N long-term weighted pupils)"
 *   - FY2025 spending: "from the AOE figure for FY2025"
 *   - Act 84 decrease: "from the state AOE worksheet (listed as …)"
 *   - common level of appraisal: "Vermont Department of Taxes, August 18, 2025"
 *   - lower-income and English learner counts: the State's own counts (aoe-count-plans.ts)
 *     or the AOE town counts estimate (combiner-view.ts subgroupEstimateText)
 *   - density: the Census 2020 count over land area (combinedDensityText)
 * The report's `source` lines say those sources in the same words.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { FOUNDATION_YEARS, exampleFoundationParameters, formatValue, type InputEstimate } from '@vt-budget/model';

import type { AirCardModel } from '../air-card.ts';
import type { Mode } from '../adjusted-mode.ts';
import { cardModel, type CardLine } from '../foundation-card.ts';
import { computeModel, type ModelComputed } from '../model-compute.ts';
import { FOUNDATION_FILE, foundationSetOf, liveSets, type RawParameterSet } from '../model-tool.ts';
import { readerFor } from '../wizard/matrix-reader.ts';
import { treeMatrix, type MatrixScenario } from '../wizard/tree-matrix.ts';
import { AIR_ITEM, cardNumbers, foundationReport, type FoundationReportInput } from './foundation-report.ts';
import { rebuildFoundation } from './foundation-rebuild.ts';
import { showsNumber, type ReportModel } from './report-model.ts';

const SETS = JSON.parse(readFileSync(fileURLToPath(new URL('../../generated/parameters.json', import.meta.url)), 'utf8')) as RawParameterSet[];
const NOW = new Date(2026, 11, 19, 10, 0);
const SLUG = /(?<![\w-])(town|ud|su)\/[a-z0-9-]+/;
const UNIT: Record<CardLine['id'], 'usd' | 'rate_per_100'> = {
  payment: 'usd',
  extra_spending: 'usd',
  limit: 'usd',
  statewide_part: 'rate_per_100',
  extra_part: 'rate_per_100',
  compare: 'rate_per_100',
};
const CARD_SCENARIOS = (): MatrixScenario[] => treeMatrix().filter((s) => s.compare !== null);

function input(over: Partial<FoundationReportInput> & { computed: ModelComputed; mode: Mode }): FoundationReportInput {
  return {
    set: null,
    foundationSet: null,
    scenario: {},
    estimates: new Map(),
    filled: new Set(),
    district: null,
    districtName: null,
    link: 'https://example.org/model/foundation/?mode=example',
    dataBuilt: '2026-12-18',
    linkToken: null,
    now: NOW,
    ...over,
  };
}

/** A matrix card scenario through computeModel, as the page runs it (live mode, the scenario's price series). */
function scenarioRun(s: MatrixScenario, change: (raw: RawParameterSet) => RawParameterSet = (r) => r, series = s.foundation?.series ?? null): ModelComputed {
  const f = exampleFoundationParameters();
  const keys = new Set(f.parameters.keys());
  const base = { ...s.parameters, parameters: new Map([...s.parameters.parameters].filter(([k]) => !keys.has(k))) };
  const raw = change({ fiscal_year: f.fiscal_year, status: f.status, note: f.note, parameters: [...f.parameters.values()], inputs: [...f.inputs.values()] });
  const computed = computeModel(readerFor(s.boxes, s.foundation), {
    mode: { kind: 'live', year: s.parameters.fiscal_year, adjusted: false },
    parameters: base,
    foundation: { set: raw, series },
    estimates: s.boxes.estimates ?? new Map(),
  });
  if (computed === null || computed.result.compare === null) throw new Error(`${s.name}: no card`);
  return computed;
}

const unverify = (raw: RawParameterSet): RawParameterSet => ({
  ...raw,
  parameters: raw.parameters.map((p, i) => (i === 0 ? { ...p, citation: { ...p.citation, verified: false } } : p)),
});

const of = (model: ReportModel, section: string): ReportModel['lines'] => model.lines.filter((l) => l.section === section);

describe('cardNumbers', () => {
  it('cardNumbers pairs each card line with the node it prints', () => {
    for (const s of CARD_SCENARIOS()) {
      const compare = s.compare;
      if (compare === null) continue;
      for (const year of FOUNDATION_YEARS) {
        const card = cardModel(compare, year, new Set(), { example: true });
        if (card.blocked !== 'none') continue;
        const nodes = cardNumbers(compare, year);
        for (const line of card.lines) {
          if (line.id === 'compare' || line.text === '—') continue;
          expect(line.text.startsWith(formatValue(nodes[line.id].value, UNIT[line.id])), `${s.name} ${year} ${line.id}`).toBe(true);
        }
      }
    }
  });
});

describe('foundationReport', () => {
  it('every value has a number beside it on the page', () => {
    for (const s of CARD_SCENARIOS()) {
      for (const computed of [scenarioRun(s), scenarioRun(s, unverify), scenarioRun(s, undefined, null)]) {
        const model = foundationReport(input({ computed, mode: { kind: 'example' }, scenario: { 'parameter-mode': 'example' } }));
        for (const l of model.lines) expect(l.value === '' || showsNumber(l.shown), `${s.name} ${l.section} ${l.item} ${l.shown}`).toBe(true);
      }
    }
  });

  it('exports no digit from a blocked card', () => {
    const s = CARD_SCENARIOS().find((x) => x.name === 'foundation card, filled') as MatrixScenario;
    for (const [computed, word] of [
      [scenarioRun(s, unverify), 'blocked: not checked yet'],
      [scenarioRun(s, undefined, null), 'blocked: price data missing'],
    ] as const) {
      const model = foundationReport(input({ computed, mode: { kind: 'example' } }));
      const lines = [...of(model, 'town'), ...of(model, 'headline')];
      expect(lines).toHaveLength(50);
      const card = cardModel(computed.result.compare!, 2030, new Set());
      for (const l of lines) {
        expect(l.value, l.item).toBe('');
        expect(l.status, l.item).toBe(word);
        expect(l.whyBlank, l.item).toBe(card.topLine);
      }
    }
  });

  it('eight lines per year in the town section', () => {
    const s = CARD_SCENARIOS().find((x) => x.name === 'foundation card, filled') as MatrixScenario;
    const model = foundationReport(input({ computed: scenarioRun(s), mode: { kind: 'example' } }));
    expect(of(model, 'town')).toHaveLength(40);
    for (const y of FOUNDATION_YEARS) expect(of(model, 'town').filter((l) => l.year === y)).toHaveLength(8);
    expect(of(model, 'headline')).toHaveLength(10);
    expect(of(model, 'town').some((l) => l.value !== '')).toBe(true);
    expect(of(model, 'town').every((l) => l.ticked)).toBe(true);
  });

  it('boxes split by where they came from', () => {
    const s = CARD_SCENARIOS().find((x) => x.name === 'foundation card, filled') as MatrixScenario;
    const estimates = new Map<string, InputEstimate>([
      ['econ', { how: 'x' }],
      ['el', { how: 'y', lowerLimit: true }],
    ]);
    const model = foundationReport(
      input({
        computed: scenarioRun(s),
        mode: { kind: 'example' },
        scenario: { 'statewide-avg': '15000', econ: '30', el: '5', spending: '4000000' },
        estimates,
        filled: new Set(['statewide-avg']),
      }),
    );
    const line = (item: string) => model.lines.find((l) => l.item === item);
    expect(line('Statewide average spending per student')).toMatchObject({ section: 'state', from: 'State figure', value: '15000' });
    expect(line('Students in low-income homes')).toMatchObject({ section: 'state', from: "estimate from the State's counts" });
    expect(line('Students learning English')).toMatchObject({ section: 'state', from: "lower limit estimate from the State's counts" });
    expect(line('Education spending')).toMatchObject({ section: 'typed', from: 'typed in (by you, or in the link)' });
    expect(line('Common level of appraisal')).toMatchObject({ section: 'typed', value: '', whyBlank: 'left blank' });
  });

  it('the tax year says its status', () => {
    const live = liveSets(SETS);
    for (const [year, words] of [
      [2028, 'estimates, not law yet'],
      [2027, 'checked against the law by a person'],
    ] as const) {
      const set = live.find((x) => x.fiscal_year === year) as RawParameterSet;
      const rebuilt = rebuildFoundation(`?mode=${year}&econ=3`, { sets: SETS, foundation: { set: foundationSetOf(SETS), series: null } });
      if (rebuilt.kind !== 'ran') throw new Error('did not run');
      const model = foundationReport(input({ computed: rebuilt.computed, mode: rebuilt.mode, set, foundationSet: foundationSetOf(SETS) }));
      expect(model.yearStatus).toBe(words);
      expect(model.lines.find((l) => l.item === 'Tax year')?.note).toBe(`FY${year}: ${words}`);
    }
    const example = foundationReport(input({ computed: scenarioRun(CARD_SCENARIOS()[0] as MatrixScenario), mode: { kind: 'example' } }));
    expect(example.fiscalYear).toBeNull();
    expect(example.lines.find((l) => l.item === 'Tax year')?.note).toBe('Example numbers, not real Vermont law');
  });

  it('the link opens the page, not the report', () => {
    const s = CARD_SCENARIOS()[0] as MatrixScenario;
    const model = foundationReport(
      input({ computed: scenarioRun(s), mode: { kind: 'example' }, link: 'https://x.org/model/foundation/report/?mode=example&ps=d&district=ud/a&filled=econ#step-2' }),
    );
    // Task 9: the district is a share field, so the page's link keeps it; ps and filled go.
    expect(model.link).toBe('https://x.org/model/foundation/?mode=example&district=ud/a');
    expect(model.link).not.toContain('#');
    expect(model.link).not.toContain('ps=');
    expect(model.link).not.toContain('filled=');
  });

  it('names the district loaded, and no slug anywhere', () => {
    const s = CARD_SCENARIOS()[0] as MatrixScenario;
    const loaded = foundationReport(input({ computed: scenarioRun(s), mode: { kind: 'example' }, district: 'ud/a', districtName: 'Alpha Unified' }));
    expect(loaded.lines.find((l) => l.item === 'District loaded')?.note).toBe('Alpha Unified');
    expect(loaded.picked).toEqual(['Alpha Unified']);
    const none = foundationReport(input({ computed: scenarioRun(s), mode: { kind: 'example' } }));
    expect(none.lines.find((l) => l.item === 'District loaded')?.note).toBe('No district loaded');
    for (const l of loaded.lines) {
      for (const field of [l.item, l.district, l.town, l.status, l.from, l.whyBlank, l.note, l.source, l.shown]) expect(field, l.item).not.toMatch(SLUG);
    }
  });

  it('uses the real foundation set when it is in the build', () => {
    expect(SETS.some((x) => x.file !== undefined && FOUNDATION_FILE.test(x.file))).toBe(true);
  });
});

describe('foundationReport: the AIR card (a report’s recommended formula, not law)', () => {
  const s = (): MatrixScenario => CARD_SCENARIOS().find((x) => x.name === 'foundation card, filled') as MatrixScenario;
  const base = () => input({ computed: scenarioRun(s()), mode: { kind: 'example' }, scenario: { 'parameter-mode': 'example' } });
  const airModel = (over: Partial<AirCardModel> = {}): AirCardModel => ({
    state: 'ready',
    heading: 'The formula a report recommends, not law',
    intro: '',
    districtLabel: 'ALBURGH',
    counts: [],
    paymentLine: 'At least $7,384,845 a year',
    payment: 7384845.4,
    missing: ['special education counts by cost tier', 'career and technical education counts'],
    why: null,
    departures: ['Prekindergarten uses the weight Act 73 sets.'],
    ...over,
  });

  it('adds nothing when there is no AIR model, or no district is loaded', () => {
    const none = foundationReport(base());
    const idle = foundationReport({ ...base(), air: airModel({ state: 'no_district', paymentLine: null, payment: null }) });
    expect(idle.lines).toEqual(none.lines);
  });

  it('prints the figure as an at-least sentence that says it is not law and what it leaves out, with the dollars in the CSV value', () => {
    const model = foundationReport({ ...base(), air: airModel() });
    const line = model.lines.find((l) => l.item === AIR_ITEM)!;
    expect(line.section).toBe('town');
    expect(line.year).toBeNull();
    expect(line.ticked).toBe(true);
    expect(line.value).toBe('7384845');
    expect(line.shown).toBe('At least $7,384,845 a year');
    expect(line.note).toMatch(/not law, and not a State figure/);
    expect(line.note).toMatch(/Left out because we do not have them: special education counts by cost tier; career and technical education counts\./);
    expect(model.lines.some((l) => l.section === 'leaves_out' && l.note === 'Prekindergarten uses the weight Act 73 sets.')).toBe(true);
  });

  it('prints no digit and says why when there is no figure', () => {
    const model = foundationReport({ ...base(), air: airModel({ state: 'unsigned', paymentLine: null, payment: null, why: 'Nobody has checked the numbers yet.' }) });
    const line = model.lines.find((l) => l.item === AIR_ITEM)!;
    expect(line.value).toBe('');
    expect(line.shown).toBe('');
    expect(line.whyBlank).toBe('Nobody has checked the numbers yet.');
    expect(line.note).toBe('Nobody has checked the numbers yet.');
  });

  it('lists a typed AIR count among the numbers you typed, and leaves a blank one out', () => {
    const scenario = { 'parameter-mode': 'example', 'air-sped-low': '12', 'air-cte-high': '' };
    const model = foundationReport({ ...base(), scenario, air: airModel() });
    const typed = of(model, 'typed').filter((l) => l.item.startsWith('Students with disabilities') || l.item.startsWith('Pupils in'));
    expect(typed.map((l) => [l.item, l.value])).toEqual([['Students with disabilities, low-cost tier', '12']]);
  });

  it('keeps every value beside a number on the page', () => {
    const model = foundationReport({ ...base(), air: airModel() });
    for (const l of model.lines) expect(l.value === '' || showsNumber(l.shown), `${l.section} ${l.item} ${l.shown}`).toBe(true);
  });
});
