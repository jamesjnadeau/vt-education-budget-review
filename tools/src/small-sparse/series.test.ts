import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { SparsityRecord } from '@vt-budget/model';
import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
import { aoePopulation, seriesComparison } from './series.ts';

const record = (over: Partial<SparsityRecord> = {}): SparsityRecord => ({
  schema_version: '1.0',
  source: 'intake/sbe/x.xlsx',
  document_date: '2025-10-10',
  census_vintage: 2024,
  area_measure: 'aland_plus_awater',
  water_source: { file: 'g.txt', sha256: 'x', vintage: 'v' },
  population_years: [2023, 2024],
  towns: [
    { entity: 'town/a', municipality: 'A', geographic_area: 'A town', population: { '2023': 900, '2024': 950 }, land_sq_mi: 20, water_sq_mi: 1 },
    { entity: 'town/a-id', municipality: 'A', geographic_area: 'A town', population: { '2023': 900, '2024': 950 }, land_sq_mi: 20, water_sq_mi: 1, part_of: 'A' },
  ],
  not_matched: [],
  ...over,
});

describe('aoePopulation', () => {
  it("reads the town's July 1 figure for the named year, and says when it is a whole town's", () => {
    expect(aoePopulation(record(), 'town/a', 2024)).toEqual({ population: 950, part_of: null });
    expect(aoePopulation(record(), 'town/a', 2023)).toEqual({ population: 900, part_of: null });
    expect(aoePopulation(record(), 'town/a-id', 2024)).toEqual({ population: 950, part_of: 'A' });
  });

  it('is blank (null), never another series, for a town the file does not have', () => {
    expect(aoePopulation(record(), 'town/b', 2024)).toEqual({ population: null, part_of: null });
  });

  it('refuses a year the file does not hold, instead of reading a blank for every town', () => {
    expect(() => aoePopulation(record(), 'town/a', 2025)).toThrow(/2025/);
  });
});

describe('seriesComparison, a town with no 2020 count', () => {
  it('leaves it out of the comparison and names it', () => {
    const got = seriesComparison(
      [
        { name: 'A', municipality: 'town/a', density: 10, density_decennial_2020: 10 },
        { name: 'J', municipality: 'town/j', density: 2000, density_decennial_2020: null },
      ],
      55,
    );
    expect(got.towns_compared).toBe(1);
    expect(got.towns_without_2020_count).toEqual(['town/j']);
  });
});

describe('seriesComparison', () => {
  const row = (name: string, municipality: string | null, density: number | null, d2020: number | null) => ({
    name,
    municipality,
    density,
    density_decennial_2020: d2020,
  });

  it("counts sparse towns on each series and lists each town on opposite sides, with its schools, once", () => {
    const got = seriesComparison(
      [
        row('Up School', 'town/up', 58.3, 36.75),
        row('Edge School', 'town/edge', 55.14, 54.37),
        row('Edge Middle', 'town/edge', 55.14, 54.37),
        row('Same Sparse', 'town/same', 30, 31),
        row('Same Dense', 'town/dense', 90, 88),
        row('Down School', 'town/down', 54, 56),
        row('No Town', null, null, null),
        row('No AOE figure', 'town/blank', null, 40),
      ],
      55,
    );
    expect(got.cutoff).toBe(55);
    // up, edge, same, dense, down; the town with no screen figure is not compared.
    expect(got.towns_compared).toBe(5);
    expect(got.sparse_towns_screen).toBe(2); // same, down
    expect(got.sparse_towns_2020).toBe(3); // up, edge, same
    expect(got.flips).toEqual([
      { town: 'town/down', density_screen: 54, density_2020: 56, schools: ['Down School'] },
      { town: 'town/edge', density_screen: 55.14, density_2020: 54.37, schools: ['Edge Middle', 'Edge School'] },
      { town: 'town/up', density_screen: 58.3, density_2020: 36.75, schools: ['Up School'] },
    ]);
    expect(got.schools_flipping).toBe(4);
    expect(got.towns_without_screen_figure).toEqual(['town/blank']);
  });

  it('a town exactly at 55 is not sparse on either side ("fewer than 55")', () => {
    expect(seriesComparison([row('A', 'town/a', 55, 54.99)], 55).flips).toHaveLength(1);
    expect(seriesComparison([row('A', 'town/a', 55, 55)], 55).flips).toHaveLength(0);
  });
});

const GENERATED = join(PATHS.siteGenerated, 'small-sparse.json');

