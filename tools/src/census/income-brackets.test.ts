import { describe, expect, it } from 'vitest';

import type { RegistryEntity } from '../registry/types.ts';
import type { CensusRows } from './api.ts';
import {
  ACS_INCOME_BRACKETS,
  SF3_INCOME_BRACKETS,
  acsBracketVariables,
  assembleBrackets,
  parseAcsBrackets,
  parseSf3Brackets,
  sf3BracketVariables,
} from './income-brackets.ts';

const town = (slug: string): RegistryEntity =>
  ({
    slug, name: slug, type: 'town', aoe_server_id: null, edfi_id: null, effective_from: null,
    effective_from_basis: 'unknown', effective_to: null, effective_to_basis: 'unknown',
    successor: null, successor_basis: null, supervisory_union: null, operated_by: null,
    reporting_only: false, member_towns: [], grades: [], website: null, latitude: null,
    longitude: null, manual_overrides: [], notes: null,
  }) as RegistryEntity;

const GEO = ['state', 'county', 'county subdivision'];
const row = (name: string, geoid: string, cells: string[]): string[] => [
  name, ...cells, geoid.slice(0, 2), geoid.slice(2, 5), geoid.slice(5),
];

describe('bracket bounds', () => {
  it('are the same 16 brackets for 2000 SF3 and every ACS vintage', () => {
    expect(SF3_INCOME_BRACKETS).toHaveLength(16);
    expect(ACS_INCOME_BRACKETS).toEqual(SF3_INCOME_BRACKETS);
    expect(SF3_INCOME_BRACKETS[0]).toEqual({ lower: 0, upper: 10000 });
    expect(SF3_INCOME_BRACKETS[9]).toEqual({ lower: 50000, upper: 60000 });
    expect(SF3_INCOME_BRACKETS[15]).toEqual({ lower: 200000, upper: null });
  });

  it('are contiguous: each bracket starts where the one before it ends', () => {
    SF3_INCOME_BRACKETS.slice(1).forEach((b, i) => {
      expect(b.lower).toBe(SF3_INCOME_BRACKETS[i]?.upper);
    });
  });

  it('asks for the total and 16 brackets (SF3) or their estimates and margins (ACS), under the 50-variable limit', () => {
    expect(sf3BracketVariables()).toEqual(Array.from({ length: 17 }, (_, i) => `P052${String(i + 1).padStart(3, '0')}`));
    const acs = acsBracketVariables();
    expect(acs).toHaveLength(34);
    expect(acs.slice(0, 4)).toEqual(['B19001_001E', 'B19001_001M', 'B19001_002E', 'B19001_002M']);
    expect(acs.length + 1).toBeLessThanOrEqual(50);
  });
});

describe('parseSf3Brackets', () => {
  // Plymouth 2000, read from the live API.
  const cells = ['249', '19', '10', '28', '17', '15', '13', '14', '16', '8', '27', '31', '25', '20', '2', '2', '2'];
  const table: CensusRows = { header: ['NAME', ...sf3BracketVariables(), ...GEO], rows: [row('Plymouth town, Windsor County, Vermont', '5002756050', cells)] };

  it('reads the total and the 16 brackets', () => {
    const plymouth = parseSf3Brackets(table).get('5002756050');
    expect(plymouth?.total).toBe(249);
    expect(plymouth?.brackets).toEqual([19, 10, 28, 17, 15, 13, 14, 16, 8, 27, 31, 25, 20, 2, 2, 2]);
  });

  it('refuses a row whose brackets do not add up to the total', () => {
    const bad = { ...table, rows: [row('Plymouth town, Windsor County, Vermont', '5002756050', ['250', ...cells.slice(1)])] };
    expect(() => parseSf3Brackets(bad)).toThrow(/add up to 249 but the total is 250/);
  });

  it('does not fall back to a positional read when a column is missing', () => {
    const missing = { header: table.header.filter((h) => h !== 'P052005'), rows: table.rows.map((r) => r.filter((_, i) => i !== 5)) };
    expect(() => parseSf3Brackets(missing)).toThrow(/no P052005 column/);
  });
});

