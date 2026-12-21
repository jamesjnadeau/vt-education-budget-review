/**
 * The density box's start for a loaded district on /model/ and /model/foundation/ (plan
 * 2026-12-21-model-aoe-density, P2): the State's figure for the fiscal year in effect, from
 * combiner.json's `districts[*].state_density_by_year` and `district_density_sources` (P1), and the
 * note under the box that says where it came from.
 */

import { existsSync, readFileSync } from 'node:fs';

import { beforeAll, describe, expect, it } from 'vitest';

import type { Mode } from './adjusted-mode.ts';
import type { AoeCountsData } from './aoe-count-plans.ts';
import { combinedDensity, type CombinerData } from './combiner-view.ts';
import {
  DENSITY_BAND_NOTE,
  densityBandNote,
  districtDensityPlan,
  districtDensityText,
  legacyCensusDensity,
  longDate,
  refreshLegacyDensity,
  runDensityBandNote,
} from './district-density.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { computeModel, parametersFor } from './model-compute.ts';
import { liveSets, publishedStatewideAverage, type ResolvedAdmData } from './model-tool.ts';
import { districtLoadValues, stateLoadFor, type DistrictLoadData } from './state-parts.ts';

// combiner.json is generated (git-ignored). Without it the real-data tests skip.
const DATA_FILE = new URL('../generated/combiner.json', import.meta.url);
const HAVE_DATA = existsSync(DATA_FILE);
const GENERATED_FILES = ['combiner.json', 'resolved-adm.json', 'aoe-counts.json', 'parameters.json'].map((f) => new URL(`../generated/${f}`, import.meta.url));
const HAVE_ALL = GENERATED_FILES.every((f) => existsSync(f));

const MILTON_2026 =
  'The State’s figure for this district: 176.7 people per square mile, for FY2026. ' +
  'It uses the Census estimate of people on July 1, 2023, from the Agency of Education’s 2025 sparsity file. ' +
  'That estimate is from the Census’s 2024 release (Vintage 2024). Later releases differ a little. ' +
  'The area is measured the way the Agency of Education does, including lake water.';

describe('longDate', () => {
  it('writes an ISO date the way the page does', () => {
    expect(longDate('2026-12-18')).toBe('December 18, 2026');
    expect(longDate('2025-07-01')).toBe('July 1, 2025');
  });
});

describe('districtDensityPlan on a fixture', () => {
  const FIXTURE = {
    fiscal_year: 2026,
    districts: {
      'ud/two': {
        entity: 'ud/two',
        label: 'Two Towns Unified',
        towns: ['town/alpha', 'town/beta', 'town/gamma'],
        state_density_by_year: {
          '2026': { density: null, municipalities: 1, villages: [], missing: ['town/beta', 'town/gamma'] },
          '2027': { density: null, municipalities: 2, villages: [], missing: ['town/gamma'] },
        },
      },
    },
    towns: {
      'town/alpha': { label: 'ALPHA' },
      'town/beta': { label: 'BETA' },
      'town/gamma': { label: 'GAMMA' },
    },
    sus: {},
    groupings: [],
    district_density_sources: {
      '2026': { kind: 'sparsity_file', fiscal_year: 2026, population_year: 2023, census_vintage: 2024, source: 'x' },
      '2027': { kind: 'sparsity_file', fiscal_year: 2027, population_year: 2024, census_vintage: 2024, source: 'x' },
    },
  } as unknown as CombinerData;

  it('names the towns with no figure', () => {
    const plan = districtDensityPlan('ud/two', FIXTURE, 2026);
    expect(plan).toEqual({
      kind: 'refuse',
      reason:
        'The State’s figure for this district is not complete: Beta and Gamma have no figure in the Agency of Education’s file, so nothing is filled in. Enter your own estimate or leave it blank.',
    });
    expect(districtDensityPlan('ud/two', FIXTURE, 2027)).toEqual({
      kind: 'refuse',
      reason:
        'The State’s figure for this district is not complete: Gamma has no figure in the Agency of Education’s file, so nothing is filled in. Enter your own estimate or leave it blank.',
    });
  });

  it('a year with no entry gives no figure, and the text is the same reason', () => {
    const reason = 'The Agency of Education’s files have no figure for this district for FY2028, so nothing is filled in. Enter your own estimate or leave it blank.';
    expect(districtDensityPlan('ud/two', FIXTURE, 2028)).toEqual({ kind: 'refuse', reason });
    expect(districtDensityText('ud/two', FIXTURE, 2028)).toBe(reason);
  });

  it('a district with no towns, or not on file, is refused as before', () => {
    const reason = 'The population density for this district is not published.';
    expect(districtDensityPlan('su/nowhere', FIXTURE, 2026)).toEqual({ kind: 'refuse', reason });
  });
});

