import { describe, expect, it } from 'vitest';

import type { RegistryEntity } from '../registry/types.ts';
import type { CensusRows } from './api.ts';
import { ACS_MEASURES, acsVariables, assembleAcs, parseAcs, type AcsVintageInput } from './acs.ts';

const town = (slug: string): RegistryEntity =>
  ({
    slug,
    name: slug,
    type: 'town',
    aoe_server_id: null,
    edfi_id: null,
    effective_from: null,
    effective_from_basis: 'unknown',
    effective_to: null,
    effective_to_basis: 'unknown',
    successor: null,
    successor_basis: null,
    supervisory_union: null,
    operated_by: null,
    reporting_only: false,
    member_towns: [],
    grades: [],
    website: null,
    latitude: null,
    longitude: null,
    manual_overrides: [],
    notes: null,
  }) as RegistryEntity;

type Cells = Partial<Record<string, string | null>>;

const GEO = ['state', 'county', 'county subdivision'];

/** A table in the API's shape, with only the named variables as columns. */
function table(rows: Array<{ name: string; geoid: string; cells: Cells }>, vars: string[]): CensusRows {
  return {
    header: ['NAME', ...vars, ...GEO],
    rows: rows.map((r) => [
      r.name,
      ...vars.map((v) => (v in r.cells ? (r.cells[v] as string) : '0')),
      r.geoid.slice(0, 2),
      r.geoid.slice(2, 5),
      r.geoid.slice(5),
    ]),
  };
}

const ALL_VARS = acsVariables(2023);

/** Plymouth, vintage 2023, read from the live API: 528 +/-117 and so on. */
const PLYMOUTH: Cells = {
  B01003_001E: '528', B01003_001M: '117',
  B19013_001E: '82500', B19013_001M: '23517',
  B17001_001E: '528', B17001_001M: '117',
  B17001_002E: '21', B17001_002M: '15',
  B19083_001E: '0.3185', B19083_001M: '0.0465',
  B25004_006E: '576', B25004_006M: '72',
  B25001_001E: '823', B25001_001M: '69',
};
const PLYMOUTH_ROW = { name: 'Plymouth town, Windsor County, Vermont', geoid: '5002756050', cells: PLYMOUTH };

const one = (cells: Cells, vars = ALL_VARS) =>
  parseAcs(table([{ ...PLYMOUTH_ROW, cells: { ...PLYMOUTH, ...cells } }], vars), 2023).get('5002756050');

describe('the variable list', () => {
  it('asks for an estimate and a margin for every measure, within the 50-variable limit', () => {
    expect(ALL_VARS).toContain('B01003_001E');
    expect(ALL_VARS).toContain('B01003_001M');
    expect(ALL_VARS).toContain('B25004_006E');
    expect(ALL_VARS).toContain('B25004_006M');
    expect(ALL_VARS.length).toBeLessThanOrEqual(49);
    expect(ACS_MEASURES).toEqual([
      'population', 'median_hh_income', 'poverty_universe', 'below_poverty',
      'gini', 'seasonal_vacant', 'housing_units',
    ]);
  });

  it('leaves the Gini index out of vintage 2009, which does not publish it', () => {
    expect(acsVariables(2009).some((v) => v.startsWith('B19083'))).toBe(false);
    expect(acsVariables(2010).some((v) => v.startsWith('B19083'))).toBe(true);
  });
});