describe('parseAcsBrackets', () => {
  const vars = acsBracketVariables();
  const estimates = [206, 19, 1, 31, 4, 3, 4, 8, 12, 11, 9, 28, 16, 17, 30, 11, 2];
  const moes = [31, 12, 3, 21, 6, 4, 7, 9, 10, 9, 8, 14, 12, 13, 15, 9, 3];
  const cellsOf = (e: Array<string | null>, m: Array<string | null>) => e.flatMap((x, i) => [x as string, m[i] as string]);
  const make = (e: Array<string | null>, m: Array<string | null>): CensusRows => ({
    header: ['NAME', ...vars, ...GEO],
    rows: [row('Granville town, Addison County, Vermont', '5000129575', cellsOf(e, m))],
  });
  const strs = (a: number[]) => a.map(String);

  it('keeps estimate and margin for every bracket and the total', () => {
    const t = parseAcsBrackets(make(strs(estimates), strs(moes)), 2024).get('5000129575');
    expect(t?.total).toEqual({ estimate: 206, moe: 31 });
    expect(t?.brackets).toHaveLength(16);
    expect(t?.brackets[0]).toEqual({ estimate: 19, moe: 12 });
    expect(t?.brackets[15]).toEqual({ estimate: 2, moe: 3 });
  });

  it('turns a sentinel estimate into null with a blank_reason, and its margin into null', () => {
    const e = strs(estimates);
    const m = strs(moes);
    e[3] = '-666666666';
    m[3] = '-222222222';
    const t = parseAcsBrackets(make(e, m), 2024).get('5000129575');
    expect(t?.brackets[2]).toEqual({ estimate: null, moe: null, blank_reason: 'suppressed' });
  });

  it('keeps a real estimate whose margin is a sentinel or null, with moe null', () => {
    const e = strs(estimates);
    const m: Array<string | null> = strs(moes);
    m[2] = '-555555555';
    m[5] = null;
    const t = parseAcsBrackets(make(e, m), 2024).get('5000129575');
    expect(t?.brackets[1]).toEqual({ estimate: 1, moe: null });
    expect(t?.brackets[4]).toEqual({ estimate: 3, moe: null });
  });

  it('reads -888888888 as not_computed', () => {
    const e = strs(estimates);
    e[1] = '-888888888';
    const t = parseAcsBrackets(make(e, strs(moes)), 2024).get('5000129575');
    expect(t?.brackets[0]?.blank_reason).toBe('not_computed');
  });

  it('refuses a number that is neither a count nor a sentinel', () => {
    const e = strs(estimates);
    e[4] = '-12';
    expect(() => parseAcsBrackets(make(e, strs(moes)), 2024)).toThrow(/neither a number nor a known Census sentinel/);
  });

  it('refuses a vintage table that has lost a column', () => {
    const t = make(strs(estimates), strs(moes));
    const header = t.header.filter((h) => h !== 'B19001_009M');
    const rows = t.rows.map((r) => r.filter((_, i) => t.header[i] !== 'B19001_009M'));
    expect(() => parseAcsBrackets({ header, rows }, 2024)).toThrow(/no B19001_009M column/);
  });
});

describe('assembleBrackets', () => {
  const registry = new Map([['town/plymouth', town('town/plymouth')], ['town/ferrisburgh', town('town/ferrisburgh')]]);

  it('joins by registry name across respelled GEOIDs and lists unjoined subdivisions by name', () => {
    const sf3 = new Map([
      ['5002756050', { total: 2, brackets: [2, ...Array(15).fill(0)] as number[] }],
      ['5000126275', { total: 1, brackets: [1, ...Array(15).fill(0)] as number[] }], // Ferrisburg, 2000 spelling
      ['5009999999', { total: 0, brackets: Array(16).fill(0) as number[] }],
    ]);
    const names = new Map([
      ['5002756050', 'Plymouth town, Windsor County, Vermont'],
      ['5000126275', 'Ferrisburg town, Addison County, Vermont'],
      ['5009999999', 'Nowhere town, Windsor County, Vermont'],
    ]);
    const { towns, unjoined } = assembleBrackets({ decennial2000: { towns: sf3, names }, acs: [] }, registry);
    expect(towns.map((t) => t.entity)).toEqual(['town/ferrisburgh', 'town/plymouth']);
    expect(towns[0]?.geoid_by_period['2000']).toBe('5000126275');
    expect(towns[1]?.decennial_2000?.total).toBe(2);
    expect(unjoined).toEqual([{ geoid: '5009999999', name: 'Nowhere town, Windsor County, Vermont', period: '2000' }]);
  });
});