describe.skipIf(!HAVE_DATA)('districtDensityPlan on the built data', () => {
  let data: CombinerData;
  beforeAll(() => {
    data = JSON.parse(readFileSync(DATA_FILE, 'utf8')) as CombinerData;
  });

  // Owner's decision 2026-12-21 (review 3a): the Census sentence names the release (the file's
  // census_vintage) in every sparsity-file year; it was "The Census has since revised its 2023
  // estimates a little.", only where the estimate's year was before the release.
  it('Milton FY2026: 176.7, ticked, with the July 1, 2023 note and the release sentence', () => {
    expect(districtDensityPlan('town/milton', data, 2026)).toEqual({ kind: 'suggest', value: 176.7, note: MILTON_2026, tickByDefault: true });
    expect(districtDensityText('town/milton', data, 2026)).toBe(MILTON_2026);
  });

  it('Milton FY2027: 177.2, with the release sentence too (was none: July 1, 2024 is the release’s own year)', () => {
    const plan = districtDensityPlan('town/milton', data, 2027);
    expect(plan).toEqual({
      kind: 'suggest',
      value: 177.2,
      note:
        'The State’s figure for this district: 177.2 people per square mile, for FY2027. ' +
        'It uses the Census estimate of people on July 1, 2024, from the Agency of Education’s 2025 sparsity file. ' +
        'That estimate is from the Census’s 2024 release (Vintage 2024). Later releases differ a little. ' +
        'The area is measured the way the Agency of Education does, including lake water.',
      tickByDefault: true,
    });
  });

  it('Milton FY2025: 176.2, July 1, 2022, the release sentence', () => {
    const plan = districtDensityPlan('town/milton', data, 2025);
    expect(plan.kind === 'suggest' && plan.value).toBe(176.2);
    expect(districtDensityText('town/milton', data, 2025)).toContain('July 1, 2022');
    expect(districtDensityText('town/milton', data, 2025)).toContain(' That estimate is from the Census’s 2024 release (Vintage 2024). Later releases differ a little. ');
  });

  it('the release sentence follows the file’s census_vintage, not a fixed year, and never shows for FY2028’s calculator', () => {
    const later = {
      ...data,
      district_density_sources: { ...data.district_density_sources, '2026': { ...data.district_density_sources!['2026']!, census_vintage: 2025 } },
    } as CombinerData;
    expect(districtDensityText('town/milton', later, 2026)).toContain('from the Census’s 2025 release (Vintage 2025)');
    expect(districtDensityText('town/milton', data, 2028)).not.toMatch(/release|Vintage/);
    for (const entity of Object.keys(data.districts)) {
      for (const year of [2025, 2026, 2027]) {
        const plan = districtDensityPlan(entity, data, year);
        if (plan.kind === 'suggest') expect(plan.note, `${entity} ${year}`).toContain('(Vintage 2024). Later releases differ a little.');
      }
    }
  });

  it('Milton FY2028: 174.6 from the calculator, data as of December 18, 2026', () => {
    expect(districtDensityPlan('town/milton', data, 2028)).toEqual({
      kind: 'suggest',
      value: 174.6,
      note:
        'The State’s figure for this district: 174.6 people per square mile, for FY2028. ' +
        'It is the Agency of Education’s own figure, from its FY2028 calculator, which is not final yet (data as of December 18, 2026). ' +
        'The area includes lake water.',
      tickByDefault: true,
    });
  });

  it('Lake Region High FY2026: 32.7; names Orleans ID as part of Barton, not Barton ID', () => {
    const plan = districtDensityPlan('ud/lake-region-union-high-24', data, 2026);
    expect(plan.kind === 'suggest' && plan.value).toBe(32.7);
    const text = districtDensityText('ud/lake-region-union-high-24', data, 2026);
    expect(text.endsWith(' Orleans ID is counted as part of Barton, because the file lists whole towns.')).toBe(true);
    expect(text).not.toMatch(/Barton ID/);
    // FY2028's calculator counts villages on their own: no village sentence.
    expect(districtDensityText('ud/lake-region-union-high-24', data, 2028)).not.toMatch(/counted as part of/);
  });

  it('Mount Anthony: North Bennington is counted as part of Bennington', () => {
    expect(districtDensityText('ud/mount-anthony-union-high-14', data, 2026)).toMatch(
      / North Bennington is counted as part of Bennington, because the file lists whole towns\.$/,
    );
  });

  it('Blue Mountain: Wells River is counted as part of Newbury', () => {
    const plan = districtDensityPlan('ud/blue-mountain-21', data, 2026);
    expect(plan.kind === 'suggest' && plan.value).toBe(28.9);
    expect(districtDensityText('ud/blue-mountain-21', data, 2026)).toMatch(/ Wells River is counted as part of Newbury, because the file lists whole towns\.$/);
  });

  it('Ferdinand FY2028: refused, no figure for FY2028; never the 2024 figure', () => {
    expect(districtDensityPlan('town/ferdinand', data, 2028)).toEqual({
      kind: 'refuse',
      reason: 'The Agency of Education’s files have no figure for this district for FY2028, so nothing is filled in. Enter your own estimate or leave it blank.',
    });
    expect(districtDensityPlan('town/ferdinand', data, 2027).kind).toBe('suggest');
  });

  it('Orford NH FY2025-FY2027: the entry has no density (not in the file), so nothing is filled in, and the reason names it', () => {
    for (const year of [2025, 2026, 2027]) {
      expect(districtDensityPlan('town/orford-nh', data, year), String(year)).toEqual({
        kind: 'refuse',
        reason:
          'The State’s figure for this district is not complete: Orford NH has no figure in the Agency of Education’s file, so nothing is filled in. Enter your own estimate or leave it blank.',
      });
    }
  });

  it('no year: a district with towns asks for one; one with none stays not published (review iii: one check, here)', () => {
    expect(districtDensityPlan('town/milton', data, null)).toEqual({ kind: 'refuse', reason: 'Pick a tax year and this box can start from the State’s figure.' });
    expect(districtDensityPlan('su/milton', data, null)).toEqual({ kind: 'refuse', reason: 'The population density for this district is not published.' });
  });

  it('su/milton: refused as today', () => {
    expect(districtDensityPlan('su/milton', data, 2026)).toEqual({ kind: 'refuse', reason: 'The population density for this district is not published.' });
  });

  it('is a ticked estimate in every year, never the State’s reported count (decision Q6)', () => {
    for (const year of [2025, 2026, 2027, 2028]) {
      for (const entity of Object.keys(data.districts)) {
        const plan = districtDensityPlan(entity, data, year);
        if (plan.kind !== 'suggest') continue;
        expect(plan.tickByDefault, `${entity} ${year}`).toBe(true);
        expect(plan.reported, `${entity} ${year}`).toBeUndefined();
      }
    }
  });
});

