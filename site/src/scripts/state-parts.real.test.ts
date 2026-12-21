/**
 * Real-data check (plan 2026-12-20-model-matches-state, Task 7): the 45 one-town FY2026 districts
 * whose town the State bills through that district alone (AOE's weighting file: `stateDistrictsOf`;
 * Norwich is one, though the registry also lists the Dresden interstate union). With AOE's parts
 * loaded and nothing edited, /model/'s weighted count is AOE's LTWADM, and its billed homestead
 * rate is the Tax Department's, to 4 places, except the districts on ALLOW, each with the reason it
 * differs. The list is exact both ways: a district on it that now matches fails, and so does one off
 * it that misses. Each gets the Tax Department's published rate beside the page's (`stateRateLine`).
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import { formatValue } from '@vt-budget/model';

import type { Mode } from './adjusted-mode.ts';
import type { AoeCountsData } from './aoe-count-plans.ts';
import { combinedDensity, type CombinerData } from './combiner-view.ts';
import { claSelectOptions, planDistrictInputs } from './district-inputs.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { computeModel, parametersFor } from './model-compute.ts';
import { liveSets, publishedStatewideAverage, type ResolvedAdmData } from './model-tool.ts';
import {
  billedByOneStateDistrict,
  districtLoadValues,
  sharedDistrictOpen,
  loadedTown,
  sharedTownNote,
  STATE_COUNT_LINE,
  stateDistrictsOf,
  stateFiguresLine,
  stateLoadFor,
  stateRateLine,
  type DistrictLoadData,
  type StateRateLine,
} from './state-parts.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const GENERATED = join(HERE, '..', 'generated');
const TAX_FILE = join(HERE, '..', '..', '..', 'warehouse', 'tax-rates', 'fy2026.yaml');
const FILES = ['combiner.json', 'resolved-adm.json', 'aoe-counts.json', 'parameters.json'].map((f) => join(GENERATED, f));
const HAVE_DATA = FILES.every((f) => existsSync(f)) && existsSync(TAX_FILE);

const PLAIN: Mode = { kind: 'live', year: 2026, adjusted: false };
const ADJUSTED: Mode = { kind: 'live', year: 2026, adjusted: true };

/** Districts whose billed rate is not the Tax table's, and why. */
const ALLOW: Readonly<Record<string, string>> = {
  'town/hartford': "TAX-3: a bond exclusion we can't see",
  'town/canaan': "TAX-3: a bond exclusion we can't see",
  'town/buels-gore': 'TAX-13: an unorganized gore whose rate is fixed at 1.00',
  'town/burlington': "TAX-7: the Tax table's district rate is 0.0001 off",
  'town/south-burlington': "TAX-7: the Tax table's district rate is 0.0001 off",
  'town/ferdinand': 'AOE lists $0 FY2026 spending, so the spending box is blank and no rate shows',
  'town/somerset': 'AOE lists $0 FY2026 spending, so the spending box is blank and no rate shows',
  // Owner's decision 2026-12-21: Norwich joins as a one-district town (AOE bills it through
  // town/norwich alone). The gap is the excess spending charge (+0.2025 billed); why the State's
  // rate has none is not known (docs/follow-ups.md, the questions to AOE and the Tax Department).
  'town/norwich':
    "the State's published rate carries no excess spending charge, although spending is $2,368.97 per pupil over the line; cause not established, open question to AOE",
};

const ROUNDING_SIX = ['town/georgia', 'town/halifax', 'town/south-hero', 'town/stowe', 'town/winhall', 'town/winooski'];

interface Row {
  entity: string;
  count: number | null;
  ltwadm: number;
  billed: number | null;
  published: number | null;
  /** The Result step's State's-figures line for this run. */
  line: string | null;
  /** The Tax Department's-rate line beside the billed rate for this run. */
  rateLine: StateRateLine | null;
}

