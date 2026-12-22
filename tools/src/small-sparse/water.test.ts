import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
import { densityWithWater, waterComparison } from './water.ts';

describe('densityWithWater', () => {
  it('divides the same people by land plus water, and is blank when any input is missing', () => {
    expect(densityWithWater(3400, 60, 40)).toBeCloseTo(34, 9);
    expect(densityWithWater(3400, 60, 0)).toBeCloseTo(3400 / 60, 9);
    expect(densityWithWater(null, 60, 40)).toBeNull();
    expect(densityWithWater(3400, null, 40)).toBeNull();
    expect(densityWithWater(3400, 60, null)).toBeNull();
    expect(densityWithWater(3400, 0, 0)).toBeNull();
  });
});

describe('waterComparison', () => {
  const row = (name: string, municipality: string | null, density: number | null, withWater: number | null) => ({
    name,
    municipality,
    density,
    density_land_and_water: withWater,
  });

  it('lists each town that is 55 or more on land and under 55 with water, with its schools, once', () => {
    const got = waterComparison(
      [
        row('Lake School', 'town/lake', 56.7, 34),
        row('Lake Middle', 'town/lake', 56.7, 34),
        row('Dry School', 'town/dry', 80, 79),
        row('Sparse School', 'town/sparse', 30, 29),
        row('No Town', null, null, null),
        row('No Figure', 'town/blank', null, null),
      ],
      55,
    );
    expect(got.towns).toEqual([
      { town: 'town/lake', density_land: 56.7, density_land_and_water: 34, schools: ['Lake Middle', 'Lake School'] },
    ]);
    expect(got.schools).toBe(2);
    // lake, dry and sparse; the town with no figure is not compared.
    expect(got.towns_compared).toBe(3);
    expect(got.cutoff).toBe(55);
  });

  it('a town right at 55 on land is not under the line; under it with water, it crosses', () => {
    expect(waterComparison([row('A', 'town/a', 55, 54.99)], 55).towns).toHaveLength(1);
    expect(waterComparison([row('A', 'town/a', 54.99, 54)], 55).towns).toHaveLength(0);
  });
});

const GENERATED = join(PATHS.siteGenerated, 'small-sparse.json');

describe.skipIf(!existsSync(GENERATED))('the published small/sparse table (real data, after build:data)', () => {
  const data = existsSync(GENERATED) ? JSON.parse(readFileSync(GENERATED, 'utf8')) : null;
  const rows = (data?.schools ?? []).filter((r: { municipality: string | null }) => r.municipality !== null);

  it('the sparse test still runs on land only: 103 meet, 172 do not, none blank, each one density < 55 on land', () => {
    const met = rows.filter((r: { sparse_screen_met: boolean | null }) => r.sparse_screen_met === true).length;
    const notMet = rows.filter((r: { sparse_screen_met: boolean | null }) => r.sparse_screen_met === false).length;
    expect([rows.length, met, notMet]).toEqual([275, 103, 172]);
    for (const r of rows) expect(r.sparse_screen_met).toBe(r.density < 55);
  });

  it("with water, 5 towns with a school (5 schools) would fall under 55, all on AOE's July 1, 2024 figure", () => {
    const w = data.water_comparison;
    expect(w.population_series).toBe('state_estimate');
    expect(w.cutoff).toBe(55);
    expect(w.towns.map((t: { town: string }) => t.town)).toEqual([
      'town/alburgh',
      'town/ferrisburgh',
      'town/south-hero',
      'town/west-windsor',
      'town/wilmington',
    ]);
    expect(w.schools).toBe(5);
    expect(w.towns_compared).toBe(181); // 180 plus the City of Essex Junction, now its own school town
    const sh = w.towns.find((t: { town: string }) => t.town === 'town/south-hero');
    expect(sh.density_land).toBeCloseTo(115.8, 1);
    expect(sh.density_land_and_water).toBeCloseTo(37.2, 1);
  });

  it('every row with a land density has a land + water density from the same people (the screen\'s figure)', () => {
    for (const r of rows) {
      expect(typeof r.water_area_sq_mi).toBe('number');
      expect(r.density_land_and_water).toBeCloseTo(r.population / (r.land_area_sq_mi + r.water_area_sq_mi), 9);
      expect(r.density_land_and_water).toBeLessThanOrEqual(r.density);
    }
  });
});
