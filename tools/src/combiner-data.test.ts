import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { SparsityRecord, SparsityTown } from '@vt-budget/model';

import type { Fy26Record } from './aoe/weighting/record.ts';
import { admHiddenCounts, buildCombinerData, stateDistrictsByTown, type AdmYear, type CombinerData, type CombinerInputs } from './combiner-data.ts';
import { NOT_LISTED } from './combiner-not-listed.ts';
import { REPO_ROOT } from './paths.ts';

const BANDS = ['prekindergarten', 'kindergarten_through_5', 'grades_6_through_8', 'grades_9_through_12'];

function published(value = 10) {
  return Object.fromEntries(BANDS.map((b) => [b, { value, source: 'aoe' }]));
}

function reg(over: Record<string, unknown>) {
  return {
    name: String(over['slug']),
    supervisory_union: null,
    operated_by: null,
    reporting_only: false,
    effective_to: null,
    member_towns: [],
    ...over,
  } as unknown as CombinerInputs['registry'][number];
}

function fixture(): CombinerInputs {
  return {
    registry: [
      reg({ slug: 'su/one', type: 'su', name: 'One Supervisory Union' }),
      reg({ slug: 'ud/alpha', type: 'ud', name: 'Alpha USD', supervisory_union: 'su/one', member_towns: ['town/aa', 'town/bb'] }),
      reg({ slug: 'ud/beta', type: 'ud', name: 'Beta USD', supervisory_union: 'su/one', member_towns: ['town/bb', 'town/cc'] }),
      reg({ slug: 'town/aa', type: 'town', name: 'AA', supervisory_union: 'su/one', operated_by: 'ud/alpha' }),
      reg({ slug: 'town/bb', type: 'town', name: 'BB', supervisory_union: 'su/one', operated_by: 'ud/alpha' }),
      reg({ slug: 'town/cc', type: 'town', name: 'Mt. CC', supervisory_union: 'su/one', operated_by: 'ud/beta' }),
      reg({ slug: 'town/solo', type: 'town', name: 'SOLO', supervisory_union: 'su/one' }),
    ],
    resolved: {
      entities: {
        'ud/alpha': { '2024': published(), '2025': published() },
        'ud/beta': {
          '2024': published(),
          '2025': { ...published(), grades_6_through_8: { value: null, source: 'withheld', range: { low: 5, low_exclusive: true, high: null } } },
        },
        'town/solo': { '2024': published(), '2025': published() },
      },
      spending: {
        'ud/alpha': { '2026': { value: 1000 } },
        'ud/beta': { '2026': { value: 2000 } },
      },
      act84: { 'ud/alpha': { value: 7 } },
      labels: {},
    },
    groupings: [{ number: 1, name: 'Group 1', members: ['ud/alpha', 'ud/beta'] }],
    taxRates: [
      { town: 'AA', cla: 0.9, homestead_rate: 1.5 },
      { town: 'Mount CC', cla: 1.1, homestead_rate: 1.6 },
    ],
    edspendTowns: [{ entity: 'town/aa', homestead_rate: 1.5, union_districts: [{ entity: 'ud/alpha' }] }],
  };
}

