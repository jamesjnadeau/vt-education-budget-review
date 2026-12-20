import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { parseGazetteer } from '../../census/gazetteer.ts';
import { isFetched } from '../../lfs.ts';
import { readAllSheetRows } from '../adm/xlsx.ts';
import { censusVintage, joinWater, parseCensusPopEstimates, SparsityParseError } from './parse.ts';
import { SPARSITY_GAZETTEER as GAZETTEER, SPARSITY_XLSX } from './record.ts';

const HEADER = [
  'Geographic Area',
  'Municipality',
  'Y2020',
  'Y2021',
  'Y2022',
  'Y2023',
  'Y2024',
  'ALAND_sqm',
  'ALAND_sqmi',
  'Density',
  'SparseArea',
];

const fixtureSheets = (header: unknown[], ...rows: unknown[][]) => [
  { name: 'DataDictionary', rows: [['Table', 'Field Name', 'Description', 'Example']] },
  { name: 'CensusPopEstimates', rows: [header, ...rows] },
];

describe('parseCensusPopEstimates on fixture rows', () => {
  it('finds the year columns by name and rejects a text population, naming the sheet', () => {
    // Columns shuffled: years after the land area, 2021 before 2020.
    const header = ['Geographic Area', 'Municipality', 'ALAND_sqm', 'ALAND_sqmi', 'Y2021', 'Y2020', 'Y2022', 'Y2023', 'Y2024', 'Density', 'SparseArea'];
    const rows = parseCensusPopEstimates(
      fixtureSheets(header, ['Addison town', 'Addison', 107710362, 41.5, 1350, 1353, 1351, 1354, 1351, 32.5, 'Y']),
    );
    expect(rows).toEqual([
      {
        geographic_area: 'Addison town',
        municipality: 'Addison',
        population: { '2020': 1353, '2021': 1350, '2022': 1351, '2023': 1354, '2024': 1351 },
        land_sq_mi: 41.5,
      },
    ]);

    expect(() =>
      parseCensusPopEstimates(fixtureSheets(HEADER, ['Addison town', 'Addison', 1353, 'n/a', 1351, 1354, 1351, 1, 41.5, 32.5, 'Y'])),
    ).toThrow(/CensusPopEstimates.*row 2.*Addison.*Y2021/);
  });

  it('rejects a negative or fractional population and a non-positive land area', () => {
    const row = (pop: unknown, land: unknown) => ['Addison town', 'Addison', pop, 1350, 1351, 1354, 1351, 1, land, 32.5, 'Y'];
    expect(() => parseCensusPopEstimates(fixtureSheets(HEADER, row(-1, 41.5)))).toThrow(SparsityParseError);
    expect(() => parseCensusPopEstimates(fixtureSheets(HEADER, row(1353.5, 41.5)))).toThrow(/Y2020/);
    expect(() => parseCensusPopEstimates(fixtureSheets(HEADER, row(1353, 0)))).toThrow(/ALAND_sqmi/);
    expect(() => parseCensusPopEstimates(fixtureSheets(HEADER, row(1353, null)))).toThrow(/ALAND_sqmi/);
  });

  it('refuses a workbook without the sheet, or with a header it does not expect', () => {
    expect(() => parseCensusPopEstimates([{ name: 'Sheet1', rows: [['School']] }])).toThrow(/Geographic Area/);
    const noLand = HEADER.filter((h) => h !== 'ALAND_sqmi');
    expect(() => parseCensusPopEstimates(fixtureSheets(noLand))).toThrow(/CensusPopEstimates.*ALAND_sqmi/);
    const noYears = HEADER.filter((h) => !h.startsWith('Y'));
    expect(() => parseCensusPopEstimates(fixtureSheets(noYears))).toThrow(/year column/);
  });

  it('refuses a municipality with no Gazetteer row, naming it', () => {
    const rows = [
      { geographic_area: 'Addison town', municipality: 'Addison', population: { '2020': 1 }, land_sq_mi: 41.587 },
      { geographic_area: 'Nowhere town', municipality: 'Nowhere', population: { '2020': 1 }, land_sq_mi: 1 },
    ];
    const gaz = [{ usps: 'VT', geoid: '5000100325', name: 'Addison town', landAreaSqMi: 41.587, waterAreaSqMi: 7.401 }];
    expect(() => joinWater(rows, gaz)).toThrow(/Nowhere town/);
    expect(joinWater(rows.slice(0, 1), gaz)[0]!.water_sq_mi).toBe(7.401);
  });

  it('refuses a municipality whose land differs from the Gazetteer by more than 0.001 sq mi', () => {
    const rows = [{ geographic_area: 'Addison town', municipality: 'Addison', population: { '2020': 1 }, land_sq_mi: 41.6 }];
    const gaz = [{ usps: 'VT', geoid: '5000100325', name: 'Addison town', landAreaSqMi: 41.587, waterAreaSqMi: 7.401 }];
    expect(() => joinWater(rows, gaz)).toThrow(/Addison town.*41\.6.*41\.587/);
  });

  it('reads the Census vintage from the dictionary, and refuses two vintages', () => {
    const dict = (...descriptions: string[]) => [
      {
        name: 'DataDictionary',
        rows: [
          ['Table', 'Field Name', 'Description', 'Example'],
          ...descriptions.map((d, i) => ['CensusPopEstimates', `Y202${i}`, d, '1']),
        ],
      },
    ];
    expect(censusVintage(dict('Vintage 2024 Population Estimates', 'Vintage 2024 Population Estimates'))).toBe(2024);
    expect(() => censusVintage(dict('Vintage 2024 Population Estimates', 'Vintage 2023 Population Estimates'))).toThrow(/2023.*2024|2024.*2023/);
    expect(() => censusVintage(dict('no vintage here'))).toThrow(/Vintage/);
  });
});