/**
 * What the box moves where the page works sparsity out itself (no State load: the run has no
 * `stateLoad`), with the boxes a district load fills, State-placed 0 and the year's published
 * statewide average, as state-parts.real.test.ts builds a run. Beside each new figure, the run with
 * the old Census 2020 figure over land in the density box gives the figure before this change.
 */
describe.skipIf(!HAVE_ALL)('the page’s own sparsity with the State’s density (no State load)', () => {
  let data: DistrictLoadData;
  beforeAll(() => {
    const read = <T>(url: URL): T => JSON.parse(readFileSync(url, 'utf8')) as T;
    const [combiner, resolved, aoeCounts, parameters] = GENERATED_FILES;
    data = {
      combiner: read<CombinerData>(combiner!),
      resolved: read<ResolvedAdmData>(resolved!),
      aoeCounts: read<AoeCountsData>(aoeCounts!),
      sets: liveSets(read<RawParameterSet[]>(parameters!)),
    };
  });

  const run = (entity: string, year: number, census = false) => {
    const mode: Mode = { kind: 'live', year, adjusted: false };
    const values = districtLoadValues(entity, mode, data) ?? {};
    const average = publishedStatewideAverage(data.sets.find((s) => s.fiscal_year === year));
    const boxes: Record<string, string> = {
      ...values,
      'state-placed': '0',
      'statewide-avg': average === null ? '' : String(average),
      ...(census ? { density: String(combinedDensity([entity], data.combiner)?.density2020 ?? '') } : {}),
    };
    const computed = computeModel((id) => boxes[id] ?? '', {
      mode,
      parameters: parametersFor(mode, data.sets),
      foundation: { set: null, series: null },
      estimates: new Map(),
    });
    const sparsity = computed?.membership.demographicWeightIncrements.find((n) => n.label === 'Additional weighting for low population density');
    return {
      count: computed?.membership.total.value ?? null,
      billed: computed?.rate.billedRate.value ?? null,
      sparsity: sparsity?.value ?? null,
    };
  };
  const two = (n: number | null): number | null => (n === null ? null : Math.round(n * 100) / 100);
  const four = (n: number | null): number | null => (n === null ? null : Math.round(n * 10000) / 10000);

  it('FY2026 Alburgh: weighted count 536.33, billed 1.7854 (Census figure: 522.51, 1.8326)', () => {
    expect([two(run('town/alburgh', 2026).count), four(run('town/alburgh', 2026).billed)]).toEqual([536.33, 1.7854]);
    expect([two(run('town/alburgh', 2026, true).count), four(run('town/alburgh', 2026, true).billed)]).toEqual([522.51, 1.8326]);
  });

  it('FY2026 South Hero: weighted count 328.16, billed 2.3031 (Census figure: 301.79, 2.7157)', () => {
    expect([two(run('town/south-hero', 2026).count), four(run('town/south-hero', 2026).billed)]).toEqual([328.16, 2.3031]);
    expect([two(run('town/south-hero', 2026, true).count), four(run('town/south-hero', 2026, true).billed)]).toEqual([301.79, 2.7157]);
  });

  it('FY2026 Oxbow: sparsity adds 43.93 pupils (Census figure: 75.31)', () => {
    expect(two(run('ud/oxbow-91', 2026).sparsity)).toBe(43.93);
    expect(two(run('ud/oxbow-91', 2026, true).sparsity)).toBe(75.31);
  });

  it('FY2027 sparsity: Alburgh 33.62, South Hero 26.49, Oxbow 42.69 (were 19.61, 0, 73.19)', () => {
    expect(['town/alburgh', 'town/south-hero', 'ud/oxbow-91'].map((e) => two(run(e, 2027).sparsity))).toEqual([33.62, 26.49, 42.69]);
    expect(['town/alburgh', 'town/south-hero', 'ud/oxbow-91'].map((e) => two(run(e, 2027, true).sparsity))).toEqual([19.61, 0, 73.19]);
  });
});