describe.skipIf(!HAVE_DATA)('the 45 one-town districts the State bills alone (FY2026)', () => {
  let rows: Map<string, Row>;
  /** Milton loaded with nothing edited, then these boxes changed: the run's count, billed rate and line. */
  let miltonWith: (changes: Readonly<Record<string, string>>) => { count: number | null; billed: number | null; line: string | null };

  beforeAll(() => {
    const read = <T>(name: string): T => JSON.parse(readFileSync(join(GENERATED, name), 'utf8')) as T;
    const combiner = read<CombinerData>('combiner.json');
    const data: DistrictLoadData = {
      combiner,
      resolved: read<ResolvedAdmData>('resolved-adm.json'),
      aoeCounts: read<AoeCountsData>('aoe-counts.json'),
      sets: liveSets(read<RawParameterSet[]>('parameters.json')),
    };
    const set = data.sets.find((s) => s.fiscal_year === 2026);
    const parameters = parametersFor(PLAIN, data.sets);
    const average = publishedStatewideAverage(set);
    const tax = (parseYaml(readFileSync(TAX_FILE, 'utf8')) as { towns: { town: string; homestead_rate: number }[] }).towns;

    rows = new Map();
    const run = (entity: string, changes: Readonly<Record<string, string>> = {}) => {
      const values = districtLoadValues(entity, PLAIN, data) ?? {};
      const boxes: Record<string, string> = {
        ...values,
        'state-placed': '0',
        'statewide-avg': average === null ? '' : String(average),
        ...changes,
      };
      const computed = computeModel((id) => boxes[id] ?? '', {
        mode: PLAIN,
        parameters,
        foundation: { set: null, series: null },
        estimates: new Map(),
        stateLoad: stateLoadFor(entity, PLAIN, data, new Set()),
      });
      return {
        count: computed?.membership.total.value ?? null,
        billed: computed?.rate.billedRate.value ?? null,
        line: computed === null ? null : stateFiguresLine(computed.state, false),
      };
    };
    miltonWith = (changes) => run('town/milton', changes);
    for (const [entity, d] of Object.entries(combiner.districts)) {
      if (d.aoe_weights == null || d.adm_long_term == null || d.towns.length !== 1) continue;
      const townKey = d.towns[0]!;
      const town = combiner.towns[townKey];
      if (town === undefined) continue;
      const billedBy = stateDistrictsOf(townKey, combiner);
      if (billedBy === null || billedBy.length !== 1 || billedBy[0] !== entity) continue;

      const result = run(entity);
      const matches = tax.filter((t) => t.town === town.label);
      expect(matches.length, `${entity}: one Tax table row for ${town.label}`).toBe(1);
      rows.set(entity, {
        entity,
        count: result.count,
        ltwadm: d.aoe_weights.ltwadm,
        billed: result.billed,
        published: matches[0]!.homestead_rate,
        line: result.line,
        rateLine: stateRateLine({ mode: PLAIN, loaded: { entity, year: 2026 }, townPick: -1 }, result.billed, combiner),
      });
    }
  });

  const same = (r: Row): boolean => r.billed !== null && Math.abs(r.billed - r.published!) < 0.00005;
  const row = (entity: string): Row => {
    const r = rows.get(entity);
    if (r === undefined) throw new Error(`${entity} is not in the population`);
    return r;
  };

  it('the population is the 45 one-town districts the State bills alone, Norwich among them', () => {
    expect(rows.size).toBe(45);
    expect(rows.has('town/milton')).toBe(true);
    expect(rows.has('town/norwich')).toBe(true);
  });

  it("every district's weighted count is AOE's LTWADM", () => {
    const off = [...rows.values()].filter((r) => r.count === null || Math.abs(r.count - r.ltwadm) > 0.01);
    expect(off.map((r) => `${r.entity}: ${r.count} vs ${r.ltwadm}`)).toEqual([]);
  });

  it('the billed rate equals the Tax table to 4 places, except the allow-list', () => {
    const misses = [...rows.values()].filter((r) => !same(r)).map((r) => r.entity).sort();
    expect(misses).toEqual(Object.keys(ALLOW).sort());
    expect(Object.keys(ALLOW)).toHaveLength(8);
    expect(rows.size - misses.length).toBe(37);
    expect(row('town/ferdinand').billed).toBeNull();
    expect(row('town/somerset').billed).toBeNull();
  });

  it('Norwich: 816.35 pupils, billed 1.6120 against the Tax table’s 1.4095 (the excess spending charge, +0.2025)', () => {
    expect(Math.abs(row('town/norwich').count! - 816.35)).toBeLessThanOrEqual(0.01);
    expect(row('town/norwich').billed).toBeCloseTo(1.612, 4);
    expect(row('town/norwich').published).toBe(1.4095);
  });

  it('every one of the 45 gets the Tax Department’s published rate beside the page’s, equal to the Tax table’s', () => {
    for (const r of rows.values()) {
      expect(r.rateLine, r.entity).not.toBeNull();
      expect(r.rateLine!.published, r.entity).toBe(r.published);
      expect(r.rateLine!.text.startsWith('The Tax Department’s published rate for '), r.entity).toBe(true);
      expect(r.rateLine!.text, r.entity).toContain(`is $${r.published!.toFixed(4)}.`);
      // "matches" exactly where the billed rate is the Tax table's to 4 places; never on the allow-list.
      expect(r.rateLine!.matches, r.entity).toBe(same(r));
      expect(r.rateLine!.text.endsWith('This page’s rate matches it.'), r.entity).toBe(same(r));
    }
    for (const entity of Object.keys(ALLOW)) expect(row(entity).rateLine!.matches, entity).toBe(false);
    expect(row('town/norwich').rateLine!.text).toBe('The Tax Department’s published rate for Norwich is $1.4095.');
    expect(row('town/hartford').rateLine!.text).toBe('The Tax Department’s published rate for Hartford is $1.2590.');
    expect(row('town/milton').rateLine!.text).toBe('The Tax Department’s published rate for Milton is $1.2462. This page’s rate matches it.');
  });

  it('the six that depend on rounding the equalized rate match', () => {
    for (const entity of ROUNDING_SIX) expect(same(row(entity)), entity).toBe(true);
  });

  it('Milton: 2417.47 pupils, billed 1.2462', () => {
    expect(Math.abs(row('town/milton').count! - 2417.47)).toBeLessThanOrEqual(0.01);
    expect(row('town/milton').billed).toBeCloseTo(1.2462, 4);
  });

  it('Halifax (all band boxes blank): billed 1.5129', () => {
    expect(row('town/halifax').billed).toBeCloseTo(1.5129, 4);
  });

  // Controller ruling on Task 8: the Result line says only what is true, the State's count, never that the rate matches.
  it('every one of the 45, the 8 whose rate differs among them, gets the count sentence and no rate claim', () => {
    for (const r of rows.values()) expect(r.line, r.entity).toBe(STATE_COUNT_LINE);
    for (const entity of Object.keys(ALLOW)) {
      expect(same(row(entity)), entity).toBe(false);
      expect(row(entity).line, entity).not.toMatch(/rate|match/i);
    }
  });

  it('Milton with spending or CLA edited, or CLA left blank: still the State’s count, a different or no rate, and the same true sentence', () => {
    const loaded = miltonWith({});
    expect(loaded.billed).toBeCloseTo(1.2462, 4);
    const edits: Record<string, string>[] = [{ spending: '40000000' }, { cla: '0.95' }, { cla: '' }];
    for (const changes of edits) {
      const r = miltonWith(changes);
      const label = JSON.stringify(changes);
      expect(Math.abs(r.count! - 2417.47), label).toBeLessThanOrEqual(0.01);
      expect(r.billed === null || Math.abs(r.billed - 1.2462) >= 0.00005, `${label}: rate no longer the State's`).toBe(true);
      expect(r.line, label).toBe(STATE_COUNT_LINE);
    }
    // A blank CLA (as an unpicked "choose your town" box leaves it) gives no rate at all.
    expect(miltonWith({ cla: '' }).billed).toBeNull();
  });
});