describe('buildCombinerData', () => {
  it('has no blockers for a district with spending and published bands', () => {
    const d = buildCombinerData(fixture());
    expect(d.fiscal_year).toBe(2026);
    expect(d.districts['ud/alpha']!.blockers).toEqual([]);
    expect(d.districts['ud/alpha']!.spending).toBe(1000);
    expect(d.districts['ud/alpha']!.act84_decrease).toBe(7);
    expect(d.districts['ud/alpha']!.towns).toEqual(['town/aa', 'town/bb']);
    expect(d.districts['ud/alpha']!.su).toBe('su/one');
  });

  it('names a withheld band and year as a blocker but keeps the bands', () => {
    const d = buildCombinerData(fixture()).districts['ud/beta']!;
    expect(d.blockers).toHaveLength(1);
    expect(d.blockers[0]).toMatch(/grades 6 through 8/i);
    expect(d.blockers[0]).toMatch(/2025/);
    expect(d.blockers[0]).toMatch(/withheld/i);
    expect(d.adm_years).not.toBeNull();
    expect(d.adm_years!.find((y) => y.year === 2025)!.bands['grades_6_through_8']!.range!.low).toBe(5);
  });

  it('blocks a district with no spending, and one with no grade counts', () => {
    const d = buildCombinerData(fixture());
    expect(d.districts['town/solo']!.blockers).toEqual(['No published education spending.']);
    expect(d.districts['town/solo']!.spending).toBeNull();
    const f = fixture();
    delete (f.resolved.entities as Record<string, unknown>)['ud/alpha'];
    const a = buildCombinerData(f).districts['ud/alpha']!;
    expect(a.adm_years).toBeNull();
    expect(a.blockers.join(' ')).toMatch(/average daily membership/i);
  });

  it('lists a town in every district that serves it', () => {
    const d = buildCombinerData(fixture());
    expect(d.towns['town/bb']!.districts).toEqual(['ud/alpha', 'ud/beta']);
    expect(d.towns['town/aa']!.districts).toEqual(['ud/alpha']);
    expect(d.towns['town/solo']!.districts).toEqual(['town/solo']);
    expect(d.sus['su/one']!.districts).toEqual(['town/solo', 'ud/alpha', 'ud/beta']);
  });

  it('matches CLA by normalised name and gives null when there is none', () => {
    const d = buildCombinerData(fixture());
    expect(d.towns['town/aa']!.cla).toBe(0.9);
    expect(d.towns['town/aa']!.published_homestead_rate).toBe(1.5);
    expect(d.towns['town/cc']!.cla).toBe(1.1);
    expect(d.towns['town/bb']!.cla).toBeNull();
    expect(d.towns['town/bb']!.cla_source).toBeNull();
    expect(d.towns['town/aa']!.cla_source).toMatch(/Tax Department/);
  });

  it('takes the published homestead rate from the Tax table row, not EdSpend', () => {
    const f = fixture();
    const d = buildCombinerData({ ...f, edspendTowns: [{ entity: 'town/aa', homestead_rate: 1.6, union_districts: [{ entity: 'ud/alpha' }] }] });
    expect(d.towns['town/aa']!.published_homestead_rate).toBe(1.5);
    expect(d.towns['town/cc']!.published_homestead_rate).toBe(1.6);
  });

  it('finds Underhill Town’s rate under the one "Underhill" row and uses that row’s CLA', () => {
    const f = fixture();
    const d = buildCombinerData({
      ...f,
      registry: f.registry.map((e) => (e.slug === 'town/bb' ? { ...e, name: 'Underhill Town' } : e)),
      taxRates: [...f.taxRates, { town: 'Underhill', cla: 0.95, homestead_rate: 1.1423 }],
    });
    expect(d.towns['town/bb']!.published_homestead_rate).toBe(1.1423);
    expect(d.towns['town/bb']!.cla).toBe(0.95);
    expect(d.towns['town/bb']!.cla_source).toContain('row "Underhill"');
  });

  it('gives a null rate when no Tax row matches, even if EdSpend has one', () => {
    const f = fixture();
    const d = buildCombinerData({ ...f, edspendTowns: [{ entity: 'town/bb', homestead_rate: 1.7, union_districts: [{ entity: 'ud/alpha' }] }] });
    expect(d.towns['town/bb']!.published_homestead_rate).toBeNull();
  });

  it('passes groupings through', () => {
    expect(buildCombinerData(fixture()).groupings).toEqual([
      { number: 1, name: 'Group 1', members: ['ud/alpha', 'ud/beta'] },
    ]);
  });

  it('ignores preliminary years after the fiscal year when finding blockers', () => {
    const f = fixture();
    (f.resolved.entities as Record<string, unknown>)['ud/alpha'] = {
      '2025': published(),
      '2026': published(),
      '2027': { ...published(), prekindergarten: { value: null, source: 'withheld' } },
    };
    expect(buildCombinerData(f).districts['ud/alpha']!.blockers).toEqual([]);
  });

  it('gives a town-run district its own town', () => {
    expect(buildCombinerData(fixture()).districts['town/solo']!.towns).toEqual(['town/solo']);
  });

  it('carries Census land area and both population figures per town, and null where there is none', () => {
    const data = buildCombinerData({
      ...fixture(),
      censusTowns: [
        {
          entity: 'town/aa',
          geoid: '5000100325',
          land_area_sq_mi: 10,
          population: { decennial_2020: 500, pep_july1_2025: 520, acs_5yr: 480 },
          county: 'Addison',
        },
        { entity: 'town/bb', geoid: null, land_area_sq_mi: null, population: {}, county: null },
      ],
    });
    expect(data.towns['town/aa']).toMatchObject({ land_area_sq_mi: 10, population_2020: 500, population_2025: 520, county: 'Addison' });
    expect(data.towns['town/bb']).toMatchObject({ land_area_sq_mi: null, population_2020: null, population_2025: null, county: null });
    expect(data.towns['town/cc']!.land_area_sq_mi).toBeNull();
  });

  describe('the AOE sparsity record (plan 2026-12-19-combiner-rate-today, P1)', () => {
    const town = (entity: string, municipality: string, p2023: number, land: number, water: number, part_of?: string): SparsityTown => ({
      entity,
      municipality,
      geographic_area: `${municipality} town`,
      population: { '2022': p2023 - 5, '2023': p2023, '2024': p2023 + 5 },
      land_sq_mi: land,
      water_sq_mi: water,
      ...(part_of ? { part_of } : {}),
    });
    const record = (over: Partial<SparsityRecord> = {}): SparsityRecord => ({
      schema_version: '1.0',
      source: 'intake/sbe/x/edu-sbe-schools-sparsity-pop-density-2025.xlsx',
      document_date: '2025-10-10',
      census_vintage: 2024,
      area_measure: 'aland_plus_awater',
      water_source: { file: 'intake/census/fy2023/2023_gaz_cousubs_50.txt', sha256: 'x', vintage: '2023 Census Gazetteer, county subdivisions' },
      population_years: [2022, 2023, 2024],
      towns: [
        town('town/aa', 'AA', 500, 10, 2),
        town('town/bb', 'BB', 300, 20, 0),
        // A village: it carries its whole town's figures.
        town('town/cc', 'Big Town', 900, 30, 1.5, 'Big Town'),
      ],
      not_matched: [],
      ...over,
    });

    it('gives each town its July 1, 2023 estimate, land area and water area from the sparsity record, and a village its town’s figures', () => {
      const data = buildCombinerData({ ...fixture(), sparsity: record() });
      expect(data.towns['town/aa']).toMatchObject({
        state_population: 500,
        state_land_sq_mi: 10,
        state_water_sq_mi: 2,
        state_municipality: 'AA',
        state_part_of: null,
      });
      expect(data.towns['town/cc']).toMatchObject({
        state_population: 900,
        state_land_sq_mi: 30,
        state_water_sq_mi: 1.5,
        state_municipality: 'Big Town',
        state_part_of: 'Big Town',
      });
    });

    it('sets state_density to 2023 for FY2026, vintage 2024, area land plus water', () => {
      expect(buildCombinerData({ ...fixture(), sparsity: record() }).state_density).toEqual({
        population_year: 2023,
        census_vintage: 2024,
        source: 'Agency of Education, Schools Sparsity and Population Density 2025',
        area: 'land_plus_water',
        water_source: '2023 Census Gazetteer, county subdivisions',
      });
    });

    it('leaves the state fields null for a town the record lacks', () => {
      const data = buildCombinerData({ ...fixture(), sparsity: record() });
      expect(data.towns['town/solo']).toMatchObject({
        state_population: null,
        state_land_sq_mi: null,
        state_water_sq_mi: null,
        state_municipality: null,
        state_part_of: null,
      });
    });

    it('takes no other year: a record without July 1, 2023 gives every town null and no state_density', () => {
      const data = buildCombinerData({ ...fixture(), sparsity: record({ population_years: [2022, 2024] }) });
      expect(data.state_density).toBeUndefined();
      expect(data.towns['town/aa']).toMatchObject({ state_population: null, state_land_sq_mi: null, state_municipality: null });
    });

    it('without a record, no state_density and every state field null', () => {
      const data = buildCombinerData(fixture());
      expect(data.state_density).toBeUndefined();
      expect(data.towns['town/aa']!.state_population).toBeNull();
    });

    describe('each district’s State density per fiscal year (plan 2026-12-21-model-aoe-density, P1)', () => {
      const calculator = {
        fiscal_year: 2028,
        status: 'preliminary',
        data_as_of: '2026-12-18',
        population_basis: '2025 census',
        districts: [{ entity: 'ud/alpha', persons_per_square_mile: 27.4, rows: [{ town_entity: 'town/aa' }, { town_entity: 'town/bb' }] }],
      } as unknown as NonNullable<CombinerInputs['weightingFy28']>;

      it('gives each district its state_density_by_year and the build its district_density_sources', () => {
        const data = buildCombinerData({ ...fixture(), sparsity: record(), weightingFy28: calculator });
        // ud/alpha: AA and BB, (495 + 295) / (12 + 20) = 24.7 at July 1, 2022; 800 / 32 = 25 at 2023; 810 / 32 = 25.3 at 2024.
        expect(data.districts['ud/alpha']!.state_density_by_year).toEqual({
          '2025': { density: 24.7, municipalities: 2, villages: [], missing: [] },
          '2026': { density: 25, municipalities: 2, villages: [], missing: [] },
          '2027': { density: 25.3, municipalities: 2, villages: [], missing: [] },
          '2028': { density: 27.4, municipalities: 2, villages: [], missing: [] },
        });
        // ud/beta: BB and the village CC (its town's figures), (295 + 895) / (20 + 31.5) = 23.1, then 23.3 and 23.5;
        // no calculator row: no FY2028 entry.
        expect(data.districts['ud/beta']!.state_density_by_year).toEqual({
          '2025': { density: 23.1, municipalities: 2, villages: [{ village: 'town/cc', town: 'Big Town' }], missing: [] },
          '2026': { density: 23.3, municipalities: 2, villages: [{ village: 'town/cc', town: 'Big Town' }], missing: [] },
          '2027': { density: 23.5, municipalities: 2, villages: [{ village: 'town/cc', town: 'Big Town' }], missing: [] },
        });
        // town/solo: not in the record, named, no density.
        expect(data.districts['town/solo']!.state_density_by_year!['2026']).toEqual({
          density: null,
          municipalities: 0,
          villages: [],
          missing: ['town/solo'],
        });
        expect(data.district_density_sources).toEqual({
          '2025': { kind: 'sparsity_file', fiscal_year: 2025, population_year: 2022, census_vintage: 2024, source: 'Agency of Education, Schools Sparsity and Population Density 2025' },
          '2026': { kind: 'sparsity_file', fiscal_year: 2026, population_year: 2023, census_vintage: 2024, source: 'Agency of Education, Schools Sparsity and Population Density 2025' },
          '2027': { kind: 'sparsity_file', fiscal_year: 2027, population_year: 2024, census_vintage: 2024, source: 'Agency of Education, Schools Sparsity and Population Density 2025' },
          '2028': {
            kind: 'weighting_calculator',
            fiscal_year: 2028,
            population_basis: '2025 census',
            data_as_of: '2026-12-18',
            source: 'Agency of Education, FY2028 LTWADM calculator (preliminary)',
          },
        });
      });

      it('adds only the two new fields: every other field is as without them', () => {
        const strip = (data: CombinerData) => {
          const { district_density_sources: _s, ...rest } = data;
          return {
            ...rest,
            districts: Object.fromEntries(Object.entries(rest.districts).map(([k, { state_density_by_year: _d, ...d }]) => [k, d])),
          };
        };
        const before = buildCombinerData({ ...fixture(), sparsity: record() });
        const after = buildCombinerData({ ...fixture(), sparsity: record(), weightingFy28: calculator });
        expect(before.district_density_sources).toBeDefined();
        expect(after.districts['ud/alpha']!.state_density_by_year).toBeDefined();
        expect(strip(after)).toEqual(strip(before));
        // And a build with neither record has none of them, every other field as before.
        expect(strip(buildCombinerData(fixture()))).toEqual(buildCombinerData(fixture()));
      });

      it('leaves both out without a sparsity record or calculator', () => {
        const data = buildCombinerData(fixture());
        expect(data.district_density_sources).toBeUndefined();
        for (const d of Object.values(data.districts)) expect(d.state_density_by_year, d.entity).toBeUndefined();
      });
    });
  });

  it('lists each district\'s schools, sorted, by the district that operates them', () => {
    const row = (name: string, operated_by: string | null) => ({
      name,
      operated_by,
      grades_as_stated: 'K,1',
      average_enrollment: 20,
      average_grade_size: 10,
      small_screen_met: true,
      small_screen_blank_reason: null,
    });
    const data = buildCombinerData({
      ...fixture(),
      schools: [row('Zed School', 'ud/alpha'), row('Ace School', 'ud/alpha'), row('Other', 'ud/beta'), row('Nowhere', null)],
    });
    expect(data.districts['ud/alpha']!.schools.map((s) => s.name)).toEqual(['Ace School', 'Zed School']);
    expect(data.districts['ud/beta']!.schools).toHaveLength(1);
    expect(data.districts['town/solo']!.schools).toEqual([]);
  });

  describe('lower_limit_ok', () => {
    const BETA_SENTENCE = 'Average daily membership for grades 6 through 8 in 2025 is withheld by the state.';

    // Edit the fixture's ud/beta entity map for one case.
    function betaWith(years: Record<string, Record<string, unknown>>) {
      const f = fixture();
      (f.resolved.entities as Record<string, unknown>)['ud/beta'] = years;
      return f;
    }
    const withheld = (range?: Record<string, unknown>) => ({
      value: null,
      source: 'withheld',
      ...(range === undefined ? {} : { range }),
    });

    it('is true for a district whose only blocker is a withheld band with a limit above 0', () => {
      const d = buildCombinerData(fixture()).districts['ud/beta']!;
      expect(d.lower_limit_ok).toBe(true);
      expect(d.blockers).toEqual([BETA_SENTENCE]);
    });

    it('is false for a ready district and for one with no spending', () => {
      const data = buildCombinerData(fixture());
      expect(data.districts['ud/alpha']!.lower_limit_ok).toBe(false);
      expect(data.districts['town/solo']!.lower_limit_ok).toBe(false);
    });

    it('leaves every district\'s blockers as the fixture gave before', () => {
      const data = buildCombinerData(fixture());
      expect(data.districts['ud/alpha']!.blockers).toEqual([]);
      expect(data.districts['ud/beta']!.blockers).toEqual([BETA_SENTENCE]);
      expect(data.districts['town/solo']!.blockers).toEqual(['No published education spending.']);
    });

    it.each([
      ['a limit of 0', { low: 0, low_exclusive: true, high: null }],
      ['a null limit', { low: null, high: null }],
      ['no range key', undefined],
    ])('is false when the hidden count has %s', (_name, range) => {
      const f = betaWith({
        '2024': published(),
        '2025': { ...published(), grades_6_through_8: withheld(range) },
      });
      const d = buildCombinerData(f).districts['ud/beta']!;
      expect(d.blockers).toEqual([BETA_SENTENCE]);
      expect(d.lower_limit_ok).toBe(false);
    });

    it('is false when a second band is unknown, even if the withheld one has a limit', () => {
      const f = betaWith({
        '2024': published(),
        '2025': {
          ...published(),
          grades_6_through_8: withheld({ low: 5, low_exclusive: true, high: null }),
          prekindergarten: { value: null, source: 'unknown' },
        },
      });
      const d = buildCombinerData(f).districts['ud/beta']!;
      expect(d.blockers).toEqual([
        'Average daily membership for prekindergarten in 2025 is not available.',
        'Average daily membership for grades 6 through 8 in 2025 is withheld by the state.',
      ]);
      expect(d.lower_limit_ok).toBe(false);
    });

    it('is false when a hidden count comes with no spending', () => {
      const f = fixture();
      delete (f.resolved.spending as Record<string, unknown>)['ud/beta'];
      const d = buildCombinerData(f).districts['ud/beta']!;
      expect(d.blockers).toEqual(['No published education spending.', BETA_SENTENCE]);
      expect(d.lower_limit_ok).toBe(false);
    });

    it('is false when a hidden count comes with no member towns', () => {
      const f = fixture();
      const beta = f.registry.find((e) => e.slug === 'ud/beta') as unknown as { member_towns: string[] };
      beta.member_towns = [];
      const d = buildCombinerData(f).districts['ud/beta']!;
      expect(d.towns).toEqual([]);
      expect(d.blockers).toEqual([BETA_SENTENCE, 'No member towns are listed for it.']);
      expect(d.lower_limit_ok).toBe(false);
    });

    it('is false for a hidden count in a year outside the two-year window', () => {
      const f = betaWith({
        '2024': { ...published(), grades_6_through_8: withheld({ low: 5, low_exclusive: true, high: null }) },
        '2025': published(),
        '2026': published(),
      });
      const d = buildCombinerData(f).districts['ud/beta']!;
      expect(d.blockers).toEqual([]);
      expect(d.lower_limit_ok).toBe(false);
    });

    it('lists hidden counts over the same window, ascending, with the limit or null', () => {
      const years = [
        { year: 2024, bands: { ...published(), kindergarten_through_5: withheld({ low: 3, high: null }) } },
        { year: 2025, bands: { ...published(), grades_9_through_12: withheld({ low: 0, high: null }), prekindergarten: { value: null, source: 'unknown' } } },
        { year: 2026, bands: { ...published(), grades_6_through_8: withheld() } },
        { year: 2027, bands: { ...published(), grades_6_through_8: withheld({ low: 9, high: null }) } },
      ] as unknown as AdmYear[];
      expect(admHiddenCounts(years)).toEqual([
        { year: 2025, band: 'prekindergarten', source: 'unavailable', low: null },
        { year: 2025, band: 'grades_9_through_12', source: 'withheld', low: 0 },
        { year: 2026, band: 'grades_6_through_8', source: 'withheld', low: null },
      ]);
      expect(admHiddenCounts(null)).toEqual([]);
    });
  });

  describe('AOE FY2026 long-term counts (Q27)', () => {
    /** A weighting record with one member row per listed district. */
    function weighting(rows: Record<string, { lt: number; prek: number; middle: number; secondary: number }>): Fy26Record {
      return {
        fiscal_year: 2026,
        districts: Object.entries(rows).map(([entity, r], i) => ({
          entity,
          aoe_org_id: `U${String(i + 1).padStart(3, '0')}`,
          rows: [
            {
              town_entity: 'town/aa',
              town_id: 'T001',
              lt_adm: r.lt,
              grade_weighted: { prek: 0, middle: 0, secondary: 0 },
              grade_counts: { prek: r.prek, middle: r.middle, secondary: r.secondary },
              poverty_count: 0,
              poverty_weighted: 0,
              el_count: 0,
              el_weighted: 0,
              sparsity_weighted: 0,
              small_school_weighted: 0,
              ltwadm: 0,
            },
          ],
          ltwadm_published: r.lt,
          poverty_count: 0,
          el_count: 0,
        })),
      } as unknown as Fy26Record;
    }

    it('gives a district with a weighting row its AOE long-term counts and no count blockers', () => {
      const d = buildCombinerData({ ...fixture(), weightingFy26: weighting({ 'ud/beta': { lt: 100, prek: 5, middle: 20, secondary: 30 } }) });
      const beta = d.districts['ud/beta']!;
      expect(beta.blockers).toEqual([]);
      expect(beta.lower_limit_ok).toBe(false);
      expect(beta.adm_long_term).toEqual({
        bands: { prekindergarten: 5, kindergarten_through_5: 45, grades_6_through_8: 20, grades_9_through_12: 30 },
        total: 100,
        fiscal_year: 2026,
        source: 'AOE FY2026 weighting file',
        includes_state_placed: true,
      });

      // Only the spending sentence stays when spending is missing.
      const f = fixture();
      delete (f.resolved.spending as Record<string, unknown>)['ud/beta'];
      const noSpend = buildCombinerData({ ...f, weightingFy26: weighting({ 'ud/beta': { lt: 100, prek: 5, middle: 20, secondary: 30 } }) });
      expect(noSpend.districts['ud/beta']!.blockers).toEqual(['No published education spending.']);
      expect(noSpend.districts['ud/beta']!.lower_limit_ok).toBe(false);
    });

    it('uses the AOE counts even when the town sums were complete', () => {
      const d = buildCombinerData({ ...fixture(), weightingFy26: weighting({ 'ud/alpha': { lt: 50, prek: 0, middle: 10, secondary: 0 } }) });
      expect(d.districts['ud/alpha']!.blockers).toEqual([]);
      expect(d.districts['ud/alpha']!.adm_long_term?.total).toBe(50);
      expect(d.districts['ud/alpha']!.adm_long_term?.bands.kindergarten_through_5).toBe(40);
    });

    it('keeps the no-count blocker for a district with no weighting row', () => {
      const f = fixture();
      delete (f.resolved.entities as Record<string, unknown>)['ud/alpha'];
      const d = buildCombinerData({ ...f, weightingFy26: weighting({ 'ud/beta': { lt: 100, prek: 5, middle: 20, secondary: 30 } }) });
      expect(d.districts['ud/alpha']!.adm_long_term).toBeNull();
      expect(d.districts['ud/alpha']!.blockers).toEqual(['No average daily membership (students counted) is available.']);
      // Without a weighting record at all, every district keeps today's path.
      const none = buildCombinerData(fixture());
      expect(none.districts['ud/beta']!.adm_long_term).toBeNull();
      expect(none.districts['ud/beta']!.blockers).toHaveLength(1);
    });

    it('keeps adm_years for display', () => {
      const d = buildCombinerData({ ...fixture(), weightingFy26: weighting({ 'ud/beta': { lt: 100, prek: 5, middle: 20, secondary: 30 } }) });
      const beta = d.districts['ud/beta']!;
      expect(beta.adm_years).not.toBeNull();
      expect(beta.adm_years!.find((y) => y.year === 2025)!.bands['grades_6_through_8']!.source).toBe('withheld');
    });

    it('gives a district in the record its AOE amounts and its poverty and EL counts (plan 2026-12-19-combiner-rate-today, P2)', () => {
      const rec = weighting({ 'ud/beta': { lt: 100, prek: 5, middle: 20, secondary: 30 } }) as unknown as {
        districts: Array<{ rows: Array<Record<string, unknown>>; poverty_count: number; el_count: number; ltwadm_published: number }>;
      };
      const beta = rec.districts[0]!;
      Object.assign(beta.rows[0]!, { poverty_weighted: 12.5, el_weighted: 3.25, sparsity_weighted: 7, small_school_weighted: 1.5 });
      Object.assign(beta, { poverty_count: 12.5, el_count: 2, ltwadm_published: 100 + 12.5 + 3.25 + 7 + 1.5 });
      const d = buildCombinerData({ ...fixture(), weightingFy26: rec as unknown as Fy26Record }).districts['ud/beta']!;
      expect(d.aoe_weights).toEqual({
        grade: { prekindergarten: 0, grades_6_through_8: 0, grades_9_through_12: 0 },
        poverty: 12.5,
        english_learner: 3.25,
        sparsity: 7,
        small_school: 1.5,
        ltwadm: 124.25,
        source: 'AOE FY2026 weighting file',
      });
      expect(d.poverty_185_fpl).toBe(12.5);
      expect(d.english_learners).toBe(2);
    });

    it('leaves both null for a district not in the record', () => {
      const d = buildCombinerData({ ...fixture(), weightingFy26: weighting({ 'ud/beta': { lt: 100, prek: 5, middle: 20, secondary: 30 } }) });
      expect(d.districts['ud/alpha']!.aoe_weights).toBeNull();
      expect(d.districts['ud/alpha']!.poverty_185_fpl).toBeNull();
      expect(d.districts['ud/alpha']!.english_learners).toBeNull();
    });
  });

  describe('town subgroup cells', () => {
    it('carries a published town\'s ELL and FRL cells', () => {
      const data = buildCombinerData({
        ...fixture(),
        subgroupTowns: [
          { slug: 'town/aa', ell: { value: 12 }, nslelg: { status: 'suppressed', low: 1, high: 10, exclusive_low: false } },
        ],
      });
      expect(data.towns['town/aa']?.ell_sy25).toEqual({ value: 12 });
      expect(data.towns['town/aa']?.frl_sy25).toEqual({ status: 'suppressed', low: 1, high: 10, exclusive_low: false });
    });

    it('counts a town with no resident students as 0', () => {
      const data = buildCombinerData({ ...fixture(), subgroupTowns: [{ slug: 'town/aa', absent: 'no_resident_students' }] });
      expect(data.towns['town/aa']?.ell_sy25).toEqual({ value: 0 });
      expect(data.towns['town/aa']?.frl_sy25).toEqual({ value: 0 });
    });

    it('leaves a closed town and a town missing from the input null', () => {
      const data = buildCombinerData({ ...fixture(), subgroupTowns: [{ slug: 'town/aa', absent: 'entity_closed' }] });
      expect(data.towns['town/aa']?.ell_sy25).toBeNull();
      expect(data.towns['town/bb']?.frl_sy25).toBeNull();
    });

    it('leaves every town null when no subgroup input is given', () => {
      const data = buildCombinerData(fixture());
      for (const t of Object.values(data.towns)) {
        expect(t.ell_sy25).toBeNull();
        expect(t.frl_sy25).toBeNull();
      }
    });
  });

  describe('not-listed places (Q28, Q32)', () => {
    it('marks the 11 not-listed places and keeps their district records', () => {
      // The list itself: 11 places, each with its reason.
      const byWhy = (why: string) => NOT_LISTED.filter((n) => n.why === why).map((n) => n.entity).sort();
      expect(NOT_LISTED).toHaveLength(11);
      expect(byWhy('no_town_government')).toEqual([
        'town/averill',
        'town/averys-gore',
        'town/ferdinand',
        'town/glastenbury',
        'town/lewis',
        'town/somerset',
        'town/warners-grant',
        'town/warrens-grant',
      ]);
      expect(NOT_LISTED.filter((n) => n.why === 'part_of_another_district')).toEqual([
        { entity: 'town/fairfield', why: 'part_of_another_district', part_of: 'ud/maple-run-57' },
      ]);
      expect(byWhy('out_of_state')).toEqual(['town/orford-nh']);
      expect(byWhy('interstate')).toEqual(['ud/dresden-interstate-union-school']);

      // The build marks what it is given and changes nothing else.
      const plain = buildCombinerData(fixture());
      expect(plain.not_listed).toEqual([]);
      const marked = buildCombinerData({ ...fixture(), notListed: [{ entity: 'town/solo', why: 'no_town_government' }] });
      expect(marked.not_listed).toEqual([{ entity: 'town/solo', why: 'no_town_government' }]);
      expect(marked.districts).toEqual(plain.districts);
      expect(marked.towns).toEqual(plain.towns);
      expect(marked.sus).toEqual(plain.sus);
    });

    it('refuses a not-listed slug that is not a district in the data', () => {
      expect(() => buildCombinerData({ ...fixture(), notListed: [{ entity: 'town/nowhere', why: 'out_of_state' }] })).toThrow(
        /town\/nowhere/,
      );
    });

    describe('the real FY2026 build', () => {
      const file = join(REPO_ROOT, 'site', 'src', 'generated', 'combiner.json');
      const SKIP = 'site/src/generated/combiner.json is missing: run `npm run build:data` to test the not-listed places';
      const load = (ctx: { skip: (message: string) => never }): CombinerData => {
        if (!existsSync(file)) ctx.skip(SKIP);
        return JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
      };

      it('marks the 11 not-listed places and keeps their district records', (ctx) => {
        const data = load(ctx);
        expect(data.not_listed).toEqual(NOT_LISTED);
        for (const n of NOT_LISTED) {
          expect(data.districts[n.entity], n.entity).toBeDefined();
          // Their town rows stay too: /my/ and /su/ read them.
          for (const t of data.districts[n.entity]!.towns) expect(data.towns[t], t).toBeDefined();
        }
      });

      it('never marks a district with positive FY2026 EdSpend spending', (ctx) => {
        const data = load(ctx);
        const spending = NOT_LISTED.map((n) => [n.entity, data.districts[n.entity]?.spending ?? null]);
        expect(spending.filter(([, v]) => v !== null)).toEqual([]);
      });

      it('every town of every listed district has a state figure (0 missing)', (ctx) => {
        const data = load(ctx);
        const notListed = new Set(NOT_LISTED.map((n) => n.entity));
        const towns = new Set<string>();
        for (const d of Object.values(data.districts)) if (!notListed.has(d.entity)) for (const t of d.towns) towns.add(t);
        expect(towns.size).toBeGreaterThan(200);
        const missing = [...towns].filter((t) => {
          const row = data.towns[t];
          return !row || row.state_population == null || row.state_land_sq_mi == null || row.state_water_sq_mi == null;
        });
        expect(missing).toEqual([]);
        expect(data.state_density).toMatchObject({ population_year: 2023, census_vintage: 2024, area: 'land_plus_water' });
        // The six villages carry their town's figures and name it.
        expect(data.towns['town/orleans-id']).toMatchObject({ state_municipality: 'Barton', state_part_of: 'Barton' });
        expect(data.towns['town/wells-river']).toMatchObject({ state_municipality: 'Newbury', state_part_of: 'Newbury' });
        expect(data.towns['town/newbury']).toMatchObject({ state_municipality: 'Newbury', state_part_of: null });
      });

      it('gives every listed district AOE’s amounts and its poverty and EL counts (Alburgh 177.35 and 0)', (ctx) => {
        const data = load(ctx);
        const notListed = new Set(NOT_LISTED.map((n) => n.entity));
        const listed = Object.values(data.districts).filter((d) => !notListed.has(d.entity));
        expect(listed).toHaveLength(120);
        expect(listed.filter((d) => d.aoe_weights === null || d.poverty_185_fpl === null || d.english_learners === null).map((d) => d.entity)).toEqual([]);
        const alburgh = data.districts['town/alburgh']!;
        expect(alburgh.poverty_185_fpl).toBe(177.35);
        expect(alburgh.english_learners).toBe(0);
        expect(alburgh.aoe_weights).toMatchObject({ sparsity: 33.71, small_school: 11.69, ltwadm: 553.17 });
      });

      it('every listed district has a figure for FY2025-FY2028; of all 131, 129 have FY2025-FY2027 (not Orford NH, Warren’s Grant) and 121 have FY2028 (the 10 without are all not listed)', (ctx) => {
        const data = load(ctx);
        const notListed = new Set(NOT_LISTED.map((n) => n.entity));
        const all = Object.values(data.districts);
        expect(all).toHaveLength(131);
        const without = (fy: number) =>
          all.filter((d) => typeof d.state_density_by_year?.[String(fy)]?.density !== 'number').map((d) => d.entity);
        for (const fy of [2025, 2026, 2027, 2028]) {
          expect(without(fy).filter((e) => !notListed.has(e)), `FY${fy}`).toEqual([]);
        }
        for (const fy of [2025, 2026, 2027]) {
          expect(without(fy).map((e) => data.districts[e]!.label).sort(), `FY${fy}`).toEqual([
            expect.stringMatching(/orford/i),
            expect.stringMatching(/warren/i),
          ]);
        }
        const fy28 = without(2028);
        expect(fy28).toHaveLength(10);
        expect(fy28.every((e) => notListed.has(e))).toBe(true);
        expect(Object.keys(data.district_density_sources ?? {})).toEqual(['2025', '2026', '2027', '2028']);
      });
    });
  });
});

