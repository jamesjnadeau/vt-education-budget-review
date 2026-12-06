import { describe, expect, it } from 'vitest';

import type { RegistryEntity } from '../registry/types.ts';
import type { CensusRows } from './api.ts';
import {
  DECENNIAL_CODES,
  assembleDecennial,
  decennialVariables,
  parseDecennial,
  parseDecennialSf3,
  type DecennialTown,
} from './decennial.ts';

const town = (slug: string, over: Partial<RegistryEntity> = {}): RegistryEntity =>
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
    ...over,
  }) as RegistryEntity;

const registryOf = (...entities: RegistryEntity[]) => new Map(entities.map((e) => [e.slug, e]));

/** One census subdivision's worth of cells, spread over the real 2020 codes. */
interface Spec {
  name: string;
  geoid: string;
  bands: [number, number, number, number, number];
  housing: number;
  seasonal: number;
  total?: number;
}

/**
 * Builds a DHC-shaped table. Each band's people go into the FIRST male cell of
 * the band, so a band boundary slipping by one cell would move people between
 * bands and the test would see it.
 */
function dhcTable(specs: Spec[]): CensusRows {
  const codes = DECENNIAL_CODES[2020];
  const vars = decennialVariables(codes);
  const header = ['NAME', ...vars, 'state', 'county', 'county subdivision'];
  // Offsets (0-based into the 23 male cells 003..025) of the first cell in each band.
  const firstCell = [0, 1, 4, 10, 17];
  const rows = specs.map((s) => {
    const cells = new Map<string, number>();
    const total = s.total ?? s.bands.reduce((a, b) => a + b, 0);
    cells.set(codes.total, total);
    cells.set(codes.housingUnits, s.housing);
    cells.set(codes.seasonalVacant, s.seasonal);
    for (const c of [...codes.maleAge, ...codes.femaleAge]) cells.set(c, 0);
    s.bands.forEach((n, i) => cells.set(codes.maleAge[firstCell[i] as number] as string, n));
    return [
      `${s.name}, ${s.geoid.slice(2, 5) === '027' ? 'Windsor' : 'Some'} County, Vermont`,
      ...vars.map((v) => String(cells.get(v) ?? 0)),
      s.geoid.slice(0, 2),
      s.geoid.slice(2, 5),
      s.geoid.slice(5),
    ];
  });
  return { header, rows };
}

const PLYMOUTH: Spec = {
  name: 'Plymouth town',
  geoid: '5002756050',
  bands: [26, 86, 81, 272, 176],
  housing: 829,
  seasonal: 491,
};
const ANDOVER: Spec = {
  name: 'Andover town',
  geoid: '5002701850',
  bands: [10, 40, 60, 200, 90],
  housing: 400,
  seasonal: 120,
};
const WARRENS_GORE: Spec = {
  name: "Warren's gore",
  geoid: '5000982750',
  bands: [0, 0, 0, 0, 0],
  housing: 0,
  seasonal: 0,
};

describe('the variable codes', () => {
  it('uses the seasonal row that moves between censuses', () => {
    expect(DECENNIAL_CODES[2000].seasonalVacant).toBe('H005005');
    expect(DECENNIAL_CODES[2010].seasonalVacant).toBe('H005006');
    expect(DECENNIAL_CODES[2020].seasonalVacant).toBe('H5_006N');
  });

  it('asks for NAME plus at most 49 variables, so one request covers a census', () => {
    for (const year of [2000, 2010, 2020] as const) {
      expect(decennialVariables(DECENNIAL_CODES[year]).length).toBeLessThanOrEqual(49);
    }
  });

  it('names the 23 male and 23 female age cells, 003-025 and 027-049', () => {
    expect(DECENNIAL_CODES[2000].maleAge[0]).toBe('P012003');
    expect(DECENNIAL_CODES[2000].maleAge[22]).toBe('P012025');
    expect(DECENNIAL_CODES[2000].femaleAge[0]).toBe('P012027');
    expect(DECENNIAL_CODES[2000].femaleAge[22]).toBe('P012049');
    expect(DECENNIAL_CODES[2020].maleAge[0]).toBe('P12_003N');
    expect(DECENNIAL_CODES[2020].femaleAge[22]).toBe('P12_049N');
  });
});