describe.skipIf(!HAVE_DATA)('the Tax Department’s rate line over every FY2026 district and town pick', () => {
  it('shows for exactly the picks whose town the State bills through that district alone, with the Tax table’s number', () => {
    const combiner = JSON.parse(readFileSync(join(GENERATED, 'combiner.json'), 'utf8')) as CombinerData;
    const tax = (parseYaml(readFileSync(TAX_FILE, 'utf8')) as { towns: { town: string; homestead_rate: number }[] }).towns;
    let lines = 0;
    let pickedTowns = 0;
    for (const [entity, d] of Object.entries(combiner.districts)) {
      const options = claSelectOptions(planDistrictInputs(entity, combiner).cla);
      const picks = d.towns.length === 1 ? [-1] : options.map((_, i) => i);
      for (const townPick of picks) {
        const town = loadedTown(entity, townPick, combiner);
        const got = stateRateLine({ mode: PLAIN, loaded: { entity, year: 2026 }, townPick }, null, combiner);
        const expected = town !== null && billedByOneStateDistrict(town, entity, combiner);
        expect(got !== null, `${entity} pick ${townPick}`).toBe(expected);
        if (got === null || town === null) continue;
        lines += 1;
        if (d.towns.length > 1) pickedTowns += 1;
        const rows = tax.filter((t) => t.town === combiner.towns[town]!.label);
        if (rows.length === 1) expect(got.published, `${entity} / ${town}`).toBe(rows[0]!.homestead_rate);
        else expect(got.published, `${entity} / ${town}`).toBe(combiner.towns[town]!.published_homestead_rate);
        // Never both lines for one pick.
        expect(sharedTownNote({ mode: PLAIN, loaded: { entity, year: 2026 }, townPick }, combiner), `${entity} pick ${townPick}`).toBeNull();
      }
    }
    // 45 one-town districts (the population above; Dresden and Fairfield's own district get none),
    // and 165 towns picked in a union's town picker that the State bills through that union alone.
    expect(lines - pickedTowns).toBe(45);
    expect(pickedTowns).toBe(165);
    // Maple Run with Fairfield picked: the State bills Fairfield through Maple Run alone.
    const mapleRun = claSelectOptions(planDistrictInputs('ud/maple-run-57', combiner).cla).findIndex((o) => o.text.startsWith('Fairfield ('));
    expect(stateRateLine({ mode: PLAIN, loaded: { entity: 'ud/maple-run-57', year: 2026 }, townPick: mapleRun }, null, combiner)?.text).toMatch(
      /^The Tax Department’s published rate for Fairfield is \$\d\.\d{4}\.$/,
    );
    expect(stateRateLine({ mode: PLAIN, loaded: { entity: 'ud/dresden-interstate-union-school', year: 2026 }, townPick: -1 }, null, combiner)).toBeNull();
  });
});

