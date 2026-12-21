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
import { districtDensityPlan, districtDensityText, legacyCensusDensity, longDate, refreshLegacyDensity } from './district-density.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { computeModel, parametersFor } from './model-compute.ts';
import { liveSets, publishedStatewideAverage, type ResolvedAdmData } from './model-tool.ts';
import { districtLoadValues, type DistrictLoadData } from './state-parts.ts';

// combiner.json is generated (git-ignored). Without it the real-data tests skip.
const DATA_FILE = new URL('../generated/combiner.json', import.meta.url);
const HAVE_DATA = existsSync(DATA_FILE);
const GENERATED_FILES = ['combiner.json', 'resolved-adm.json', 'aoe-counts.json', 'parameters.json'].map((f) => new URL(`../generated/${f}`, import.meta.url));
const HAVE_ALL = GENERATED_FILES.every((f) => existsSync(f));

const MILTON_2026 =
  'The State’s figure for this district: 176.7 people per square mile, for FY2026. ' +
  'It uses the Census estimate of people on July 1, 2023, from the Agency of Education’s 2025 sparsity file. ' +
  'The area is measured the way the Agency of Education does, including lake water. ' +
  'The Census has since revised its 2023 estimates a little.';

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

  it('Milton FY2026: 176.7, ticked, with the July 1, 2023 note and the revised sentence', () => {
    expect(districtDensityPlan('town/milton', data, 2026)).toEqual({ kind: 'suggest', value: 176.7, note: MILTON_2026, tickByDefault: true });
    expect(districtDensityText('town/milton', data, 2026)).toBe(MILTON_2026);
  });

  it('Milton FY2027: 177.2 and no revised sentence (July 1, 2024 is the file’s own vintage)', () => {
    const plan = districtDensityPlan('town/milton', data, 2027);
    expect(plan).toEqual({
      kind: 'suggest',
      value: 177.2,
      note:
        'The State’s figure for this district: 177.2 people per square mile, for FY2027. ' +
        'It uses the Census estimate of people on July 1, 2024, from the Agency of Education’s 2025 sparsity file. ' +
        'The area is measured the way the Agency of Education does, including lake water.',
      tickByDefault: true,
    });
  });

  it('Milton FY2025: 176.2, July 1, 2022, revised', () => {
    const plan = districtDensityPlan('town/milton', data, 2025);
    expect(plan.kind === 'suggest' && plan.value).toBe(176.2);
    expect(districtDensityText('town/milton', data, 2025)).toContain('July 1, 2022');
    expect(districtDensityText('town/milton', data, 2025)).toContain('The Census has since revised its 2022 estimates a little.');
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

  it('Orford NH FY2026: the entry has no density (not listed), so nothing is filled in', () => {
    const plan = districtDensityPlan('town/orford-nh', data, 2026);
    expect(plan.kind).toBe('refuse');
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
  it('replaces a density equal to the old Census figure (as numbers) with the fresh one', () => {
    expect(refreshLegacyDensity({ density: '207.9', econ: '1' }, '207.9', '176.7')).toEqual({ density: '176.7', econ: '1' });
    expect(refreshLegacyDensity({ density: '207.90' }, '207.9', '176.7')).toEqual({ density: '176.7' });
  });
  it('a blank density where the old figure was blank gets the fresh one; a fresh blank leaves the box out', () => {
    expect(refreshLegacyDensity({ econ: '1' }, '', '311.4')).toEqual({ econ: '1', density: '311.4' });
    expect(refreshLegacyDensity({ density: '207.9' }, '207.9', '')).toEqual({});
  });
  it('leaves any other density alone, the same object', () => {
    const typed = { density: '50' };
    expect(refreshLegacyDensity(typed, '207.9', '176.7')).toBe(typed);
    const blanked = { econ: '1' };
    expect(refreshLegacyDensity(blanked, '207.9', '176.7')).toBe(blanked);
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
