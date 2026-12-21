/**
 * The town lines on the printable report (/model/foundation/report/): /model/ says, beside the billed
 * rate, either the Tax Department's published rate (a town the State bills through the loaded
 * district alone: `stateRateLine`) or that other districts also bill the town (`sharedTownNote`).
 * The report rebuilds the page from its link, so it must give each line for exactly the district and
 * town the page opened on that link would show it for. The link carries the district (only while the
 * State load is in effect: `linkScenario`) and the CLA box, not the town picker: `rebuiltTownNote`
 * and `rebuiltStateRateLine` read the town from the box (`linkTownPick`). The sharer's page is
 * emulated with the island's own pure functions, as in shared-district-flows.test.ts.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import type { Mode } from '../adjusted-mode.ts';
import { planAdmPrefill } from '../adm-prefill.ts';
import type { AoeCountsData } from '../aoe-count-plans.ts';
import { nameOf, type CombinerData } from '../combiner-view.ts';
import { claSelectOptions, planDistrictInputs } from '../district-inputs.ts';
import { foundationSetOf, liveSets, publishedStatewideAverage, type RawParameterSet, type ResolvedAdmData } from '../model-tool.ts';
import { SHARE_FIELDS, decodeScenario, type Scenario } from '../share-link.ts';
import {
  LOAD_TYPED_BOXES,
  districtLoadValues,
  linkScenario,
  sharedDistrictOpen,
  sharedTownNote,
  stateDistrictTable,
  stateLoadAfterModeSwitch,
  stateLoadFor,
  stateRateLine,
  townNoteData,
  type DistrictLoadData,
  type SharedTownNote,
  type StateDistrictTable,
  type StateLoad,
} from '../state-parts.ts';
import { esc } from '../wizard/math-view.ts';
import { rebuildFoundation, rebuiltStateRateLine, rebuiltTownNote, type FoundationRebuild } from './foundation-rebuild.ts';
import { STATE_RATE_ITEM, TOWN_NOTE_ITEM, foundationReport, townNoteWords } from './foundation-report.ts';
import { foundationReportUrl } from './report-links.ts';
import { reportMarkup } from './report-markup.ts';
import { reportCsv } from './report-model.ts';

const NOTE: SharedTownNote = {
  text: 'Pair also pays school tax to another school district. The rate shown here is for this district alone. The rate Pair pays mixes in the other district too.',
  lead: 'To work with more than one district at a time, use',
  link: 'Combine districts',
  path: '/combiner/?y=2026&d=town%2Fpair',
};

describe('townNoteWords: the note as printed text', () => {
  it('is the note’s words, then the link’s words with its address in brackets', () => {
    expect(townNoteWords(NOTE, 'https://example.org/base')).toBe(
      'Pair also pays school tax to another school district. The rate shown here is for this district alone. ' +
        'The rate Pair pays mixes in the other district too. To work with more than one district at a time, use ' +
        'Combine districts (https://example.org/base/combiner/?y=2026&d=town%2Fpair).',
    );
  });
});

const at = (name: string): string => fileURLToPath(new URL(`../../generated/${name}`, import.meta.url));
const NAMES = ['parameters.json', 'resolved-adm.json', 'combiner.json', 'aoe-counts.json'];
const HAVE_DATA = NAMES.every((n) => existsSync(at(n)));

const PLAIN: Mode = { kind: 'live', year: 2026, adjusted: false };
const ADJUSTED: Mode = { kind: 'live', year: 2026, adjusted: true };
const FY2027: Mode = { kind: 'live', year: 2027, adjusted: false };
const NORWICH = 'town/norwich';
const MILTON = 'town/milton';
const HARTFORD = 'town/hartford';
/** A town the State bills through two districts: its own and the Bellows Falls union high school. */
const ROCKINGHAM = 'town/rockingham';
const MAPLE_RUN = 'ud/maple-run-57';
/** A union with a town picker whose towns the State also bills through the Bellows Falls union. */
const ATHENS_GRAFTON = 'ud/athens-grafton';
const ROOT = 'https://vt.example';

const modeValue = (mode: Mode): string => (mode.kind === 'live' ? `${mode.year}${mode.adjusted ? '-adjusted' : ''}` : 'example');

type Ran = Extract<FoundationRebuild, { kind: 'ran' }>;