describe('the published homestead rate on the real FY2026 build (owner decision Q9, 2026-12-20)', () => {
  const generated = (name: string) => join(REPO_ROOT, 'site', 'src', 'generated', name);
  const SKIP = 'site/src/generated is missing: run `npm run build:data`';
  const load = (ctx: { skip: (message: string) => never }) => {
    if (!existsSync(generated('combiner.json')) || !existsSync(generated('journey-years.json'))) ctx.skip(SKIP);
    const data = JSON.parse(readFileSync(generated('combiner.json'), 'utf8')) as CombinerData;
    const years = JSON.parse(readFileSync(generated('journey-years.json'), 'utf8')) as {
      years: { fiscal_year: number; towns: Record<string, { homestead_rate: number | null }> }[];
    };
    const fy = years.years.find((y) => y.fiscal_year === data.fiscal_year)!.towns;
    return { data, fy };
  };

  it('equals the rate /my/ shows for every combiner town (260 towns, 259 numbers)', (ctx) => {
    const { data, fy } = load(ctx);
    const towns = Object.keys(data.towns);
    expect(towns).toHaveLength(260);
    const differ = towns.filter((t) => data.towns[t]!.published_homestead_rate !== (fy[t]?.homestead_rate ?? null));
    expect(differ).toEqual([]);
    expect(towns.filter((t) => data.towns[t]!.published_homestead_rate === null)).toEqual(['town/orford-nh']);
  });

  it('keeps Underhill Town’s rate with its CLA from the Tax table, and gives North Bennington one', (ctx) => {
    const { data } = load(ctx);
    expect(data.towns['town/underhill-town']).toMatchObject({ published_homestead_rate: 1.313, cla: 0.8416 });
    // AOE's copy had no rate for North Bennington; the Tax table does.
    expect(data.towns['town/north-bennington']!.published_homestead_rate).toBe(1.4691);
  });
});

