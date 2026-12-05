import { describe, expect, it } from 'vitest';

import {
  DOL_AREA_ALIASES,
  buildDolTowns,
  mapDolAreas,
  parseQcewSheet,
  type Cell,
  type QcewRecord,
} from './dol.ts';

const HEADER: Cell[] = [
  'publication_date',
  'period_type',
  'yr',
  'qtr',
  'preliminary',
  'area_type',
  'area',
  'ownership',
  'sum_level',
  'industry_code',
  'industry',
  'establishment',
  'month1_employment',
  'month2_employment',
  'month3_employment',
  'average_employment',
  'average_wage',
  'total_wage',
];

function row(
  over: Partial<{
    period: string;
    yr: number;
    qtr: number;
    area: string;
    ownership: string;
    code: number | string;
    est: Cell;
    emp: Cell;
    wage: Cell;
  }> = {},
): Cell[] {
  const o = { period: 'Annual', yr: 2010, qtr: 0, area: 'Plymouth town', ownership: 'Total Covered', code: 10, est: 25, emp: 206, wage: 5421157, ...over };
  return [
    '2026-11-04',
    o.period,
    o.yr,
    o.qtr,
    'N',
    'City/Town',
    o.area,
    o.ownership,
    0,
    o.code,
    'Total, All Industries',
    o.est,
    0,
    0,
    0,
    o.emp,
    26000,
    o.wage,
  ];
}

describe('parseQcewSheet', () => {
  it('keeps annual, all-industries rows and drops quarters and industry detail', () => {
    const recs = parseQcewSheet([
      HEADER,
      row(),
      row({ period: 'Quarter', qtr: 2 }),
      row({ code: 23 }),
      row({ ownership: 'Private', est: 20, emp: 180, wage: 4000000 }),
    ]);
    expect(recs.map((r) => `${r.area}|${r.year}|${r.ownership}`)).toEqual([
      'Plymouth town|2010|Total Covered',
      'Plymouth town|2010|Private',
    ]);
    expect(recs[0]).toMatchObject({ establishments: 25, employment: 206, totalWages: 5421157, gaps: {} });
  });

  it('turns a suppressed cell into a gap with the reason, never a number', () => {
    const recs = parseQcewSheet([
      HEADER,
      row({ emp: '(D)', wage: null, est: '' }),
    ]);
    const r = recs[0] as QcewRecord;
    expect(r.employment).toBeNull();
    expect(r.totalWages).toBeNull();
    expect(r.establishments).toBeNull();
    expect(r.gaps.employment).toMatch(/suppressed.*\(D\)/);
    expect(r.gaps.totalWages).toMatch(/blank/);
    expect(r.gaps.establishments).toMatch(/blank/);
  });

  it('does not turn a withheld cell into 0 (a real 0 stays 0)', () => {
    const recs = parseQcewSheet([HEADER, row({ emp: 0 }), row({ yr: 2011, emp: '*' })]);
    expect(recs[0]?.employment).toBe(0);
    expect(recs[0]?.gaps).toEqual({});
    expect(recs[1]?.employment).toBeNull();
  });

  it('refuses a sheet whose header has moved', () => {
    const bad = [...HEADER];
    bad[15] = 'avg_emp';
    expect(() => parseQcewSheet([bad, row()])).toThrow(/average_employment/);
  });
});

describe('buildDolTowns', () => {
  const areaEntity = new Map<string, string | null>([
    ['Plymouth town', 'town/plymouth'],
    ['Granville town', 'town/granville'],
    ['Unknown or Undefined', null],
  ]);
  const registryTowns = ['town/plymouth', 'town/granville', 'town/glover'];

  const recs = parseQcewSheet([
    HEADER,
    row({ area: 'Plymouth town', yr: 2009, est: 23, emp: 226, wage: 5671524 }),
    row({ area: 'Plymouth town', yr: 2010 }),
    row({ area: 'Plymouth town', yr: 2010, ownership: 'Private', est: 20, emp: 180, wage: 4000000 }),
    row({ area: 'Granville town', yr: 2009, est: 11, emp: 30, wage: 893573 }),
    // Granville has no 2010 row at all
    row({ area: 'Granville town', yr: 2011, est: 12, emp: '(D)', wage: 690705 }),
    row({ area: 'Unknown or Undefined', yr: 2010, est: 100, emp: 900, wage: 1 }),
  ]);

  const out = buildDolTowns(recs, areaEntity, registryTowns, { first: 2009, last: 2011 });

  it('records establishments, employment and wages per town-year, with private alongside', () => {
    const p = out.towns.find((t) => t.entity === 'town/plymouth');
    expect(p?.years['2010']).toMatchObject({
      establishments: 25,
      employment: 206,
      total_wages: 5421157,
      private: { establishments: 20, employment: 180, total_wages: 4000000 },
    });
  });

  it('leaves a town-year with no row out of the record and lists it as missing (a gap, not 0)', () => {
    const g = out.towns.find((t) => t.entity === 'town/granville');
    expect(g?.years['2010']).toBeUndefined();
    expect(g?.missing_years).toEqual([2010]);
  });

  it('carries a suppressed cell as null with its reason', () => {
    const g = out.towns.find((t) => t.entity === 'town/granville');
    expect(g?.years['2011']).toMatchObject({ establishments: 12, employment: null, total_wages: 690705 });
    expect(g?.years['2011']?.gaps?.employment).toMatch(/suppressed/);
  });

  it('a registry town with no DOL row is absent from towns and named in towns_without_rows', () => {
    expect(out.towns.map((t) => t.entity)).not.toContain('town/glover');
    expect(out.towns_without_rows).toEqual(['town/glover']);
  });

  it('reports areas that do not join a registry town instead of dropping them', () => {
    expect(out.unmatched_areas).toEqual(['Unknown or Undefined']);
  });
});

describe('mapDolAreas', () => {
  const byName = new Map<string, string | null>([
    ['Ferrisburgh town', 'town/ferrisburgh'],
    ['Alburgh town', 'town/alburgh'],
    ['Enosburgh town', 'town/enosburgh'],
    ['Plymouth town', 'town/plymouth'],
  ]);

  it('maps the old spellings of the three respelled towns to the registry town', () => {
    expect([...DOL_AREA_ALIASES.keys()].sort()).toEqual(['Alburg town', 'Enosburg town', 'Ferrisburg town']);
    const m = mapDolAreas(['Ferrisburg town', 'Alburg town', 'Enosburg town', 'Plymouth town', 'Nowhere town'], byName);
    expect(m.get('Ferrisburg town')).toBe('town/ferrisburgh');
    expect(m.get('Alburg town')).toBe('town/alburgh');
    expect(m.get('Enosburg town')).toBe('town/enosburgh');
    expect(m.get('Plymouth town')).toBe('town/plymouth');
    expect(m.get('Nowhere town')).toBeNull();
  });
});