// Plan 2026-12-21-model-aoe-density, Task 2.4 (decision Q4).
describe('refreshLegacyDensity', () => {
  // Owner's decision 2026-12-21 (review 2a): a non-blank density is refreshed only when the link marks it as an estimate.
  it('replaces a density marked as an estimate and equal to the old Census figure (as numbers) with the fresh one', () => {
    expect(refreshLegacyDensity({ density: '207.9', econ: '1' }, '207.9', '176.7', true)).toEqual({ density: '176.7', econ: '1' });
    expect(refreshLegacyDensity({ density: '207.90' }, '207.9', '176.7', true)).toEqual({ density: '176.7' });
    expect(refreshLegacyDensity({ density: '207.9' }, '207.9', '', true)).toEqual({});
  });
  it('keeps a typed density (no estimate mark), even the old Census figure', () => {
    const typed = { density: '207.9' };
    expect(refreshLegacyDensity(typed, '207.9', '176.7', false)).toBe(typed);
  });
  it('a blank density where the old figure was blank gets the fresh one, marked or not; a fresh blank leaves the box out', () => {
    expect(refreshLegacyDensity({ econ: '1' }, '', '311.4', false)).toEqual({ econ: '1', density: '311.4' });
    expect(refreshLegacyDensity({ econ: '1' }, '', '311.4', true)).toEqual({ econ: '1', density: '311.4' });
    expect(refreshLegacyDensity({ econ: '1' }, '', '', false)).toEqual({ econ: '1' });
  });
  it('leaves any other density alone, the same object', () => {
    const typed = { density: '50' };
    expect(refreshLegacyDensity(typed, '207.9', '176.7', true)).toBe(typed);
    const blanked = { econ: '1' };
    expect(refreshLegacyDensity(blanked, '207.9', '176.7', true)).toBe(blanked);
  });
});