// Plan 2026-12-21-model-aoe-density, Task 2.2 (and Global Constraints): the density box now starts
// from the State's figure, but with the State's parts in use and nothing edited the box is not read
// (the published sparsity and small-school amounts are used), so no FY2026 State-load run moves.
describe.skipIf(!HAVE_DATA)('the State’s density leaves every FY2026 State-load run where it was', () => {
  it('no FY2026 State-load run moves: count and billed rate for all 100 loadable districts equal a run with the old Census density in both the box and the load', () => {
    const read = <T>(name: string): T => JSON.parse(readFileSync(join(GENERATED, name), 'utf8')) as T;
    const combiner = read<CombinerData>('combiner.json');
    const data: DistrictLoadData = {
      combiner,
      resolved: read<ResolvedAdmData>('resolved-adm.json'),
      aoeCounts: read<AoeCountsData>('aoe-counts.json'),
      sets: liveSets(read<RawParameterSet[]>('parameters.json')),
    };
    const average = publishedStatewideAverage(data.sets.find((s) => s.fiscal_year === 2026));
    const loadable = Object.keys(data.resolved.entities ?? {}).filter((e) => !e.startsWith('su/'));
    expect(loadable).toHaveLength(100);
    let runs = 0;
    let differentBox = 0;
    const moved: string[] = [];
    for (const mode of [PLAIN, ADJUSTED]) {
      const parameters = parametersFor(mode, data.sets);
      for (const entity of loadable) {
        const values = districtLoadValues(entity, mode, data);
        const stateLoad = stateLoadFor(entity, mode, data, new Set());
        if (values === null || stateLoad === null) continue;
        runs += 1;
        // The old load: the Census 2020 count over land, in the box and in what the load recorded.
        const census = String(combinedDensity([entity], combiner)?.density2020 ?? '');
        if (census !== values.density) differentBox += 1;
        const run = (density: string) => {
          const boxes: Record<string, string> = {
            ...values,
            density,
            'state-placed': '0',
            'statewide-avg': average === null ? '' : String(average),
          };
          const loaded = new Map(stateLoad.loaded);
          loaded.set('density', density);
          const computed = computeModel((id) => boxes[id] ?? '', {
            mode,
            parameters,
            foundation: { set: null, series: null },
            estimates: new Map(),
            stateLoad: { parts: stateLoad.parts, loaded },
          });
          return [computed?.membership.total.value ?? null, computed?.rate.billedRate.value ?? null];
        };
        const now = run(values.density ?? '');
        const before = run(census);
        if (now[0] !== before[0] || now[1] !== before[1]) moved.push(`${entity} ${mode.kind === 'live' && mode.adjusted ? 'adjusted' : 'plain'}: ${before} -> ${now}`);
      }
    }
    expect(moved).toEqual([]);
    // Every loadable district gets the State's parts in both FY2026 options, and 91 of the 100 load
    // a different density than before (the plan's count), in each option.
    expect(runs).toBe(200);
    expect(differentBox).toBe(182);
  });
});

