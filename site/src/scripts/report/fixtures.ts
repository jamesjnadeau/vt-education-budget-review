/**
 * A small combiner build for the report tests: three districts and four towns,
 * with Census figures and the State's density figures from AOE's sparsity file
 * (so the density box fills from the State's), the State's town counts (so
 * the estimate boxes fill, one withheld so it is a lower limit), FY2025
 * spending, and one town with no common level of appraisal (so it has a
 * reason and is never ticked). Shaped like combiner-view.test.ts's `DATA`.
 */
import type { CombinerShareState } from '../combiner-share.ts';
import type { CombinerData, CombinerDistrict } from '../combiner-view.ts';
import type { CombinerSpending } from './combiner-rebuild.ts';

function band(value: number | null) {
  return value === null ? { value, source: 'withheld', range: { low: 3, high: 10 } } : { value, source: 'aoe' };
}

function district(entity: string, label: string, towns: string[], over: Partial<CombinerDistrict> = {}): CombinerDistrict {
  return {
    entity,
    label,
    su: 'su/test',
    towns,
    adm_years: [2025, 2026, 2027].map((year) => ({
      year,
      bands: {
        prekindergarten: band(10),
        kindergarten_through_5: band(100),
        grades_6_through_8: band(50),
        grades_9_through_12: band(40),
      },
    })),
    spending: 2_000_000,
    state_placed_fte: null,
    poverty_185_fpl: null,
    english_learners: null,
    act84_decrease: 0,
    blockers: [],
    ...over,
  };
}

/** The withheld district: its pre-K count in 2025 is hidden, with a lower limit of 3. */
const withheldYears = [2025, 2026, 2027].map((year) => ({
  year,
  bands: {
    prekindergarten: band(year === 2025 ? null : 10),
    kindergarten_through_5: band(80),
    grades_6_through_8: band(40),
    grades_9_through_12: band(30),
  },
}));

/** A town's figures from AOE's sparsity file (July 1, 2023 people; land and water area). */
function stateFigure(municipality: string, population: number, land: number, water: number) {
  return { state_population: population, state_land_sq_mi: land, state_water_sq_mi: water, state_municipality: municipality, state_part_of: null };
}

export const FIXTURE_DATA: CombinerData = {
  fiscal_year: 2026,
  state_density: {
    population_year: 2023,
    census_vintage: 2024,
    source: 'Agency of Education, Schools Sparsity and Population Density 2025',
    area: 'land_plus_water',
    water_source: '2023 Census Gazetteer, county subdivisions',
  },
  districts: {
    'town/alpha': district('town/alpha', 'ALPHA', ['town/alpha']),
    'ud/beta-1': district('ud/beta-1', 'Beta Unified Union School District #1', ['town/beta', 'town/gamma']),
    'ud/withheld-2': district('ud/withheld-2', 'Withheld Union School District #2', ['town/delta'], {
      adm_years: withheldYears,
      blockers: ['Average daily membership for prekindergarten in 2025 is withheld by the state.'],
      lower_limit_ok: true,
    }),
  },
  towns: {
    'town/alpha': {
      label: 'Alpha',
      cla: 1,
      cla_source: 'test CLA table',
      published_homestead_rate: 1.5,
      land_area_sq_mi: 40,
      population_2020: 1200,
      population_2025: 1250,
      ...stateFigure('Alpha', 1210, 40, 5),
      frl_sy25: { value: 30 },
      ell_sy25: { value: 4 },
      districts: ['town/alpha'],
    },
    'town/beta': {
      label: 'Beta',
      cla: 0.9,
      cla_source: 'test CLA table',
      published_homestead_rate: 1.4,
      land_area_sq_mi: 30,
      population_2020: 900,
      population_2025: 910,
      ...stateFigure('Beta', 905, 30, 0),
      frl_sy25: { value: 20 },
      ell_sy25: { status: 'suppressed', low: 1, high: 10 },
      districts: ['ud/beta-1'],
    },
    'town/gamma': {
      label: 'Gamma',
      cla: null,
      cla_source: null,
      published_homestead_rate: 1.3,
      land_area_sq_mi: 20,
      population_2020: 400,
      population_2025: 390,
      ...stateFigure('Gamma', 395, 20, 3),
      frl_sy25: { value: 10 },
      ell_sy25: { value: 2 },
      districts: ['ud/beta-1'],
    },
    'town/delta': {
      label: 'Delta',
      cla: 1.05,
      cla_source: 'test CLA table',
      published_homestead_rate: null,
      land_area_sq_mi: 25,
      population_2020: 600,
      population_2025: 610,
      ...stateFigure('Delta', 605, 25, 0),
      frl_sy25: { value: 15 },
      ell_sy25: { value: 1 },
      districts: ['ud/withheld-2'],
    },
  },
  sus: { 'su/test': { label: 'Test Supervisory Union', districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'] } },
  groupings: [{ number: 1, name: 'Test group', members: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'] }],
};

/**
 * FIXTURE_DATA plus Epsilon, a town that Alpha's district and Beta's district both serve
 * (Q30): picking both gives it the pooled rate and no rate today; leaving Beta out keeps
 * the "rate blends more than one district" refusal.
 */
export const FIXTURE_SHARED: CombinerData = {
  ...FIXTURE_DATA,
  districts: {
    ...FIXTURE_DATA.districts,
    'town/alpha': district('town/alpha', 'ALPHA', ['town/alpha', 'town/epsilon']),
    'ud/beta-1': district('ud/beta-1', 'Beta Unified Union School District #1', ['town/beta', 'town/gamma', 'town/epsilon']),
  },
  towns: {
    ...FIXTURE_DATA.towns,
    'town/epsilon': {
      label: 'Epsilon',
      cla: 0.95,
      cla_source: 'test CLA table',
      published_homestead_rate: 1.45,
      land_area_sq_mi: 35,
      population_2020: 700,
      population_2025: 705,
      ...stateFigure('Epsilon', 702, 35, 0),
      frl_sy25: { value: 12 },
      ell_sy25: { value: 1 },
      districts: ['town/alpha', 'ud/beta-1'],
    },
  },
};

const spend = (value: number) => ({ '2025': { value, pupils: 200, pupil_measure: 'long_term_weighted_adm' } });

/** FY2025 spending for every fixture district. */
export const FIXTURE_SPENDING: CombinerSpending = {
  'town/alpha': spend(1_900_000),
  'ud/beta-1': spend(1_800_000),
  'ud/withheld-2': spend(1_500_000),
};

/** A combiner state as the link carries it: only the year and the picks unless `over` says more. */
export function linkState(over: Partial<CombinerShareState> = {}): CombinerShareState {
  return {
    year: 2026,
    districts: ['town/alpha', 'ud/beta-1'],
    factor: '',
    act84: '',
    density: '',
    statePlaced: '',
    poverty: '',
    el: '',
    school: '',
    enrollment: '',
    schoolIn: '',
    avg: '',
    povertyEstimate: false,
    elEstimate: false,
    ...over,
  };
}