describe('stateDistrictsByTown: the districts the State bills each town through (AOE weighting file)', () => {
  const town = (entity: string, by: Array<[string, number]>) => ({
    entity,
    aoe_org_id: 'T000',
    total_ltwadm: by.reduce((s, [, n]) => s + n, 0),
    by_district: by.map(([e, ltwadm], i) => ({ entity: e, aoe_org_id: `X${i}`, ltwadm })),
  });

  it('lists each town’s districts with some of its weighted pupils, sorted, once each', () => {
    const map = stateDistrictsByTown({
      towns: [
        town('town/solo', [['town/solo', 100]]),
        town('town/pair', [['ud/z', 5], ['town/pair', 50]]),
        town('town/twice', [['ud/a', 1], ['ud/a', 2]]),
      ],
    });
    expect(map.get('town/solo')).toEqual(['town/solo']);
    expect(map.get('town/pair')).toEqual(['town/pair', 'ud/z']);
    expect(map.get('town/twice')).toEqual(['ud/a']);
  });

  it('leaves out a district with none of the town’s weighted pupils; a town with none has an empty list', () => {
    const map = stateDistrictsByTown({ towns: [town('town/one', [['town/one', 10], ['ud/zero', 0]]), town('town/none', [['ud/zero', 0]])] });
    expect(map.get('town/one')).toEqual(['town/one']);
    expect(map.get('town/none')).toEqual([]);
  });

  it('has no entry for a town AOE does not list, and is empty with no record', () => {
    expect(stateDistrictsByTown({ towns: [] }).has('town/x')).toBe(false);
    expect(stateDistrictsByTown(undefined).size).toBe(0);
  });

  it('is written on each town by buildCombinerData, null for a town AOE does not list or with no weighting record', () => {
    const record = { towns: [town('town/aa', [['ud/alpha', 10]]), town('town/bb', [['ud/alpha', 4], ['ud/beta', 6]])] } as unknown as Fy26Record;
    const d = buildCombinerData({ ...fixture(), weightingFy26: { ...record, districts: [] } as unknown as Fy26Record });
    expect(d.towns['town/aa']!.state_districts).toEqual(['ud/alpha']);
    expect(d.towns['town/bb']!.state_districts).toEqual(['ud/alpha', 'ud/beta']);
    expect(d.towns['town/cc']!.state_districts).toBeNull();
    // The registry's membership is kept as it was.
    expect(d.towns['town/bb']!.districts).toEqual(['ud/alpha', 'ud/beta']);
    expect(buildCombinerData(fixture()).towns['town/aa']!.state_districts).toBeNull();
  });
});

