/**
 * Real-data check (plan 2026-12-20-model-matches-state, Task 7): the 44 one-town FY2026 districts
 * that only their own district bills. With AOE's parts loaded and nothing edited, /model/'s
 * weighted count is AOE's LTWADM, and its billed homestead rate is the Tax Department's, to 4
 * places, except the districts on ALLOW, each with the reason it differs. The list is exact both
 * ways: a district on it that now matches fails, and so does one off it that misses.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import type { Mode } from './adjusted-mode.ts';
import type { AoeCountsData } from './aoe-count-plans.ts';
import type { CombinerData } from './combiner-view.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { computeModel, parametersFor } from './model-compute.ts';
import { liveSets, publishedStatewideAverage, type ResolvedAdmData } from './model-tool.ts';
import { districtLoadValues, stateLoadFor, type DistrictLoadData } from './state-parts.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const GENERATED = join(HERE, '..', 'generated');
const TAX_FILE = join(HERE, '..', '..', '..', 'warehouse', 'tax-rates', 'fy2026.yaml');
const FILES = ['combiner.json', 'resolved-adm.json', 'aoe-counts.json', 'parameters.json'].map((f) => join(GENERATED, f));
const HAVE_DATA = FILES.every((f) => existsSync(f)) && existsSync(TAX_FILE);

const PLAIN: Mode = { kind: 'live', year: 2026, adjusted: false };

/** Districts whose billed rate is not the Tax table's, and why. */
const ALLOW: Readonly<Record<string, string>> = {
  'town/hartford': "TAX-3: a bond exclusion we can't see",
  'town/canaan': "TAX-3: a bond exclusion we can't see",
  'town/buels-gore': 'TAX-13: an unorganized gore whose rate is fixed at 1.00',
  'town/burlington': "TAX-7: the Tax table's district rate is 0.0001 off",
  'town/south-burlington': "TAX-7: the Tax table's district rate is 0.0001 off",
  'town/ferdinand': 'AOE lists $0 FY2026 spending, so the spending box is blank and no rate shows',
  'town/somerset': 'AOE lists $0 FY2026 spending, so the spending box is blank and no rate shows',
};

const ROUNDING_SIX = ['town/georgia', 'town/halifax', 'town/south-hero', 'town/stowe', 'town/winhall', 'town/winooski'];

interface Row {
  entity: string;
  count: number | null;
  ltwadm: number;
  billed: number | null;
  published: number | null;
}

describe.skipIf(!HAVE_DATA)('the 44 one-town districts billed only by themselves (FY2026)', () => {
  let rows: Map<string, Row>;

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
    for (const [entity, d] of Object.entries(combiner.districts)) {
      if (d.aoe_weights == null || d.adm_long_term == null || d.towns.length !== 1) continue;
      const townKey = d.towns[0]!;
      const town = combiner.towns[townKey];
      if (town === undefined) continue;
      const billedBy = town.districts;
      if (billedBy.length !== 1 || billedBy[0] !== entity) continue;

      const values = districtLoadValues(entity, PLAIN, data) ?? {};
      const boxes: Record<string, string> = { ...values, 'state-placed': '0', 'statewide-avg': average === null ? '' : String(average) };
      const computed = computeModel((id) => boxes[id] ?? '', {
        mode: PLAIN,
        parameters,
        foundation: { set: null, series: null },
        estimates: new Map(),
        stateLoad: stateLoadFor(entity, PLAIN, data, new Set()),
      });
      const matches = tax.filter((t) => t.town === town.label);
      expect(matches.length, `${entity}: one Tax table row for ${town.label}`).toBe(1);
      rows.set(entity, {
        entity,
        count: computed?.membership.total.value ?? null,
        ltwadm: d.aoe_weights.ltwadm,
        billed: computed?.rate.billedRate.value ?? null,
        published: matches[0]!.homestead_rate,
      });
    }
  });

  const same = (r: Row): boolean => r.billed !== null && Math.abs(r.billed - r.published!) < 0.00005;
  const row = (entity: string): Row => {
    const r = rows.get(entity);
    if (r === undefined) throw new Error(`${entity} is not in the population`);
    return r;
  };

  it('the population is the 44 one-town districts billed only by themselves', () => {
    expect(rows.size).toBe(44);
    expect(rows.has('town/milton')).toBe(true);
    expect(rows.has('town/norwich')).toBe(false);
  });

  it("every district's weighted count is AOE's LTWADM", () => {
    const off = [...rows.values()].filter((r) => r.count === null || Math.abs(r.count - r.ltwadm) > 0.01);
    expect(off.map((r) => `${r.entity}: ${r.count} vs ${r.ltwadm}`)).toEqual([]);
  });

  it('the billed rate equals the Tax table to 4 places, except the allow-list', () => {
    const misses = [...rows.values()].filter((r) => !same(r)).map((r) => r.entity).sort();
    expect(misses).toEqual(Object.keys(ALLOW).sort());
    expect(rows.size - misses.length).toBe(37);
    expect(row('town/ferdinand').billed).toBeNull();
    expect(row('town/somerset').billed).toBeNull();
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
});
