import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { parseGazetteer } from '../../census/gazetteer.ts';
import { isFetched } from '../../lfs.ts';
import { readRegistry } from '../../registry/store.ts';
import { readAllSheetRows } from '../adm/xlsx.ts';
import { censusVintage, joinWater, parseCensusPopEstimates, type JoinedMunicipality } from './parse.ts';
import { buildSparsityRecord, registryTownEntities, SPARSITY_GAZETTEER, SPARSITY_XLSX } from './record.ts';

const HEAD = { source: 'intake/sbe/x/file.xlsx', document_date: '2025-10-10', census_vintage: 2024 };
const WATER = { file: 'intake/census/fy2023/2023_gaz_cousubs_50.txt', sha256: 'a'.repeat(64), vintage: '2023 Census Gazetteer, county subdivisions' };

const muni = (municipality: string, geographic_area: string, pop: number, land: number, water: number): JoinedMunicipality => ({
  municipality,
  geographic_area,
  population: { '2023': pop, '2024': pop + 1 },
  land_sq_mi: land,
  water_sq_mi: water,
});

const ROWS = [
  muni('Addison', 'Addison town', 1354, 41.587, 7.401),
  muni('Barton', 'Barton town', 2800, 44.1, 1.9),
  muni('Newbury', 'Newbury town', 2200, 63.6, 0.6),
  muni("Warren's gore", "Warren's gore", 2, 9.472, 0.834),
];

describe('buildSparsityRecord on fixture rows', () => {
  const rec = buildSparsityRecord(ROWS, HEAD, WATER, [
    'town/addison',
    'town/barton-id',
    'town/orleans-id',
    'town/newbury',
    'town/wells-river',
    'town/warrens-grant',
    'town/underhill-id',
  ]);

  it('keys one entry per registry town found, and gives each village its town’s figures with part_of', () => {
    expect(rec.towns.map((t) => [t.entity, t.municipality, t.part_of ?? null])).toEqual([
      ['town/addison', 'Addison', null],
      ['town/barton-id', 'Barton', 'Barton'],
      ['town/newbury', 'Newbury', null],
      ['town/orleans-id', 'Barton', 'Barton'],
      ['town/wells-river', 'Newbury', 'Newbury'],
    ]);
    const orleans = rec.towns.find((t) => t.entity === 'town/orleans-id')!;
    expect(orleans).toEqual({
      entity: 'town/orleans-id',
      municipality: 'Barton',
      geographic_area: 'Barton town',
      population: { '2023': 2800, '2024': 2801 },
      land_sq_mi: 44.1,
      water_sq_mi: 1.9,
      part_of: 'Barton',
    });
  });

  it('keeps a municipality no registry town matches, with the reason, rather than dropping it', () => {
    expect(rec.not_matched.map((m) => m.municipality)).toEqual(["Warren's gore"]);
    expect(rec.not_matched[0]!.population['2023']).toBe(2);
    expect(rec.not_matched[0]!.reason).toMatch(/Warrens Grant/i);
  });

  it('carries the head: vintage, years from the rows, the land + water measure and the water source', () => {
    expect(rec.schema_version).toBe('1.0');
    expect(rec.census_vintage).toBe(2024);
    expect(rec.population_years).toEqual([2023, 2024]);
    expect(rec.area_measure).toBe('aland_plus_awater');
    expect(rec.water_source).toEqual(WATER);
  });

  it('refuses two towns claiming one municipality', () => {
    const rows = [...ROWS, muni('Essex', 'Essex town', 10000, 38, 1)];
    expect(() => buildSparsityRecord(rows, HEAD, WATER, ['town/essex', 'town/essex-town'])).toThrow(
      /Essex.*town\/essex.*town\/essex-town/,
    );
  });

  it('refuses rows whose population years differ', () => {
    const odd = [...ROWS.slice(0, 1), { ...ROWS[1]!, population: { '2023': 1 } }];
    expect(() => buildSparsityRecord(odd, HEAD, WATER, ['town/addison'])).toThrow(/Barton.*years/);
  });
});

describe.skipIf(!isFetched(SPARSITY_XLSX))('the record built from the real workbook', () => {
  it('holds 258 town entries (6 villages with part_of) and Warren’s gore unmatched: all 256 municipalities', async () => {
    const sheets = await readAllSheetRows(SPARSITY_XLSX);
    const rows = joinWater(parseCensusPopEstimates(sheets), parseGazetteer(readFileSync(SPARSITY_GAZETTEER, 'utf8')));
    const rec = buildSparsityRecord(rows, { ...HEAD, census_vintage: censusVintage(sheets) }, WATER, registryTownEntities(readRegistry()));
    expect(rec.towns).toHaveLength(258);
    expect(rec.towns.filter((t) => t.part_of).map((t) => t.entity).sort()).toEqual([
      'town/barton-id',
      'town/bennington-id',
      'town/bradford-id',
      'town/north-bennington',
      'town/orleans-id',
      'town/wells-river',
    ]);
    expect(rec.not_matched.map((m) => m.municipality)).toEqual(["Warren's gore"]);
    const covered = new Set([...rec.towns.map((t) => t.municipality), ...rec.not_matched.map((m) => m.municipality)]);
    expect(covered.size).toBe(256);
    expect(rec.population_years).toEqual([2020, 2021, 2022, 2023, 2024]);
    expect(rec.census_vintage).toBe(2024);
  });
});