describe('the State’s districts per town on the real FY2026 build', () => {
  const file = join(REPO_ROOT, 'site', 'src', 'generated', 'combiner.json');

  it('differ from the registry’s membership for exactly Fairfield and Norwich of the 44 towns the registry has 2+ districts for', (ctx) => {
    if (!existsSync(file)) ctx.skip('site/src/generated is missing: run `npm run build:data`');
    const data = JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
    const towns = Object.entries(data.towns);
    const registryShared = towns.filter(([, t]) => t.districts.length > 1).map(([s]) => s);
    const stateShared = towns.filter(([, t]) => (t.state_districts?.length ?? 0) > 1).map(([s]) => s);
    expect(registryShared).toHaveLength(44);
    expect(stateShared).toHaveLength(42);
    expect(registryShared.filter((s) => !stateShared.includes(s))).toEqual(['town/fairfield', 'town/norwich']);
    expect(stateShared.filter((s) => !registryShared.includes(s))).toEqual([]);
    // Norwich: AOE puts all 816.35 weighted pupils in its own town district; Dresden has no row.
    expect(data.towns['town/norwich']!.state_districts).toEqual(['town/norwich']);
    expect(data.towns['town/fairfield']!.state_districts).toEqual(['ud/maple-run-57']);
    // For the 42, the State's list is the registry's.
    for (const s of stateShared) expect(data.towns[s]!.state_districts, s).toEqual(data.towns[s]!.districts);
    // AOE lists no row for 7 towns: the 6 gores and grants without pupils, and Orford NH.
    expect(towns.filter(([, t]) => t.state_districts === null).map(([s]) => s)).toEqual([
      'town/averill',
      'town/averys-gore',
      'town/glastenbury',
      'town/lewis',
      'town/orford-nh',
      'town/warners-grant',
      'town/warrens-grant',
    ]);
  });
});