describe('parseDecennial', () => {
  it('parses Plymouth 2020: total 641, bands that add up to it, housing and seasonal homes', () => {
    const towns = parseDecennial(dhcTable([PLYMOUTH, ANDOVER, WARRENS_GORE]), 2020, DECENNIAL_CODES[2020]);
    const plymouth = towns.get('5002756050') as DecennialTown;
    expect(plymouth.total).toBe(641);
    expect(plymouth.age).toEqual({ under5: 26, a5_17: 86, a18_34: 81, a35_64: 272, a65plus: 176 });
    const a = plymouth.age;
    expect(a.under5 + a.a5_17 + a.a18_34 + a.a35_64 + a.a65plus).toBe(plymouth.total);
    expect(plymouth.housing_units).toBe(829);
    expect(plymouth.seasonal_vacant).toBe(491);
  });

  it('parses a second town and a gore with no residents', () => {
    const towns = parseDecennial(dhcTable([PLYMOUTH, ANDOVER, WARRENS_GORE]), 2020, DECENNIAL_CODES[2020]);
    expect(towns.get('5002701850')?.total).toBe(400);
    expect(towns.get('5000982750')?.total).toBe(0);
    expect(towns.size).toBe(3);
  });

  it('puts people on a band boundary in the right band (cells 006|007, 012|013, 019|020)', () => {
    const codes = DECENNIAL_CODES[2020];
    const vars = decennialVariables(codes);
    const header = ['NAME', ...vars, 'state', 'county', 'county subdivision'];
    const oneHot = (cell: string) => {
      const row = vars.map((v) => (v === cell || v === codes.total ? '1' : '0'));
      return { header, rows: [['X town, A County, Vermont', ...row, '50', '027', '00001']] };
    };
    const bandOf = (cell: string) => {
      const t = parseDecennial(oneHot(cell), 2020, codes).get('5002700001') as DecennialTown;
      return Object.entries(t.age).find(([, n]) => n === 1)?.[0];
    };
    expect(bandOf('P12_003N')).toBe('under5');
    expect(bandOf('P12_006N')).toBe('a5_17'); // 15-17
    expect(bandOf('P12_007N')).toBe('a18_34'); // 18-19
    expect(bandOf('P12_012N')).toBe('a18_34'); // 30-34
    expect(bandOf('P12_013N')).toBe('a35_64'); // 35-39
    expect(bandOf('P12_019N')).toBe('a35_64'); // 62-64
    expect(bandOf('P12_020N')).toBe('a65plus'); // 65-66
    expect(bandOf('P12_027N')).toBe('under5'); // female under 5
    expect(bandOf('P12_030N')).toBe('a5_17');
    expect(bandOf('P12_031N')).toBe('a18_34');
    expect(bandOf('P12_037N')).toBe('a35_64');
    expect(bandOf('P12_043N')).toBe('a35_64');
    expect(bandOf('P12_044N')).toBe('a65plus');
    expect(bandOf('P12_049N')).toBe('a65plus');
  });

  it('refuses a row whose age bands do not add up to its total', () => {
    const bad = dhcTable([{ ...PLYMOUTH, total: 640 }]);
    expect(() => parseDecennial(bad, 2020, DECENNIAL_CODES[2020])).toThrow(/641.*640|640.*641/);
  });

  it('refuses a table missing a requested column rather than reading by position', () => {
    const table = dhcTable([PLYMOUTH]);
    const at = table.header.indexOf('H5_006N');
    const header = table.header.filter((_, i) => i !== at);
    const rows = table.rows.map((r) => r.filter((_, i) => i !== at));
    expect(() => parseDecennial({ header, rows }, 2020, DECENNIAL_CODES[2020])).toThrow(/H5_006N/);
  });
});

describe('parseDecennialSf3 (2000 income and poverty)', () => {
  it('reads median household income, poverty universe and people below poverty', () => {
    const rows: CensusRows = {
      header: ['NAME', 'P053001', 'P087001', 'P087002', 'state', 'county', 'county subdivision'],
      rows: [
        ['Plymouth town, Windsor County, Vermont', '43438', '560', '30', '50', '027', '56050'],
        ["Warren's gore, Essex County, Vermont", '0', '0', '0', '50', '009', '82750'],
      ],
    };
    const sf3 = parseDecennialSf3(rows);
    expect(sf3.get('5002756050')).toEqual({
      median_hh_income: 43438,
      poverty_universe: 560,
      below_poverty: 30,
    });
    // A median of 0 in a place with no households is no median at all.
    expect(sf3.get('5000982750')).toEqual({ poverty_universe: 0, below_poverty: 0 });
  });
});