describe.skipIf(!isFetched(SPARSITY_XLSX))('the real AOE sparsity workbook', () => {
  it('reads 256 municipalities from CensusPopEstimates: Addison first (1353 in 2020, 41.587 sq mi), Worcester last (960 in 2024)', async () => {
    const rows = parseCensusPopEstimates(await readAllSheetRows(SPARSITY_XLSX));
    expect(rows).toHaveLength(256);
    expect(rows[0]!.municipality).toBe('Addison');
    expect(rows[0]!.geographic_area).toBe('Addison town');
    expect(rows[0]!.population['2020']).toBe(1353);
    expect(rows[0]!.land_sq_mi).toBeCloseTo(41.587, 3);
    expect(rows.at(-1)!.municipality).toBe('Worcester');
    expect(rows.at(-1)!.population['2024']).toBe(960);
    expect(Object.keys(rows[0]!.population)).toEqual(['2020', '2021', '2022', '2023', '2024']);
  });

  it('sums to 648,708 people in 2023 and 648,493 in 2024', async () => {
    const rows = parseCensusPopEstimates(await readAllSheetRows(SPARSITY_XLSX));
    const total = (y: string) => rows.reduce((a, r) => a + (r.population[y] ?? 0), 0);
    expect(total('2023')).toBe(648708);
    expect(total('2024')).toBe(648493);
  });

  it('names Census Vintage 2024 in its dictionary', async () => {
    expect(censusVintage(await readAllSheetRows(SPARSITY_XLSX))).toBe(2024);
  });

  it('joins Census 2023 water area for all 256 by Census name (Addison 7.401 sq mi), and the file’s land equals the Gazetteer’s within 0.001 for all 256', async () => {
    const rows = parseCensusPopEstimates(await readAllSheetRows(SPARSITY_XLSX));
    const gaz = parseGazetteer(readFileSync(GAZETTEER, 'utf8'));
    const joined = joinWater(rows, gaz);
    expect(joined).toHaveLength(256);
    expect(joined[0]!.water_sq_mi).toBe(7.401);
    const land = new Map(gaz.map((g) => [g.name, g.landAreaSqMi]));
    for (const r of joined) expect(Math.abs(r.land_sq_mi - land.get(r.geographic_area)!), r.geographic_area).toBeLessThanOrEqual(0.001);
    expect(joined.every((r) => r.water_sq_mi >= 0)).toBe(true);
  });
});
