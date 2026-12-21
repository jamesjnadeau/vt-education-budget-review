import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { SparsityRecord, SparsityTown } from '@vt-budget/model';

import { loadSparsityRecord, SPARSITY_RECORD_PATH } from './aoe/sparsity/record.ts';
import { loadWeighting, weightingPath } from './aoe/weighting/record.ts';
import type { CombinerData } from './combiner-data.ts';
import { DENSITY_FISCAL_YEARS, districtDensities, type DensityCalculator } from './district-density.ts';
import { REPO_ROOT } from './paths.ts';

function town(entity: string, municipality: string, population: Record<string, number>, land: number, water: number, part_of?: string): SparsityTown {
  return {
    entity,
    municipality,
    geographic_area: `${municipality} town`,
    population,
    land_sq_mi: land,
    water_sq_mi: water,
    ...(part_of ? { part_of } : {}),
  };
}

function record(towns: SparsityTown[], years: number[] = [2022, 2023, 2024]): SparsityRecord {
  return {
    schema_version: '1.0',
    source: 'intake/sbe/x.xlsx',
    document_date: '2025-10-10',
    census_vintage: 2024,
    area_measure: 'aland_plus_awater',
    water_source: { file: 'g.txt', sha256: 'x', vintage: '2023 Census Gazetteer, county subdivisions' },
    population_years: years,
    towns,
    not_matched: [],
  };
}

function calculator(
  fiscal_year: number,
  districts: Array<{ entity: string; persons_per_square_mile: number; towns: string[] }>,
): DensityCalculator {
  return {
    fiscal_year,
    status: 'preliminary',
    data_as_of: '2026-12-18',
    population_basis: '2025 census',
    districts: districts.map((d) => ({
      entity: d.entity,
      persons_per_square_mile: d.persons_per_square_mile,
      rows: d.towns.map((t) => ({ town_entity: t })),
    })),
  };
}

const AA = town('town/aa', 'AA', { '2022': 1000, '2023': 1100, '2024': 1200 }, 20, 0);
const BB = town('town/bb', 'BB', { '2022': 500, '2023': 500, '2024': 500 }, 10, 10);
const BB_ID = town('town/bb-id', 'BB', { '2022': 500, '2023': 500, '2024': 500 }, 10, 10, 'BB');