// Plan 2026-12-21-model-aoe-density, Task 2.4 (decision Q4): every FY2026 link the page made before
// the change (a fresh load's boxes with the old Census density, marked as an estimate as the ticked
// suggestion was, and left out where it was blank) opens with the State's count. Without the rule,
// as the page shows them (weighted count to 2 decimals, billed rate to 4), 49 such links would open
// with another result (47 another count, 5 of them blank; 2 only another rate: Arlington and
// Sandgate, by $0.0001) and 42 more would lose "This uses the State’s own weighted pupil count" (91
// in all). Comparing the exact count alone gives 64 and 27, the figures #198 gave (review i). A link
// whose density is not marked as an estimate is the sharer's own and is kept (owner's decision
// 2026-12-21, review 2a).
describe.skipIf(!HAVE_DATA)('old FY2026 links of all 100 loadable districts (decision Q4)', () => {
  it('open with the State’s count and line: 0 move (49 would as shown, and 42 would lose the line, without the rule)', () => {
    const read = <T>(name: string): T => JSON.parse(readFileSync(join(GENERATED, name), 'utf8')) as T;
    const combiner = read<CombinerData>('combiner.json');
    const data: DistrictLoadData = {
      combiner,
      resolved: read<ResolvedAdmData>('resolved-adm.json'),
      aoeCounts: read<AoeCountsData>('aoe-counts.json'),
      sets: liveSets(read<RawParameterSet[]>('parameters.json')),
    };
    const parameters = parametersFor(PLAIN, data.sets);
    const average = publishedStatewideAverage(data.sets.find((s) => s.fiscal_year === 2026));
    const loadable = Object.keys(data.resolved.entities ?? {}).filter((e) => !e.startsWith('su/'));
    const options = new Set(loadable);
    // The weighted count and billed rate as the page shows them (formatValue: up to 2 decimals, and 4).
    const shownAs = (n: number | null): string => formatValue(n, 'pupils');
    const runOn = (page: Record<string, string>, stateLoad: ReturnType<typeof stateLoadFor>) => {
      const computed = computeModel((id) => page[id] ?? '', {
        mode: PLAIN,
        parameters,
        foundation: { set: null, series: null },
        estimates: new Map(),
        stateLoad,
      });
      const count = computed?.membership.total.value ?? null;
      const billed = formatValue(computed?.rate.billedRate.value ?? null, 'rate_per_100');
      return { count, shown: `${shownAs(count)} ${billed}`, line: computed === null ? null : stateFiguresLine(computed.state, false) };
    };
    let links = 0;
    const moved: string[] = [];
    const lostLine: string[] = [];
    const typedKept: string[] = [];
    const shown = { move: 0, blank: 0, loseLine: 0 };
    const exact = { move: 0, blank: 0, loseLine: 0 };
    for (const entity of loadable) {
      const values = districtLoadValues(entity, PLAIN, data);
      if (values === null) continue;
      const census = String(combinedDensity([entity], combiner)?.density2020 ?? '');
      if (census === values.density) continue;
      links += 1;
      const link: Record<string, string> = { 'parameter-mode': '2026', 'load-entity': entity, 'state-placed': '0', 'statewide-avg': String(average) };
      for (const [id, v] of Object.entries(values)) if (v !== '' && id !== 'density') link[id] = v;
      if (census !== '') link.density = census;
      const estimated = new Set(census === '' ? [] : ['density']);
      const open = sharedDistrictOpen(link, options, PLAIN, data, estimated);
      expect(open, entity).not.toBeNull();
      const page: Record<string, string> = { ...link, ...Object.fromEntries(open!.blank.map((id) => [id, ''])) };
      const asLoaded = runOn({ ...page, density: values.density ?? '' }, open!.stateLoad);
      expect(asLoaded.line, entity).toBe(STATE_COUNT_LINE);
      // With the rule (what the island writes).
      const withRule = runOn(open!.densityRefresh === null ? page : { ...page, density: open!.densityRefresh }, open!.stateLoad);
      if (withRule.count !== asLoaded.count) moved.push(entity);
      if (withRule.line !== STATE_COUNT_LINE) lostLine.push(entity);
      // Without it: the link's own density.
      const without = runOn(page, open!.stateLoad);
      for (const [tally, same] of [
        [shown, without.shown === asLoaded.shown],
        [exact, without.count === asLoaded.count],
      ] as const) {
        if (!same) {
          tally.move += 1;
          if (without.count === null) tally.blank += 1;
        } else if (without.line !== STATE_COUNT_LINE) tally.loseLine += 1;
      }
      // The same density typed (no estimate mark) is kept.
      if (census !== '' && sharedDistrictOpen(link, options, PLAIN, data, new Set())?.densityRefresh === null) typedKept.push(entity);
    }
    expect(links).toBe(91);
    expect(moved).toEqual([]);
    expect(lostLine).toEqual([]);
    expect(shown).toEqual({ move: 49, blank: 5, loseLine: 42 });
    expect(exact).toEqual({ move: 64, blank: 5, loseLine: 27 });
    // 86 of the 91 carried a figure (5 were blank, and are refreshed whether marked or not).
    expect(typedKept).toHaveLength(86);
  });
});