describe('parseAcs', () => {
  it('keeps a normal row: both the estimate and the margin of error, as numbers', () => {
    const p = one({});
    expect(p?.population).toEqual({ estimate: 528, moe: 117 });
    expect(p?.median_hh_income).toEqual({ estimate: 82500, moe: 23517 });
    expect(p?.poverty_universe).toEqual({ estimate: 528, moe: 117 });
    expect(p?.below_poverty).toEqual({ estimate: 21, moe: 15 });
    expect(p?.gini).toEqual({ estimate: 0.3185, moe: 0.0465 });
    expect(p?.seasonal_vacant).toEqual({ estimate: 576, moe: 72 });
    expect(p?.housing_units).toEqual({ estimate: 823, moe: 69 });
  });

  it.each([
    ['-666666666', 'suppressed'],
    ['-999999999', 'suppressed'],
    ['-888888888', 'not_computed'],
    ['-222222222', 'suppressed'],
  ])('turns the sentinel %s in an estimate into null with a blank_reason, never a number', (sentinel, reason) => {
    const p = one({ B19013_001E: sentinel, B19013_001M: sentinel });
    expect(p?.median_hh_income).toEqual({ estimate: null, moe: null, blank_reason: reason });
    // The other measures of the same town are untouched.
    expect(p?.population).toEqual({ estimate: 528, moe: 117 });
  });

  it('treats the pair Census actually sends (-666666666 estimate, -222222222 margin) as one blank', () => {
    const p = one({ B19013_001E: '-666666666', B19013_001M: '-222222222' });
    expect(p?.median_hh_income).toEqual({ estimate: null, moe: null, blank_reason: 'suppressed' });
  });

  it('turns a JSON null estimate into a blank with a reason', () => {
    const p = one({ B19013_001E: null, B19013_001M: null });
    expect(p?.median_hh_income.estimate).toBeNull();
    expect(p?.median_hh_income.moe).toBeNull();
    expect(p?.median_hh_income.blank_reason).toBeDefined();
  });

  it.each(['-222222222', '-555555555', '-333333333', null])(
    'keeps a real estimate when its margin is %s, and sets the margin to null',
    (marginCell) => {
      const p = one({ B19013_001E: '58750', B19013_001M: marginCell });
      expect(p?.median_hh_income).toEqual({ estimate: 58750, moe: null });
      expect('blank_reason' in (p?.median_hh_income ?? {})).toBe(false);
    },
  );

  it('recognises a sentinel written as a float, as the Gini index is (-666666666.000)', () => {
    const p = one({ B19083_001E: '-666666666.000', B19083_001M: '-222222222.000' });
    expect(p?.gini).toEqual({ estimate: null, moe: null, blank_reason: 'suppressed' });
    const q = one({ B19083_001E: '0.4035', B19083_001M: '-555555555.0000' });
    expect(q?.gini).toEqual({ estimate: 0.4035, moe: null });
  });

  it('keeps a true zero as zero (no seasonal homes is not a missing count)', () => {
    const p = one({ B25004_006E: '0', B25004_006M: '12' });
    expect(p?.seasonal_vacant).toEqual({ estimate: 0, moe: 12 });
  });

  it('records a measure whose column is absent from the vintage as not_computed', () => {
    const vars2009 = acsVariables(2009);
    const t = table([{ ...PLYMOUTH_ROW, cells: PLYMOUTH }], vars2009);
    const p = parseAcs(t, 2009).get('5002756050');
    expect(p?.gini).toEqual({ estimate: null, moe: null, blank_reason: 'not_computed' });
    expect(p?.population.estimate).toBe(528);
  });

  it('refuses a missing column for a measure the vintage does publish, rather than guessing', () => {
    const vars = ALL_VARS.filter((v) => v !== 'B25004_006E');
    const t = table([PLYMOUTH_ROW], vars);
    expect(() => parseAcs(t, 2023)).toThrow(/B25004_006E/);
  });

  it('refuses a non-numeric estimate that is not a known sentinel', () => {
    expect(() => one({ B01003_001E: 'abc' })).toThrow(/B01003_001E/);
  });
});

describe('assembleAcs', () => {
  const registry = new Map(
    ['town/plymouth', 'town/alburgh', 'town/enosburgh', 'town/essex-junction'].map((s) => [s, town(s)]),
  );

  const vintage = (
    year: number,
    rows: Array<{ name: string; geoid: string }>,
  ): AcsVintageInput => {
    const t = table(rows.map((r) => ({ ...r, cells: PLYMOUTH })), acsVariables(year));
    const names = new Map(rows.map((r) => [r.geoid, r.name]));
    return { vintage: year, towns: parseAcs(t, year), names };
  };

  it('has one row per town with one entry per vintage, and records where the geoid changed', () => {
    const out = assembleAcs(
      [
        vintage(2011, [
          { name: 'Plymouth town, Windsor County, Vermont', geoid: '5002756050' },
          { name: 'Alburg town, Grand Isle County, Vermont', geoid: '5001300700' },
          { name: 'Enosburg town, Franklin County, Vermont', geoid: '5001123875' },
        ]),
        vintage(2013, [
          { name: 'Plymouth town, Windsor County, Vermont', geoid: '5002756050' },
          { name: 'Alburgh town, Grand Isle County, Vermont', geoid: '5001300860' },
          { name: 'Enosburgh town, Franklin County, Vermont', geoid: '5001124050' },
        ]),
      ],
      registry,
    );
    expect(out.unjoined).toEqual([]);
    const byEntity = new Map(out.towns.map((t) => [t.entity, t]));
    expect(Object.keys(byEntity.get('town/alburgh')?.vintages ?? {})).toEqual(['2011', '2013']);
    expect(Object.keys(byEntity.get('town/enosburgh')?.vintages ?? {})).toEqual(['2011', '2013']);
    expect(byEntity.get('town/alburgh')?.geoid).toBe('5001300860');
    expect(byEntity.get('town/alburgh')?.geoid_by_vintage).toEqual({ '2011': '5001300700', '2013': '5001300860' });
    expect(byEntity.get('town/plymouth')?.vintages['2013']?.population.estimate).toBe(528);
  });

  it('lists an unjoined subdivision by name and vintage instead of dropping it', () => {
    const out = assembleAcs(
      [vintage(2023, [{ name: "Warren's gore, Essex County, Vermont", geoid: '5000976562' }])],
      registry,
    );
    expect(out.towns).toEqual([]);
    expect(out.unjoined).toEqual([
      { geoid: '5000976562', name: "Warren's gore, Essex County, Vermont", vintage: 2023 },
    ]);
  });

  it('gives Essex Junction city only the vintages that publish it (2023 onward)', () => {
    const out = assembleAcs(
      [
        vintage(2022, [{ name: 'Plymouth town, Windsor County, Vermont', geoid: '5002756050' }]),
        vintage(2023, [
          { name: 'Plymouth town, Windsor County, Vermont', geoid: '5002756050' },
          { name: 'Essex Junction city, Chittenden County, Vermont', geoid: '5000724175' },
        ]),
      ],
      registry,
    );
    const ej = out.towns.find((t) => t.entity === 'town/essex-junction');
    expect(Object.keys(ej?.vintages ?? {})).toEqual(['2023']);
  });
});
