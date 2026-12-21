/**
 * The density box's start for a loaded district on /model/ and /model/foundation/ (plan
 * 2026-12-21-model-aoe-density, P2): the State's figure for the fiscal year in effect, from
 * combiner.json's `districts[*].state_density_by_year` and `district_density_sources` (P1), and the
 * note under the box that says where it came from.
 */

import { existsSync, readFileSync } from 'node:fs';

import { beforeAll, describe, expect, it } from 'vitest';

import type { CombinerData } from './combiner-view.ts';
import { districtDensityPlan, districtDensityText, longDate } from './district-density.ts';

// combiner.json is generated (git-ignored). Without it the real-data tests skip.
const DATA_FILE = new URL('../generated/combiner.json', import.meta.url);
const HAVE_DATA = existsSync(DATA_FILE);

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
