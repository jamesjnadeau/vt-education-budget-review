import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { parseParameterSet, type ParameterSet, type SparsityRecord } from '@vt-budget/model';

import { PATHS } from '../../paths.ts';
import { loadWeighting, type Fy26Record } from '../weighting/record.ts';
import { SPARSITY_RECORD_PATH } from './record.ts';
import { buildSparsityWeights, weightNote } from './weights-table.ts';

const FY2026_PARAMETERS = join(PATHS.parameters, 'fy2026.yaml');
const HAVE_DATA = existsSync(SPARSITY_RECORD_PATH) && existsSync(FY2026_PARAMETERS);

function loadInputs(): { record: SparsityRecord; weighting: Fy26Record; parameters: ParameterSet } {
  return {
    record: parseYaml(readFileSync(SPARSITY_RECORD_PATH, 'utf8')) as SparsityRecord,
    weighting: loadWeighting(2026),
    parameters: parseParameterSet(parseYaml(readFileSync(FY2026_PARAMETERS, 'utf8'))),
  };
}

describe('weightNote', () => {
  it('says plainly how the three weights compare, and never ranks', () => {
    expect(weightNote(0.12, 0.12, 0.12)).toBe('Same weight all three ways.');
    expect(weightNote(0, 0.12, 0.12)).toBe("Counting water changes the weight. The State's weight matches land and water.");
    expect(weightNote(0.07, 0.12, 0.07)).toBe("Counting water changes the weight. The State's weight matches land only.");
    expect(weightNote(0.07, 0.07, 0.12)).toBe("Neither way gives the State's weight.");
    expect(weightNote(0.07, 0.12, 0.15)).toBe("Counting water changes the weight. Neither way gives the State's weight.");
  });
});