describe.skipIf(!existsSync(GENERATED))("the published table uses AOE's July 1, 2024 figure (real data, after build:data)", () => {
  const data = existsSync(GENERATED) ? JSON.parse(readFileSync(GENERATED, 'utf8')) : null;
  const rows = (data?.schools ?? []).filter((r: { municipality: string | null }) => r.municipality !== null);
  const school = (name: string) => rows.find((r: { name: string }) => r.name === name);

  it("names the screen's figure: AOE's State Board file, July 1, 2024 (Census Vintage 2024)", () => {
    expect(data.screen_population).toEqual({
      series: 'state_estimate',
      year: 2024,
      source: 'warehouse/aoe-sparsity/sbe-2025.yaml',
      document_date: '2025-10-10',
      census_vintage: 2024,
    });
    for (const r of rows) expect(r.population_series).toBe('state_estimate');
  });

  it('Newport Town School: 36.75 on the 2020 count, 58.30 on July 1, 2024, so no longer sparse', () => {
    const r = school('Newport Town School');
    expect(r.density_decennial_2020.toFixed(2)).toBe('36.75');
    expect(r.density.toFixed(2)).toBe('58.30');
    expect([r.population, r.population_decennial_2020]).toEqual([2421, 1526]);
    expect([r.sparse_screen_met, r.sparse_on_2020_count, r.flips_vs_2020]).toEqual([false, true, true]);
  });

  it('Albert Bridge School, West Windsor: 54.37 on the 2020 count, 55.14 on July 1, 2024, so no longer sparse', () => {
    const r = school('Albert Bridge School (West Windsor)');
    expect(r.density_decennial_2020.toFixed(2)).toBe('54.37');
    expect(r.density.toFixed(2)).toBe('55.14');
    expect([r.population, r.population_decennial_2020]).toEqual([1363, 1344]);
    expect([r.sparse_screen_met, r.sparse_on_2020_count, r.flips_vs_2020]).toEqual([false, true, true]);
  });

  it('no other school flips; 99 of 180 school towns are sparse on the 2020 count, 97 on July 1, 2024', () => {
    expect(rows.filter((r: { flips_vs_2020: boolean }) => r.flips_vs_2020).map((r: { name: string }) => r.name).sort()).toEqual([
      'Albert Bridge School (West Windsor)',
      'Newport Town School',
    ]);
    const c = data.series_comparison;
    expect([c.towns_compared, c.sparse_towns_2020, c.sparse_towns_screen]).toEqual([180, 99, 97]);
    expect(c.flips.map((f: { town: string }) => f.town)).toEqual(['town/newport-town', 'town/west-windsor']);
    expect(c.schools_flipping).toBe(2);
  });

  it('names Essex Junction as the one school town left out for want of a 2020 count', () => {
    expect(data.series_comparison.towns_without_2020_count).toEqual(['town/essex-junction']);
  });

  it('only the City of Essex Junction schools have no 2020 count, and they now sit under Essex Junction', () => {
    const none = rows.filter((r: { population_decennial_2020: number | null }) => r.population_decennial_2020 === null);
    expect(none.map((r: { municipality: string }) => r.municipality)).toEqual(Array(5).fill('town/essex-junction'));
  });

  it('every row: the screen is AOE 2024 over Census land, the 2020 column is the 2020 count over the same land', () => {
    for (const r of rows) {
      expect(r.density).toBeCloseTo(r.population / r.land_area_sq_mi, 9);
      expect(r.sparse_screen_met).toBe(r.density < 55);
      if (r.population_decennial_2020 === null) {
        // Essex Junction (city since 2022) has no 2020 count of its own: no 2020 column, no flip.
        expect([r.density_decennial_2020, r.sparse_on_2020_count, r.flips_vs_2020]).toEqual([null, null, false]);
        continue;
      }
      expect(r.density_decennial_2020).toBeCloseTo(r.population_decennial_2020 / r.land_area_sq_mi, 9);
      expect(r.sparse_on_2020_count).toBe(r.density_decennial_2020 < 55);
      expect(r.flips_vs_2020).toBe(r.sparse_screen_met !== r.sparse_on_2020_count);
    }
  });

  it('every school town is in the AOE file (none blank); three village entries carry their whole town', () => {
    expect(data.series_comparison.towns_without_screen_figure).toEqual([]);
    expect(rows.filter((r: { sparse_screen_met: boolean | null }) => r.sparse_screen_met === null)).toEqual([]);
    expect(data.series_comparison.whole_town_figures).toEqual([
      { town: 'town/barton-id', part_of: 'Barton' },
      { town: 'town/bennington-id', part_of: 'Bennington' },
      { town: 'town/bradford-id', part_of: 'Bradford' },
    ]);
  });

  it('the series list compares all four figures and adds West Windsor to the seven from before', () => {
    expect(data.series_sensitive_towns.map((t: { town: string }) => t.town)).toEqual([
      'town/guilford',
      'town/londonderry',
      'town/newport-town',
      'town/richford',
      'town/wallingford',
      'town/west-windsor',
      'town/westford',
      'town/wilmington',
    ]);
    const ww = data.series_sensitive_towns.find((t: { town: string }) => t.town === 'town/west-windsor');
    expect(ww).toEqual({ town: 'town/west-windsor', screen_density: 55.1, decennial_density: 54.4, acs_density: 44.7, pep_density: 54.8 });
  });
});