describe.skipIf(!HAVE_DATA)('legacyCensusDensity', () => {
  it('is the Census 2020 count over land the box held before: Milton 207.9, Alburgh 72.4, Essex Westford blank, su/milton blank', () => {
    const data = JSON.parse(readFileSync(DATA_FILE, 'utf8')) as CombinerData;
    expect(legacyCensusDensity('town/milton', data)).toBe('207.9');
    expect(legacyCensusDensity('town/alburgh', data)).toBe('72.4');
    expect(legacyCensusDensity('ud/essex-westford-educational-community-unified-union-sd-51', data)).toBe('');
    expect(legacyCensusDensity('su/milton', data)).toBe('');
  });
});

// Plan 2026-12-21-model-aoe-density, Task 2.5 (decision Q5): a note under the box when the band its
// number gives differs from the band the State's own sparsity amount used.
describe.skipIf(!HAVE_ALL)('the band note (decision Q5)', () => {
  let data: DistrictLoadData;
  beforeAll(() => {
    const read = <T>(url: URL): T => JSON.parse(readFileSync(url, 'utf8')) as T;
    const [combiner, resolved, aoeCounts, parameters] = GENERATED_FILES;
    data = {
      combiner: read<CombinerData>(combiner!),
      resolved: read<ResolvedAdmData>(resolved!),
      aoeCounts: read<AoeCountsData>(aoeCounts!),
      sets: liveSets(read<RawParameterSet[]>(parameters!)),
    };
  });
  const PLAIN: Mode = { kind: 'live', year: 2026, adjusted: false };
  const ADJUSTED: Mode = { kind: 'live', year: 2026, adjusted: true };

  /** The note under the box for a fresh load of `entity` in `mode`, with `changes` typed since. */
  const noteFor = (entity: string, mode: Mode, changes: Readonly<Record<string, string>> = {}) => {
    const values = districtLoadValues(entity, mode, data) ?? {};
    const year = mode.kind === 'live' ? mode.year : 2026;
    const average = publishedStatewideAverage(data.sets.find((s) => s.fiscal_year === year));
    const boxes: Record<string, string> = { ...values, 'state-placed': '0', 'statewide-avg': average === null ? '' : String(average), ...changes };
    const stateLoad = stateLoadFor(entity, mode, data, new Set());
    const computed = computeModel((id) => boxes[id] ?? '', {
      mode,
      parameters: parametersFor(mode, data.sets),
      foundation: { set: null, series: null },
      estimates: new Map(),
      stateLoad,
    });
    return { density: boxes.density, note: runDensityBandNote(computed, stateLoad, boxes.density ?? '') };
  };

  it('Oxbow FY2026, as loaded: the box is 55.1 and the note shows (the State’s sparsity is 0.12 × 631.66 = 75.80)', () => {
    const parts = stateLoadFor('ud/oxbow-91', PLAIN, data, new Set())!.parts;
    const longTerm = Object.values(parts.long_term.bands).reduce((a, b) => a + (b ?? 0), 0);
    expect(Math.round(longTerm * 100) / 100).toBe(631.66);
    expect(parts.weights.sparsity).toBe(75.8);
    expect(Math.round(0.12 * longTerm * 100) / 100).toBe(75.8);
    for (const mode of [PLAIN, ADJUSTED]) {
      const got = noteFor('ud/oxbow-91', mode);
      expect(got.density).toBe('55.1');
      expect(got.note).toBe(DENSITY_BAND_NOTE);
    }
    expect(DENSITY_BAND_NOTE).toBe(
      'The State counted this district in a different density group than this number gives. The page uses the State’s weighted pupil count unless you change this box.',
    );
  });

  it('no note for the other 99 FY2026 loads, plain or adjusted', () => {
    const loadable = Object.keys(data.resolved.entities ?? {}).filter((e) => !e.startsWith('su/'));
    expect(loadable).toHaveLength(100);
    const noted: string[] = [];
    for (const mode of [PLAIN, ADJUSTED]) {
      for (const entity of loadable) if (noteFor(entity, mode).note !== null) noted.push(`${entity} ${mode.kind === 'live' && mode.adjusted}`);
    }
    expect(noted).toEqual(['ud/oxbow-91 false', 'ud/oxbow-91 true']);
  });

  it('no note once density is edited, or outside FY2026', () => {
    expect(noteFor('ud/oxbow-91', PLAIN, { density: '55' }).note).toBeNull();
    expect(noteFor('ud/oxbow-91', PLAIN, { density: '40' }).note).toBeNull();
    // A grade box typed: sparsity is the page's own, so the note's second sentence would be false.
    expect(noteFor('ud/oxbow-91', PLAIN, { 'k5-1': '1' }).note).toBeNull();
    for (const year of [2025, 2027, 2028]) expect(noteFor('ud/oxbow-91', { kind: 'live', year, adjusted: false }).note, String(year)).toBeNull();
    expect(noteFor('ud/oxbow-91', { kind: 'example' }).note).toBeNull();
  });

  it('densityBandNote: the State’s band is the weight nearest its amount over the long-term count; the box’s is the band of its number', () => {
    const parts = stateLoadFor('ud/oxbow-91', PLAIN, data, new Set())!.parts;
    const parameters = parametersFor(PLAIN, data.sets);
    expect(densityBandNote(parts, '55.1', parameters)).toBe(DENSITY_BAND_NOTE);
    expect(densityBandNote(parts, '54.9', parameters)).toBeNull();
    expect(densityBandNote(parts, '', parameters)).toBeNull();
    expect(densityBandNote(parts, 'abc', parameters)).toBeNull();
    expect(densityBandNote({ ...parts, weights: { ...parts.weights, sparsity: null } }, '55.1', parameters)).toBeNull();
    // A State amount of 0 is the no-weight band: a box at 100 or more agrees, one under 100 does not.
    expect(densityBandNote({ ...parts, weights: { ...parts.weights, sparsity: 0 } }, '150', parameters)).toBeNull();
    expect(densityBandNote({ ...parts, weights: { ...parts.weights, sparsity: 0 } }, '99', parameters)).toBe(DENSITY_BAND_NOTE);
  });
});