describe.skipIf(!HAVE_DATA)('FY2026 district sparsity weights, land only and land + water (real data)', () => {
  const pub = HAVE_DATA ? buildSparsityWeights({ ...loadInputs(), generated: '2026-12-20T00:00:00.000Z' }) : null!;
  const row = (entity: string) => pub.rows.find((r) => r.district === entity)!;

  it('lists all 122 FY2026 districts, in entity order, with none left out', () => {
    expect(pub.rows).toHaveLength(122);
    expect(pub.not_compared).toEqual([]);
    expect(pub.rows.map((r) => r.district)).toEqual([...pub.rows.map((r) => r.district)].sort());
    expect(pub.fiscal_year).toBe(2026);
    expect(pub.population_year).toBe(2023);
  });

  it('land only gives the State’s weight for 116 districts; land + water for 121', () => {
    expect(pub.counts).toEqual({
      districts: 122,
      same_as_state_land: 116,
      same_as_state_land_and_water: 121,
      water_changes_weight: 5,
      neither_matches_state: 1,
    });
    expect(pub.rows.filter((r) => r.weight_land === r.weight_state)).toHaveLength(116);
    expect(pub.rows.filter((r) => r.weight_land_and_water === r.weight_state)).toHaveLength(121);
  });

  it('exactly five districts change band when water is counted, with the numbers the plan found', () => {
    const got = pub.changed.map((c) => ({
      district: c.district,
      land: Number(c.density_land.toFixed(1)),
      water: Number(c.density_land_and_water.toFixed(1)),
      wl: c.weight_land,
      ww: c.weight_land_and_water,
      state: c.weight_state,
      extra: Number(c.extra_weighted_pupils.toFixed(1)),
      pct: Number(c.extra_pct_of_ltwadm.toFixed(1)),
    }));
    expect(got).toEqual([
      { district: 'town/alburgh', land: 74.6, water: 45.7, wl: 0.07, ww: 0.12, state: 0.12, extra: 14.0, pct: 2.5 },
      { district: 'town/south-hero', land: 115.5, water: 37.1, wl: 0, ww: 0.12, state: 0.12, extra: 26.5, pct: 7.8 },
      { district: 'ud/addison-northwest-54', land: 66.5, water: 53.6, wl: 0.07, ww: 0.12, state: 0.12, extra: 45.4, pct: 3.0 },
      { district: 'ud/champlain-islands-66', land: 95.8, water: 36.4, wl: 0.07, ww: 0.12, state: 0.12, extra: 20.6, pct: 2.9 },
      { district: 'ud/north-country-union-junior-high', land: 56.6, water: 52.9, wl: 0.07, ww: 0.12, state: 0.12, extra: 10.9, pct: 2.3 },
    ]);
    expect(pub.extra_weighted_pupils_total).toBeCloseTo(117.5, 1);
    expect(Math.round(pub.statewide_lt_adm)).toBe(82460);
  });

  it('Oxbow is the one district neither way matches: 55.5 on land, 55.06 with water, the State 0.12', () => {
    const ox = row('ud/oxbow-91');
    expect(ox.density_land).toBeCloseTo(55.5, 1);
    expect(ox.density_land_and_water).toBeCloseTo(55.06, 2);
    expect([ox.weight_land, ox.weight_land_and_water, ox.weight_state]).toEqual([0.07, 0.07, 0.12]);
    expect(ox.note).toBe("Neither way gives the State's weight.");
    expect(pub.rows.filter((r) => r.weight_land_and_water !== r.weight_state).map((r) => r.district)).toEqual(['ud/oxbow-91']);
  });

  it('each row adds up: density = people / area, land + water through sparsityArea, towns counted once', () => {
    for (const r of pub.rows) {
      expect(r.density_land).toBeCloseTo(r.population / r.land_sq_mi, 9);
      expect(r.density_land_and_water).toBeCloseTo(r.population / (r.land_sq_mi + r.water_sq_mi), 9);
      expect(new Set(r.towns).size).toBe(r.towns.length);
      expect(r.differs).toBe(!(r.weight_land === r.weight_land_and_water && r.weight_land === r.weight_state));
      expect(r.note).toBe(weightNote(r.weight_land, r.weight_land_and_water, r.weight_state));
    }
  });

  it('counts a town once when two of a district’s villages carry its figures (Barton ID and Orleans ID)', () => {
    const { record, weighting } = loadInputs();
    const lake = weighting.districts.find((d) => d.rows.some((r) => r.town_entity === 'town/orleans-id'))!;
    const byEntity = new Map(record.towns.map((t) => [t.entity, t]));
    const everyRow = lake.rows.reduce((a, r) => a + byEntity.get(r.town_entity)!.population['2023']!, 0);
    const r = row(lake.entity);
    expect(r.towns).toEqual(expect.arrayContaining(['town/barton-id', 'town/orleans-id']));
    expect(r.population).toBeLessThan(everyRow);
  });

  it('the band weights come from the verified FY2026 parameters, with the statute that sets them', () => {
    expect(pub.bands.map((b) => [b.parameter, b.weight, b.min, b.max])).toEqual([
      ['weights.sparsity.density_under_36', 0.15, null, 36],
      ['weights.sparsity.density_36_to_55', 0.12, 36, 55],
      ['weights.sparsity.density_55_to_100', 0.07, 55, 100],
      [null, 0, 100, null],
    ]);
    expect(pub.bands[0]!.statute).toMatch(/4010\(d\)\(4\)/);
    expect(pub.bands[0]!.source_url).toMatch(/^https:\/\/legislature\.vermont\.gov\//);
  });

  it('names its sources with their public links and hashes', () => {
    expect(pub.sources.aoe_file.url).toBe(
      'https://education.vermont.gov/sites/aoe/files/documents/edu-sbe-schools-sparsity-pop-density-2025.xlsx',
    );
    expect(pub.sources.aoe_file.published).toBe('2025-10-10');
    expect(pub.sources.aoe_file.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(pub.sources.guidance.url).toMatch(/edu-calculation-steps-for-long-term-weighted-average-daily-membership\.pdf$/);
    expect(pub.sources.guidance.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(pub.sources.water.path).toBe('intake/census/fy2023/2023_gaz_cousubs_50.txt');
    expect(pub.sources.weighting.path).toBe('warehouse/aoe-weighting/fy2026.yaml');
    expect(pub.sources.statute.quote).toMatch(/land area/);
  });
});