describe('assembleDecennial', () => {
  const registry = registryOf(
    town('town/plymouth'),
    town('town/andover'),
    town('town/warrens-grant'),
    town('town/ferrisburgh'),
    town('town/alburgh'),
    town('town/enosburgh'),
  );

  it('joins by registry, keeps one row per town across years, and carries 2000 SF3 into 2000', () => {
    const y2000 = parseDecennial(dhcTable([PLYMOUTH]), 2000, DECENNIAL_CODES[2020]);
    const y2020 = parseDecennial(dhcTable([PLYMOUTH]), 2020, DECENNIAL_CODES[2020]);
    const out = assembleDecennial(
      [
        { year: 2000, towns: y2000, names: new Map([['5002756050', 'Plymouth town, Windsor County, Vermont']]) },
        { year: 2020, towns: y2020, names: new Map([['5002756050', 'Plymouth town, Windsor County, Vermont']]) },
      ],
      new Map([['5002756050', { median_hh_income: 43438, poverty_universe: 560, below_poverty: 30 }]]),
      registry,
    );
    expect(out.towns).toHaveLength(1);
    const p = out.towns[0];
    expect(p?.entity).toBe('town/plymouth');
    expect(p?.geoid).toBe('5002756050');
    expect(Object.keys(p?.years ?? {})).toEqual(['2000', '2020']);
    expect(p?.years['2000']?.median_hh_income).toBe(43438);
    expect(p?.years['2020']?.median_hh_income).toBeUndefined();
    expect(out.unjoined).toEqual([]);
  });

  it('lists a subdivision with no registry town by name, with its year, and drops nothing silently', () => {
    const table = dhcTable([PLYMOUTH, WARRENS_GORE, { ...ANDOVER, name: 'Nowhere town', geoid: '5002799999' }]);
    const names = new Map(table.rows.map((r) => [`${r[r.length - 3]}${r[r.length - 2]}${r[r.length - 1]}`, r[0] as string]));
    const out = assembleDecennial(
      [{ year: 2020, towns: parseDecennial(table, 2020, DECENNIAL_CODES[2020]), names }],
      new Map(),
      registryOf(town('town/plymouth'), town('town/warrens-grant')),
    );
    // Census "Warren's gore" against the registry's "warrens-grant" is the one
    // substantive name difference gazetteer.ts leaves for a human; it stays here
    // too, by name, rather than being guessed or dropped.
    expect(out.unjoined).toEqual([
      { geoid: '5000982750', name: "Warren's gore, Some County, Vermont", year: 2020 },
      { geoid: '5002799999', name: 'Nowhere town, Windsor County, Vermont', year: 2020 },
    ]);
    expect(out.towns.map((t) => t.entity)).toEqual(['town/plymouth']);
  });

  it('follows a respelled town across censuses: Ferrisburg 2000, Alburg and Enosburg 2010', () => {
    const f = { ...ANDOVER, bands: [1, 1, 1, 1, 1] as Spec['bands'] };
    const t = (spec: Spec, year: 2000 | 2010 | 2020) => {
      const table = dhcTable([spec]);
      const names = new Map([[spec.geoid, `${spec.name}, Some County, Vermont`]]);
      return { year, towns: parseDecennial(table, year, DECENNIAL_CODES[2020]), names };
    };
    const out = assembleDecennial(
      [
        t({ ...f, name: 'Ferrisburg town', geoid: '5000126275' }, 2000),
        t({ ...f, name: 'Ferrisburgh town', geoid: '5000126300' }, 2010),
        t({ ...f, name: 'Ferrisburgh town', geoid: '5000126300' }, 2020),
        t({ ...f, name: 'Alburg town', geoid: '5001300700' }, 2010),
        t({ ...f, name: 'Alburgh town', geoid: '5001300860' }, 2020),
        t({ ...f, name: 'Enosburg town', geoid: '5001123875' }, 2010),
        t({ ...f, name: 'Enosburgh town', geoid: '5001124050' }, 2020),
      ],
      new Map(),
      registry,
    );
    expect(out.unjoined).toEqual([]);
    const byEntity = new Map(out.towns.map((x) => [x.entity, x]));
    expect(Object.keys(byEntity.get('town/ferrisburgh')?.years ?? {})).toEqual(['2000', '2010', '2020']);
    expect(Object.keys(byEntity.get('town/alburgh')?.years ?? {})).toEqual(['2010', '2020']);
    expect(Object.keys(byEntity.get('town/enosburgh')?.years ?? {})).toEqual(['2010', '2020']);
    // One row per town, whichever spelling the year used; the geoid recorded per year.
    expect(out.towns).toHaveLength(3);
    expect(byEntity.get('town/ferrisburgh')?.geoid).toBe('5000126300');
    expect(byEntity.get('town/ferrisburgh')?.geoid_by_year).toEqual({
      '2000': '5000126275',
      '2010': '5000126300',
      '2020': '5000126300',
    });
    expect(byEntity.get('town/alburgh')?.geoid_by_year).toEqual({
      '2010': '5001300700',
      '2020': '5001300860',
    });
  });
});
