import { existsSync, readFileSync } from 'node:fs';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import type { SparsityRecord } from '@vt-budget/model';

import { loadWeighting } from '../weighting/record.ts';
import { bandCheck } from './band-check.ts';
import { SPARSITY_RECORD_PATH } from './record.ts';

const HAVE_RECORD = existsSync(SPARSITY_RECORD_PATH);

describe.skipIf(!HAVE_RECORD)('the sparsity record against the weights AOE used', () => {
  const record = (HAVE_RECORD ? parseYaml(readFileSync(SPARSITY_RECORD_PATH, 'utf8')) : null) as SparsityRecord;
  const fy26 = loadWeighting(2026);
  const fy27 = loadWeighting(2027);

  it('FY2026 at July 1, 2023, land + water: 122 compared, 121 match, the one miss is Oxbow (55.06), none not compared', () => {
    const r = bandCheck(record, fy26, 2023);
    expect(r.compared).toBe(122);
    expect(r.matched).toBe(121);
    expect(r.misses).toEqual(['ud/oxbow-91']);
    expect(r.density['ud/oxbow-91']).toBeCloseTo(55.06, 2);
    expect(r.notCompared).toEqual([]);
  });

  it('FY2026 at July 1, 2023 on land alone matches only 116: the five lakeside districts and Oxbow miss, which is why the record adds water', () => {
    const r = bandCheck(record, fy26, 2023, { area: 'land' });
    expect(r.compared).toBe(122);
    expect(r.matched).toBe(116);
    expect([...r.misses].sort()).toEqual([
      'town/alburgh',
      'town/south-hero',
      'ud/addison-northwest-54',
      'ud/champlain-islands-66',
      'ud/north-country-union-junior-high',
      'ud/oxbow-91',
    ]);
    expect(r.density['ud/oxbow-91']).toBeCloseTo(55.5, 1);
  });

  it('FY2027 at July 1, 2024, land + water: 114 of 115, Oxbow the miss; Fletcher matches (35.93)', () => {
    const r = bandCheck(record, fy27, 2024, { towns: fy26 });
    expect(r.compared).toBe(115);
    expect(r.matched).toBe(114);
    expect(r.misses).toEqual(['ud/oxbow-91']);
    expect(r.density['ud/oxbow-91']).toBeCloseTo(55.3, 1);
    expect(r.density['town/fletcher']).toBeCloseTo(35.93, 2);
    expect(r.notCompared).toEqual([]);
    expect(r.suppressed).toHaveLength(7);
    // On land alone Fletcher misses too (36.17 against AOE's 0.15).
    const land = bandCheck(record, fy27, 2024, { towns: fy26, area: 'land' });
    expect(land.matched).toBe(108);
    expect(land.misses).toContain('town/fletcher');
    expect(land.density['town/fletcher']).toBeCloseTo(36.17, 2);
  });

  it('Newport Town fits 0.12 at 2023 (51.8) and 0.07 at 2024 (55.6)', () => {
    const at23 = bandCheck(record, fy26, 2023);
    const at24 = bandCheck(record, fy27, 2024, { towns: fy26 });
    expect(at23.density['town/newport-town']).toBeCloseTo(51.8, 1);
    expect(at24.density['town/newport-town']).toBeCloseTo(55.6, 1);
    expect(at23.misses).not.toContain('town/newport-town');
    expect(at24.misses).not.toContain('town/newport-town');
    // The other year would miss: FY2026 (0.12) at 2024 and FY2027 (0.07) at 2023.
    expect(bandCheck(record, fy26, 2024).misses).toContain('town/newport-town');
    expect(bandCheck(record, fy27, 2023, { towns: fy26 }).misses).toContain('town/newport-town');
  });

  it('counts a town once when two of a district’s villages carry it (Lake Region: Barton ID and Orleans ID)', () => {
    const lake = fy26.districts.find((d) => d.rows.some((r) => r.town_entity === 'town/orleans-id'))!;
    expect(lake.rows.map((r) => r.town_entity)).toEqual(expect.arrayContaining(['town/barton-id', 'town/orleans-id']));
    const r = bandCheck(record, fy26, 2023);
    const towns = new Map(record.towns.map((t) => [t.entity, t]));
    const munis = new Map<string, (typeof record.towns)[number]>();
    for (const row of lake.rows) {
      const t = towns.get(row.town_entity)!;
      munis.set(t.municipality, t);
    }
    const pop = [...munis.values()].reduce((a, t) => a + t.population['2023']!, 0);
    const area = [...munis.values()].reduce((a, t) => a + t.land_sq_mi + t.water_sq_mi, 0);
    expect(r.density[lake.entity]).toBeCloseTo(pop / area, 9);
    expect(munis.size).toBeLessThan(lake.rows.length);
  });

  it('refuses a FY2027 check without the FY2026 town lists, and a year the record does not hold', () => {
    expect(() => bandCheck(record, fy27, 2024)).toThrow(/FY2026/);
    expect(() => bandCheck(record, fy26, 2019)).toThrow(/2019/);
  });
});
