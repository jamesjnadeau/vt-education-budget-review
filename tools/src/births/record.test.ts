import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import { PATHS } from '../paths.ts';
import { validateAgainst } from '../validate/schemas.ts';
import { birthKey, buildBirthsRecord, type BirthsRecord } from './record.ts';

describe('birthKey', () => {
  it('spells a town one way whatever the report does', () => {
    expect(birthKey("BUEL'S GORE")).toBe('buels-gore');
    expect(birthKey('ST. ALBANS CITY')).toBe('st-albans-city');
    expect(birthKey('ISLE LA MOTTE')).toBe('isle-la-motte');
  });
});

describe('buildBirthsRecord', () => {
  const year = (names: [string, number][]) => ({
    towns: names.map(([name, births]) => ({ name, county: 'CHITTENDEN', births })),
    counties: { CHITTENDEN: names.reduce((n, [, b]) => n + b, 0) },
    unplaced: {},
  });

  it('gives a year a town is not listed in as null, never 0', () => {
    const { towns } = buildBirthsRecord(new Map([[2021, year([['ESSEX', 5]])], [2022, year([['ESSEX', 3], ['ESSEX JUNCTION', 0]])]]));
    expect(towns.find((t) => t.key === 'essex-junction')?.births).toEqual({ 2021: null, 2022: 0 });
    expect(towns.find((t) => t.key === 'essex')?.births).toEqual({ 2021: 5, 2022: 3 });
  });

  it('refuses a town that changes county, which would mean a misread row', () => {
    const moved = { ...year([['ESSEX', 5]]), towns: [{ name: 'ESSEX', county: 'ADDISON', births: 5 }] };
    expect(() => buildBirthsRecord(new Map([[2021, year([['ESSEX', 5]])], [2022, moved]]))).toThrow(/ESSEX.*CHITTENDEN.*ADDISON/);
  });
});

describe('the committed record', () => {
  const record = parseYaml(readFileSync(join(PATHS.warehouse, 'births', 'vt-town-births.yaml'), 'utf8')) as BirthsRecord;

  it('fits its schema', () => expect(validateAgainst('births', record)).toEqual([]));

  it('adds up to the State total the reports give in every year', () => {
    const totals = Object.fromEntries(record.years.map((y) => [y, record.towns.reduce((n, t) => n + (t.births[y] ?? 0), 0)]));
    expect(totals).toEqual({
      2009: 6109, 2010: 6224, 2011: 6078, 2012: 6007, 2013: 5972, 2014: 6131, 2015: 5903, 2016: 5756,
      2017: 5655, 2018: 5432, 2019: 5361, 2020: 5127, 2021: 5379, 2022: 5312, 2023: 5062, 2024: 5023,
    });
  });
});