describe.skipIf(!HAVE_DATA)('the report’s town lines, from the page’s link (real data)', () => {
  let data: DistrictLoadData;
  let sets: RawParameterSet[];
  let table: StateDistrictTable;
  let part: CombinerData;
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
    part = townNoteData(data.combiner);
    foundation = { set: foundationSetOf(sets), series: null };
  });

  /** The page's boxes after loading `entity` in `mode` (and picking the town whose CLA is `cla`, if given). */
  const loadedPage = (entity: string, mode: Mode, cla?: string): Scenario => {
    const average = publishedStatewideAverage(data.sets.find((s) => s.fiscal_year === 2026));
    const page: Scenario = { 'parameter-mode': modeValue(mode), 'load-entity': entity, 'state-placed': '0', 'statewide-avg': String(average) };
    for (const [id, value] of Object.entries(districtLoadValues(entity, mode, data) ?? {})) if (value !== '') page[id] = value;
    if (cla !== undefined) page['cla'] = cla;
    return page;
  };
  /** The report link the page's button makes: the share query (linkScenario), the status token. */
  const reportQuery = (page: Scenario, stateLoad: StateLoad | null, mode: Mode): string => {
    const shared = Object.fromEntries(SHARE_FIELDS.filter((f) => (page[f.id] ?? '') !== '').map((f) => [f.id, page[f.id] as string]));
    const url = foundationReportUrl('https://vt.example/model/foundation/report/', linkScenario(shared, stateLoad, mode), new Set(), new Set(), { token: 'v', filled: new Set() });
    return url.slice(url.indexOf('?'));
  };
  const rebuild = (query: string): Ran => {
    const rebuilt = rebuildFoundation(query, { sets, foundation, stateDistricts: table });
    if (rebuilt.kind !== 'ran') throw new Error('report did not run');
    return rebuilt;
  };
  /** The report page: the rebuild, the two lines (on the shipped part of combiner.json), the model and its markup. */
  const report = (query: string) => {
    const rebuilt = rebuild(query);
    const note = rebuiltTownNote(rebuilt, part);
    const rate = rebuiltStateRateLine(rebuilt, part);
    const mode = rebuilt.mode;
    const model = foundationReport({
      computed: rebuilt.computed,
      mode,
      set: mode.kind === 'example' ? null : (liveSets(sets).find((s) => s.fiscal_year === mode.year) ?? null),
      foundationSet: foundation.set,
      scenario: rebuilt.scenario,
      estimates: rebuilt.estimates,
      filled: new Set([...rebuilt.extras.filled, ...rebuilt.filled]),
      district: rebuilt.extras.district,
      districtName: null,
      link: `${ROOT}/model/foundation/report/${query}`,
      dataBuilt: '2026-12-20',
      linkToken: rebuilt.extras.token,
      now: new Date('2026-12-20T12:00:00Z'),
      townNote: note === null ? null : { note, siteRoot: ROOT },
      stateRate: rate,
    });
    const line = model.lines.find((l) => l.item === TOWN_NOTE_ITEM);
    const rateItem = model.lines.find((l) => l.item === STATE_RATE_ITEM);
    return { rebuilt, note, rate, model, line, rateItem, markup: reportMarkup(model) };
  };
  /** The link of a page that loaded `entity` in `mode` (State load in effect), optionally after picking a town. */
  const freshLink = (entity: string, mode: Mode = PLAIN, cla?: string, over: Scenario = {}): string =>
    reportQuery({ ...loadedPage(entity, mode, cla), ...over }, stateLoadFor(entity, mode, data, new Set()), mode);
  const claOf = (entity: string, town: string): string => {
    const options = claSelectOptions(planDistrictInputs(entity, data.combiner).cla);
    const option = options.find((o) => o.text.startsWith(`${nameOf(town, data.combiner)} (`));
    if (option === undefined) throw new Error(`${entity}: no option for ${town}`);
    return option.value;
  };
  /** The section the year-by-year table and the town lines print in. */
  const yearSection = (markup: string): string => /<h2>The new formula, year by year<\/h2>(.*?)<\/section>/.exec(markup)?.[1] ?? '';

  it('a Rockingham link (one town, also billed by the Bellows Falls union) prints the note after the billed-rate lines', () => {
    const { rebuilt, note, rate, line, markup, model } = report(freshLink(ROCKINGHAM));
    expect(rebuilt.loaded).toBe(ROCKINGHAM);
    expect(rate).toBeNull();
    expect(note).toEqual(sharedTownNote({ mode: PLAIN, loaded: { entity: ROCKINGHAM, year: 2026 }, townPick: -1 }, data.combiner));
    const words =
      'Rockingham also pays school tax to another school district. The rate shown here is for this district alone. ' +
      'The rate Rockingham pays mixes in the other district too. To work with more than one district at a time, use ' +
      'Combine districts (https://vt.example/combiner/?y=2026&d=town%2Frockingham).';
    expect(line).toMatchObject({ section: 'town', year: null, note: words, ticked: true });
    // Right after the last year's billed-rate lines, and once.
    const i = model.lines.indexOf(line!);
    expect(model.lines[i - 1]?.item).toBe('Your rate under the new formula, an assumption');
    expect(model.lines[i - 2]?.item).toBe('Your rate as billed today');
    expect(model.lines.filter((l) => l.item === TOWN_NOTE_ITEM)).toHaveLength(1);
    expect(model.lines.filter((l) => l.item === STATE_RATE_ITEM)).toHaveLength(0);
    // Printed as a sentence under the year-by-year table, in that section; never a table row; in the CSV once.
    const section = yearSection(markup);
    expect(section).toContain(`</table>`);
    expect(section.endsWith(`<p>${esc(words)}</p>`)).toBe(true);
    expect(markup.split('Rockingham also pays school tax').length - 1).toBe(1);
    expect(reportCsv(model).split('Rockingham also pays school tax').length - 1).toBe(1);
  });

  it('a Norwich link prints the Tax Department’s rate after the billed-rate lines, and no shared-town note', () => {
    const { rebuilt, note, rate, line, rateItem, markup, model } = report(freshLink(NORWICH));
    expect(rebuilt.loaded).toBe(NORWICH);
    expect(note).toBeNull();
    expect(line).toBeUndefined();
    expect(markup).not.toContain('also pays school tax');
    expect(markup).not.toContain('another school district');
    const words = 'The Tax Department’s published rate for Norwich is $1.4095.';
    expect(rate).toEqual({ text: words, published: 1.4095, matches: false });
    expect(rateItem).toMatchObject({ section: 'town', year: null, note: words, ticked: true });
    const i = model.lines.indexOf(rateItem!);
    expect(model.lines[i - 1]?.item).toBe('Your rate under the new formula, an assumption');
    expect(model.lines[i - 2]?.item).toBe('Your rate as billed today');
    // The page's own billed rate, which the report works out from the link.
    expect(rebuilt.computed.rate.billedRate.value).toBeCloseTo(1.612, 4);
    expect(yearSection(markup).endsWith(`<p>${esc(words)}</p>`)).toBe(true);
    expect(markup.split('published rate for Norwich').length - 1).toBe(1);
    expect(reportCsv(model).split('published rate for Norwich').length - 1).toBe(1);
  });

  it('a Milton link prints the Tax Department’s rate and that the page’s rate matches it; no note', () => {
    const { rebuilt, note, rate, markup } = report(freshLink(MILTON));
    expect(rebuilt.loaded).toBe(MILTON);
    expect(note).toBeNull();
    expect(markup).not.toContain('also pays school tax');
    expect(rate?.text).toBe('The Tax Department’s published rate for Milton is $1.2462. This page’s rate matches it.');
    expect(markup).toContain(`<p>${esc(rate!.text)}</p>`);
  });

  it('a Hartford link: the Tax Department’s 1.2590 beside the page’s 1.2680, with no cause given', () => {
    const { rebuilt, rate } = report(freshLink(HARTFORD));
    expect(rate?.text).toBe('The Tax Department’s published rate for Hartford is $1.2590.');
    expect(rebuilt.computed.rate.billedRate.value).toBeCloseTo(1.268, 4);
  });

  it('Maple Run (a town picker): the Tax Department’s rate for a picked Fairfield or St. Albans City; nothing with no town picked', () => {
    const fairfield = report(freshLink(MAPLE_RUN, PLAIN, claOf(MAPLE_RUN, 'town/fairfield')));
    expect(fairfield.rebuilt.loaded).toBe(MAPLE_RUN);
    expect(fairfield.note).toBeNull();
    expect(fairfield.rate?.text.startsWith(`The Tax Department’s published rate for Fairfield is $${data.combiner.towns['town/fairfield']!.published_homestead_rate!.toFixed(4)}.`)).toBe(true);
    expect(report(freshLink(MAPLE_RUN, PLAIN, claOf(MAPLE_RUN, 'town/st-albans-city'))).rate?.text).toMatch(/^The Tax Department’s published rate for St\. Albans City is /);
    const none = report(freshLink(MAPLE_RUN));
    expect(new URLSearchParams(freshLink(MAPLE_RUN)).has('cla')).toBe(false);
    expect(none.rebuilt.loaded).toBe(MAPLE_RUN);
    expect(none.note).toBeNull();
    expect(none.rate).toBeNull();
    // A typed CLA no town has picks no town.
    expect(report(freshLink(MAPLE_RUN, PLAIN, '0.81')).rate).toBeNull();
  });

  it('Athens-Grafton (a town picker): the note for a picked Athens, nothing with no town picked', () => {
    const athens = report(freshLink(ATHENS_GRAFTON, PLAIN, claOf(ATHENS_GRAFTON, 'town/athens')));
    expect(athens.rebuilt.loaded).toBe(ATHENS_GRAFTON);
    expect(athens.rate).toBeNull();
    expect(athens.note?.text.startsWith('Athens also pays school tax to another school district.')).toBe(true);
    expect(athens.note?.path).toBe('/combiner/?y=2026&d=ud%2Fathens-grafton');
    expect(report(freshLink(ATHENS_GRAFTON)).note).toBeNull();
  });

  it('the picker the island opens the link on is the town the report reads (sharedDistrictOpen)', () => {
    const query = freshLink(ATHENS_GRAFTON, PLAIN, claOf(ATHENS_GRAFTON, 'town/athens'));
    const linked = decodeScenario(query);
    const open = sharedDistrictOpen(linked, new Set(Object.keys(data.combiner.districts)), PLAIN, data);
    const index = open?.claTown?.options.findIndex((o) => o.value === open.claTown?.value) ?? -1;
    expect(open?.claTown?.options[index]?.text.startsWith('Athens (')).toBe(true);
    const pick = { mode: PLAIN, loaded: { entity: ATHENS_GRAFTON, year: 2026 }, townPick: index };
    expect(rebuiltTownNote(report(query).rebuilt, part)).toEqual(sharedTownNote(pick, data.combiner));
    expect(rebuiltTownNote(report(query).rebuilt, part)).not.toBeNull();
  });

  it('FY2026 adjusted shows the lines as FY2026 does; an FY2027 link has no district and no line', () => {
    expect(report(freshLink(ROCKINGHAM, ADJUSTED)).note).toEqual(report(freshLink(ROCKINGHAM)).note);
    expect(report(freshLink(NORWICH, ADJUSTED)).rate?.text).toBe(report(freshLink(NORWICH)).rate?.text);
    for (const entity of [NORWICH, ROCKINGHAM]) {
      const fy2027 = reportQuery(loadedPage(entity, FY2027), stateLoadFor(entity, FY2027, data, new Set()), FY2027);
      expect(new URLSearchParams(fy2027).has('district')).toBe(false);
      const got = report(fy2027);
      expect(got.note).toBeNull();
      expect(got.rate).toBeNull();
      expect(got.markup).not.toContain('Tax Department’s published rate');
    }
    // A hand-made FY2027 link that keeps the district: still no line.
    const kept = report(`?mode=2027&district=${encodeURIComponent(NORWICH)}&k5_1=100`);
    expect(kept.rebuilt.loaded).toBeNull();
    expect(kept.note).toBeNull();
    expect(kept.rate).toBeNull();
  });

  it('a hand-made FY2026 link whose district the page drops (no State parts: the Dresden union, which the registry lists for Norwich) has no line', () => {
    const dresden = 'ud/dresden-interstate-union-school';
    const open = sharedDistrictOpen(decodeScenario(`?mode=2026&district=${encodeURIComponent(dresden)}`), new Set(Object.keys(data.combiner.districts)), PLAIN, data);
    expect(open).toBeNull();
    const { rebuilt, note, rate } = report(`?mode=2026&district=${encodeURIComponent(dresden)}&k5_1=100&cla=1`);
    expect(rebuilt.loaded).toBeNull();
    expect(note).toBeNull();
    expect(rate).toBeNull();
  });

  it('a link with no district has no line', () => {
    for (const entity of [ROCKINGHAM, NORWICH]) {
      const { 'load-entity': _gone, ...page } = loadedPage(entity, PLAIN);
      const query = reportQuery(page, null, PLAIN);
      expect(new URLSearchParams(query).has('district')).toBe(false);
      const { rebuilt, note, rate, line, rateItem } = report(query);
      expect(rebuilt.loaded).toBeNull();
      expect(note).toBeNull();
      expect(rate).toBeNull();
      expect(line).toBeUndefined();
      expect(rateItem).toBeUndefined();
    }
  });

  it('after a year trip (FY2026 → FY2027 → FY2026) the link carries no district, so no line', () => {
    for (const entity of [ROCKINGHAM, NORWICH]) {
      const first = stateLoadFor(entity, PLAIN, data, new Set());
      const back = stateLoadAfterModeSwitch(stateLoadAfterModeSwitch(first, entity, FY2027, data, new Set()), entity, PLAIN, data, new Set());
      expect(back).toBeNull();
      const query = reportQuery(loadedPage(entity, PLAIN), back, PLAIN);
      expect(new URLSearchParams(query).has('district')).toBe(false);
      expect(report(query).note).toBeNull();
      expect(report(query).rate).toBeNull();
    }
  });

  it('a link with every box the load fills edited still carries the district, so the line stays; the rate no longer matches', () => {
    const edited = Object.fromEntries(LOAD_TYPED_BOXES.map((id) => [id, id === 'cla' ? '0.95' : '7']));
    const shared = report(freshLink(ROCKINGHAM, PLAIN, undefined, edited));
    expect(new URLSearchParams(freshLink(ROCKINGHAM, PLAIN, undefined, edited)).get('district')).toBe(ROCKINGHAM);
    expect(shared.rebuilt.computed.state?.edited.size).toBeGreaterThan(0);
    expect(shared.note?.text.startsWith('Rockingham also pays school tax')).toBe(true);
    expect(shared.line).toBeDefined();
    const milton = report(freshLink(MILTON, PLAIN, undefined, edited));
    expect(milton.rate?.text).toBe('The Tax Department’s published rate for Milton is $1.2462.');
    expect(milton.rate?.matches).toBe(false);
  });

  it('over every FY2026 district and town: the report’s lines are /model/’s, for exactly the same picks', () => {
    expect(data.combiner.fiscal_year).toBe(2026);
    let picks = 0;
    let noted = 0;
    let rated = 0;
    const towns = new Set<string>();
    for (const [entity, d] of Object.entries(data.combiner.districts)) {
      // /model/ loads a district for FY2026 only on a fill plan (admPlan.kind === 'fill').
      const plan = planAdmPrefill(entity, '2026', data.resolved.entities?.[entity], data.sets.map((s) => s.fiscal_year), data.resolved.spending?.[entity]);
      const loaded = plan.kind === 'fill' ? { entity, year: 2026 } : null;
      // The island adopts a link's district only where a load fills it; the report's table has no other.
      if (entity in table) expect(plan.kind, entity).toBe('fill');
      const options = claSelectOptions(planDistrictInputs(entity, data.combiner).cla);
      const choices: Array<{ townPick: number; cla?: string | undefined }> = d.towns.length === 1 || options.length === 0 ? [{ townPick: -1 }] : options.map((o, i) => ({ townPick: i, cla: i === 0 ? undefined : o.value }));
      for (const c of choices) {
        picks += 1;
        const got = report(freshLink(entity, PLAIN, c.cla));
        const pagePick = { mode: PLAIN, loaded, townPick: c.townPick };
        const page = sharedTownNote(pagePick, data.combiner);
        const pageRate = stateRateLine(pagePick, got.rebuilt.computed.rate.billedRate.value, data.combiner);
        expect(got.note, `${entity} pick ${c.townPick}`).toEqual(page);
        expect(got.rate, `${entity} pick ${c.townPick}`).toEqual(pageRate);
        expect(got.line !== undefined, `${entity} pick ${c.townPick}`).toBe(page !== null);
        expect(got.rateItem !== undefined, `${entity} pick ${c.townPick}`).toBe(pageRate !== null);
        expect(page !== null && pageRate !== null, `${entity} pick ${c.townPick}: never both`).toBe(false);
        if (pageRate !== null) {
          rated += 1;
          expect(got.markup).toContain(`<p>${esc(pageRate.text)}</p>`);
        }
        if (page === null) continue;
        noted += 1;
        towns.add(d.towns.length === 1 ? (d.towns[0] as string) : (planDistrictInputs(entity, data.combiner).cla as { choices: { town: string }[] }).choices[c.townPick - 1]!.town);
        expect(got.markup).toContain(`<p>${esc(townNoteWords(page, ROOT))}</p>`);
      }
    }
    // The 90 district-town picks with a note on /model/ (state-parts.shared-town.test.ts) can all be loaded.
    expect(noted).toBe(90);
    expect(towns.size).toBe(42);
    // The 210 picks with the Tax Department's rate (state-parts.real.test.ts: 45 one-town districts,
    // 165 picked towns) can all be loaded too.
    expect(rated).toBe(210);
    expect(picks).toBeGreaterThan(131);
  });
});
