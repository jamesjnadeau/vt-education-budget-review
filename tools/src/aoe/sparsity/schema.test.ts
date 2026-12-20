import { existsSync, readFileSync } from 'node:fs';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { validateAgainst } from '../../validate/schemas.ts';
import { SPARSITY_RECORD_PATH } from './record.ts';

const TOWN = {
  entity: 'town/addison',
  municipality: 'Addison',
  geographic_area: 'Addison town',
  population: { '2023': 1354 },
  land_sq_mi: 41.587,
  water_sq_mi: 7.401,
};

const RECORD = {
  schema_version: '1.0',
  source: 'intake/sbe/2025-10-10-schools-sparsity-pop-density/edu-sbe-schools-sparsity-pop-density-2025.xlsx',
  document_date: '2025-10-10',
  census_vintage: 2024,
  area_measure: 'aland_plus_awater',
  water_source: { file: 'intake/census/fy2023/2023_gaz_cousubs_50.txt', sha256: 'd'.repeat(64), vintage: '2023 Census Gazetteer, county subdivisions' },
  population_years: [2023],
  towns: [TOWN],
  not_matched: [],
};

describe('aoe-sparsity schema', () => {
  it('accepts a well-formed record', () => {
    expect(validateAgainst('aoe-sparsity', RECORD)).toEqual([]);
  });

  it.each([
    ['a negative population', { ...RECORD, towns: [{ ...TOWN, population: { '2023': -1 } }] }],
    ['a fractional population', { ...RECORD, towns: [{ ...TOWN, population: { '2023': 1.5 } }] }],
    ['a zero land area', { ...RECORD, towns: [{ ...TOWN, land_sq_mi: 0 }] }],
    ['a negative water area', { ...RECORD, towns: [{ ...TOWN, water_sq_mi: -0.1 }] }],
    ['an entity outside town/', { ...RECORD, towns: [{ ...TOWN, entity: 'ud/addison' }] }],
    ['an unknown key', { ...RECORD, towns: [{ ...TOWN, density: 32.5 }] }],
    ['no water_source', (({ water_source: _w, ...rest }) => rest)(RECORD)],
    ['another area measure', { ...RECORD, area_measure: 'aland' }],
    ['a year key that is not a year', { ...RECORD, towns: [{ ...TOWN, population: { Y2023: 1354 } }] }],
  ])('rejects %s', (_label, bad) => {
    expect(validateAgainst('aoe-sparsity', bad).length).toBeGreaterThan(0);
  });

  it.skipIf(!existsSync(SPARSITY_RECORD_PATH))('accepts the real record', () => {
    expect(validateAgainst('aoe-sparsity', parseYaml(readFileSync(SPARSITY_RECORD_PATH, 'utf8')))).toEqual([]);
  });
});