describe('districtDensities', () => {
  it('offers FY2025-FY2028', () => {
    expect(DENSITY_FISCAL_YEARS).toEqual([2025, 2026, 2027, 2028]);
  });

  it('uses the calculator’s own district figure for its year, the sparsity file at fiscal year − 3 otherwise, and nothing when neither has the year', () => {
    const out = districtDensities({
      districts: [
        { entity: 'ud/one', towns: ['town/aa', 'town/bb'] },
        { entity: 'ud/two', towns: ['town/aa'] },
      ],
      sparsity: record([AA, BB]),
      calculators: [calculator(2028, [{ entity: 'ud/one', persons_per_square_mile: 41.2, towns: ['town/aa', 'town/bb', 'town/bb'] }])],
    });
    const one = out.byDistrict['ud/one']!;
    // (1,000 + 500) / (20 + 20) = 37.5; (1,100 + 500) / 40 = 40; (1,200 + 500) / 40 = 42.5.
    expect(one['2025']).toEqual({ density: 37.5, municipalities: 2, villages: [], missing: [] });
    expect(one['2026']?.density).toBe(40);
    expect(one['2027']?.density).toBe(42.5);
    expect(one['2028']).toEqual({ density: 41.2, municipalities: 2, villages: [], missing: [] });
    // No calculator row and no July 1, 2025 in the file: no FY2028 entry, never the 2024 figure.
    const two = out.byDistrict['ud/two']!;
    expect(Object.keys(two)).toEqual(['2025', '2026', '2027']);
    expect(two['2027']?.density).toBe(60);
    // FY2029 is not a year the page offers: no entry and no source.
    expect(one['2029']).toBeUndefined();
    expect(Object.keys(out.sources)).toEqual(['2025', '2026', '2027', '2028']);
  });

  it('a year missing from the record gives no entry and no source', () => {
    const out = districtDensities({
      districts: [{ entity: 'ud/one', towns: ['town/aa'] }],
      sparsity: record([AA], [2022, 2024]),
      calculators: [],
    });
    expect(Object.keys(out.byDistrict['ud/one']!)).toEqual(['2025', '2027']);
    expect(Object.keys(out.sources)).toEqual(['2025', '2027']);
  });

  it('treats a calculator density of 0 as no figure', () => {
    const out = districtDensities({
      districts: [{ entity: 'ud/one', towns: ['town/aa'] }],
      sparsity: record([AA]),
      calculators: [calculator(2028, [{ entity: 'ud/one', persons_per_square_mile: 0, towns: ['town/aa'] }])],
    });
    expect(out.byDistrict['ud/one']!['2028']).toBeUndefined();
    expect(out.sources['2028']).toBeUndefined();
  });

  it('names a town the record lacks and gives no density', () => {
    const out = districtDensities({
      districts: [{ entity: 'ud/one', towns: ['town/aa', 'town/zz'] }],
      sparsity: record([AA]),
      calculators: [],
    });
    expect(out.byDistrict['ud/one']!['2026']).toEqual({ density: null, municipalities: 1, villages: [], missing: ['town/zz'] });
  });

  it('counts a village as its whole town, once, and names it', () => {
    const out = districtDensities({
      districts: [{ entity: 'ud/one', towns: ['town/bb-id', 'town/bb', 'town/aa'] }],
      sparsity: record([AA, BB, BB_ID]),
      calculators: [],
    });
    expect(out.byDistrict['ud/one']!['2026']).toEqual({
      density: 40,
      municipalities: 2,
      villages: [{ village: 'town/bb-id', town: 'BB' }],
      missing: [],
    });
  });

  it('gives a district with no towns no entry', () => {
    const out = districtDensities({ districts: [{ entity: 'ud/empty', towns: [] }], sparsity: record([AA]), calculators: [] });
    expect(out.byDistrict['ud/empty']).toEqual({});
    expect(out.sources).toEqual({});
  });

  it('refuses a sparsity record whose area is not land plus water', () => {
    const land = { ...record([AA]), area_measure: 'aland' } as unknown as SparsityRecord;
    expect(() => districtDensities({ districts: [{ entity: 'ud/one', towns: ['town/aa'] }], sparsity: land, calculators: [] })).toThrow(
      /land plus water|aland_plus_awater/,
    );
  });

  it('names each year’s source', () => {
    const out = districtDensities({
      districts: [{ entity: 'ud/one', towns: ['town/aa'] }],
      sparsity: record([AA]),
      calculators: [calculator(2028, [{ entity: 'ud/one', persons_per_square_mile: 41.2, towns: ['town/aa'] }])],
    });
    expect(out.sources['2026']).toEqual({
      kind: 'sparsity_file',
      fiscal_year: 2026,
      population_year: 2023,
      census_vintage: 2024,
      source: 'Agency of Education, Schools Sparsity and Population Density 2025',
    });
    expect(out.sources['2028']).toEqual({
      kind: 'weighting_calculator',
      fiscal_year: 2028,
      population_basis: '2025 census',
      data_as_of: '2026-12-18',
      source: 'Agency of Education, FY2028 LTWADM calculator (preliminary)',
    });
  });

  describe('real data (AOE sparsity file 2025, FY2028 calculator)', () => {
    const SKIP = 'warehouse/aoe-sparsity/sbe-2025.yaml or warehouse/aoe-weighting/fy2028.yaml is missing';
    // Member towns as the combiner lists them (combiner.json `districts[*].towns`).
    const DISTRICTS = [
      { entity: 'town/milton', towns: ['town/milton'] },
      { entity: 'ud/oxbow-91', towns: ['town/bradford-id', 'town/newbury'] },
      { entity: 'ud/quarry-valley-70', towns: ['town/poultney', 'town/proctor', 'town/west-rutland'] },
      { entity: 'town/alburgh', towns: ['town/alburgh'] },
      { entity: 'ud/blue-mountain-21', towns: ['town/groton', 'town/ryegate', 'town/wells-river'] },
      { entity: 'town/south-hero', towns: ['town/south-hero'] },
      { entity: 'town/ferdinand', towns: ['town/ferdinand'] },
    ];
    const load = (ctx: { skip: (message: string) => never }) => {
      if (!existsSync(SPARSITY_RECORD_PATH) || !existsSync(weightingPath(2028))) ctx.skip(SKIP);
      return districtDensities({ districts: DISTRICTS, sparsity: loadSparsityRecord(), calculators: [loadWeighting(2028)] });
    };
    it('the member towns above are the built combiner.json’s, so the pins below cannot pass on a stale list', (ctx) => {
      const file = join(REPO_ROOT, 'site', 'src', 'generated', 'combiner.json');
      if (!existsSync(file)) ctx.skip('site/src/generated/combiner.json is missing: run `npm run build:data`');
      const built = JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
      expect(DISTRICTS.map((d) => ({ entity: d.entity, towns: built.districts[d.entity]?.towns }))).toEqual(DISTRICTS);
    });

    const byYear = (out: ReturnType<typeof districtDensities>, entity: string) =>
      DENSITY_FISCAL_YEARS.map((fy) => out.byDistrict[entity]?.[String(fy)]?.density ?? null);

    it('Milton: 176.2, 176.7, 177.2 and 174.6 for FY2025-FY2028', (ctx) => {
      expect(byYear(load(ctx), 'town/milton')).toEqual([176.2, 176.7, 177.2, 174.6]);
    });

    it('Oxbow: 55.0, 55.1, 55.3 from the file with Bradford ID counted as Bradford, and 51.6 from the FY2028 calculator with no village', (ctx) => {
      const out = load(ctx);
      expect(byYear(out, 'ud/oxbow-91')).toEqual([55, 55.1, 55.3, 51.6]);
      expect(out.byDistrict['ud/oxbow-91']!['2026']!.villages).toEqual([{ village: 'town/bradford-id', town: 'Bradford' }]);
      expect(out.byDistrict['ud/oxbow-91']!['2028']!.villages).toEqual([]);
    });

    it('Quarry Valley 100.2, 100.0, 100.2, 98.9; Alburgh 45.7, 45.7, 45.7, 45.2', (ctx) => {
      const out = load(ctx);
      expect(byYear(out, 'ud/quarry-valley-70')).toEqual([100.2, 100, 100.2, 98.9]);
      expect(byYear(out, 'town/alburgh')).toEqual([45.7, 45.7, 45.7, 45.2]);
    });

    it('Blue Mountain counts Wells River as Newbury: 28.9 in FY2025-FY2027, 27.2 in FY2028', (ctx) => {
      const out = load(ctx);
      expect(byYear(out, 'ud/blue-mountain-21')).toEqual([28.9, 28.9, 28.9, 27.2]);
      expect(out.byDistrict['ud/blue-mountain-21']!['2026']!.villages).toEqual([{ village: 'town/wells-river', town: 'Newbury' }]);
    });

    it('divides by land plus water: South Hero FY2026 is 37.1, not the land-only 115.5', (ctx) => {
      const out = load(ctx);
      expect(out.byDistrict['town/south-hero']!['2026']!.density).toBe(37.1);
      const sh = loadSparsityRecord()!.towns.find((t) => t.entity === 'town/south-hero')!;
      expect(Math.round((sh.population['2023']! / sh.land_sq_mi) * 10) / 10).toBe(115.5);
    });

    it('Ferdinand has no FY2028 figure (no calculator row; the file has no July 1, 2025), never the 2024 figure', (ctx) => {
      const out = load(ctx);
      expect(Object.keys(out.byDistrict['town/ferdinand']!)).toEqual(['2025', '2026', '2027']);
    });

    it('sources: FY2025-FY2027 the sparsity file at July 1, 2022, 2023 and 2024 (vintage 2024); FY2028 the calculator, 2025 census, data as of 2026-12-18', (ctx) => {
      const { sources } = load(ctx);
      expect(Object.values(sources).map((s) => (s.kind === 'sparsity_file' ? [s.fiscal_year, s.population_year, s.census_vintage] : [s.fiscal_year, s.population_basis, s.data_as_of]))).toEqual([
        [2025, 2022, 2024],
        [2026, 2023, 2024],
        [2027, 2024, 2024],
        [2028, '2025 census', '2026-12-18'],
      ]);
      expect(sources['2028']!.source).toBe('Agency of Education, FY2028 LTWADM calculator (preliminary)');
    });
  });
});