describe('buildCombinerData: federal special education counts', () => {
  const by = (over: Record<string, number | string>) => ({
    autism: 0, deaf_blindness: 0, developmental_delay: 0, emotional_disturbance: 0, hearing_impairment: 0, intellectual_disability: 0,
    multiple_disabilities: 0, orthopedic_impairment: 0, other_health_impairment: 0, specific_learning_disability: 0,
    speech_or_language_impairment: 0, traumatic_brain_injury: 0, visual_impairment: 0, ...over,
  });
  it('gives a district the minimum and maximum of each AIR group, and null when it has no agency', () => {
    const data = buildCombinerData({
      ...fixture(),
      ideaCounts: {
        fiscal_year: 2025,
        leas: [{ entity: 'ud/alpha', school_age_total: 10, by_type: by({ specific_learning_disability: 6, autism: 'suppressed', multiple_disabilities: 'suppressed' }) } as never],
      },
    });
    // low 6 (exact); high: autism hidden, 1 to 3; very high: multiple hidden, 1 to 3; 10 - 6 = 4 left for two hidden cells.
    expect(data.districts['ud/alpha']?.sped_federal).toEqual({ fiscal_year: 2025, lower: [6, 0, 1, 1], upper: [6, 0, 3, 3] });
    expect(data.districts['ud/beta']?.sped_federal).toBeNull();
  });
});
