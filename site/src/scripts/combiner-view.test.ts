/**
 * The combiner page's pure logic: what it runs, what it refuses, and the words
 * it shows. The island (combiner-tool.ts) is DOM glue over these functions.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { runCombiner, sparsityBand, tagOf, type CombinerMember, type CombinerTownRow } from '@vt-budget/model';

import { decodeCombiner, type CombinerShareState } from './combiner-share.ts';
import type { TownCount } from './combiner-view.ts';
import {
  MIN_DISTRICTS_MESSAGE,
  admScale,
  admScaleText,
  admYearsFor,
  blockedReason,
  blockerList,
  changeText,
  combinedDensity,
  combinedDensityText,
  combinedSubgroupEstimate,
  isListed,
  isUsable,
  leftOutText,
  lowerLimitAvailable,
  NOT_LISTED_REASON,
  readyPicks,
  subgroupEstimateText,
  nameOf,
  toMember,
  townDistricts,
  schoolLine,
  plainText,
  planCombiner,
  resultStatus,
  stateDensity,
  stateDensityText,
  type CombinerData,
  type CombinerDistrict,
  type CombinerTown,
} from './combiner-view.ts';
import { exampleParameters } from './model-tool.ts';

function band(value: number | null) {
  return value === null ? { value, source: 'withheld', range: { low: 0, high: 10 } } : { value, source: 'aoe' };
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
    // As in the real build: no district publishes these three counts.
    state_placed_fte: null,
    poverty_185_fpl: null,
    english_learners: null,
    act84_decrease: 0,
    blockers: [],
    ...over,
  };
}

const DATA: CombinerData = {
  fiscal_year: 2026,
  districts: {
    'town/alpha': district('town/alpha', 'ALPHA', ['town/alpha']),
    'ud/beta-1': district('ud/beta-1', 'Beta Unified Union School District #1', ['town/beta', 'town/gamma']),
    'ud/withheld-2': district('ud/withheld-2', 'Withheld Union School District #2', ['town/delta'], {
      blockers: ['Average daily membership for prekindergarten in 2025 is withheld by the state.'],
    }),
  },
  towns: {
    'town/alpha': { label: 'Alpha', cla: 1, cla_source: 'test', published_homestead_rate: 1.5, districts: ['town/alpha'] },
    'town/beta': { label: 'Beta', cla: 0.9, cla_source: 'test', published_homestead_rate: 1.4, districts: ['ud/beta-1'] },
    'town/gamma': { label: 'Gamma', cla: 1.1, cla_source: 'test', published_homestead_rate: 1.3, districts: ['ud/beta-1'] },
    'town/delta': { label: 'Delta', cla: 1, cla_source: 'test', published_homestead_rate: null, districts: ['ud/withheld-2'] },
  },
  sus: { 'su/test': { label: 'Test Supervisory Union', districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'] } },
  groupings: [],
};

function choices(over: Partial<CombinerShareState> = {}): CombinerShareState {
  return {
    year: 2026,
    districts: ['town/alpha', 'ud/beta-1'],
    factor: '1',
    act84: '0',
    density: '',
    statePlaced: '',
    poverty: '',
    el: '',
    school: '',
    enrollment: '',
    schoolIn: '',
    avg: '13497',
    povertyEstimate: false,
    elEstimate: false,
    ...over,
  };
}

describe('planCombiner', () => {
  it('asks for two districts, and builds nothing to show, when fewer are picked', () => {
    for (const districts of [[], ['town/alpha']]) {
      const plan = planCombiner(choices({ districts }), DATA);
      expect(plan).toEqual({ kind: 'too_few', message: 'Pick at least two districts that can be combined.', leftOut: [] });
    }
    expect(MIN_DISTRICTS_MESSAGE).toBe('Pick at least two districts that can be combined.');
  });

  it('runs on the districts that can be combined and lists the one the State withholds as left out', () => {
    const plan = planCombiner(choices({ districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'] }), DATA);
    expect(plan.kind).toBe('ready');
    if (plan.kind !== 'ready') return;
    expect(plan.members.map((m) => m.entity)).toEqual(['town/alpha', 'ud/beta-1']);
    expect(plan.leftOut).toEqual([
      { slug: 'ud/withheld-2', name: 'Withheld Union School District #2', reason: 'The State hides 1 of its student counts.' },
    ]);
  });

  it('has an empty leftOut when every pick can be combined', () => {
    const plan = planCombiner(choices(), DATA);
    expect(plan.kind).toBe('ready');
    if (plan.kind !== 'ready') return;
    expect(plan.leftOut).toEqual([]);
  });

  it('is too_few when only one pick can be combined, and says nothing about the boxes', () => {
    const plan = planCombiner(choices({ districts: ['town/alpha', 'ud/withheld-2'], factor: '' }), DATA);
    expect(plan).toEqual({
      kind: 'too_few',
      message: 'Pick at least two districts that can be combined.',
      leftOut: [
        { slug: 'ud/withheld-2', name: 'Withheld Union School District #2', reason: 'The State hides 1 of its student counts.' },
      ],
    });
  });

  it('is too_few when every pick is left out', () => {
    const plan = planCombiner(choices({ districts: ['ud/withheld-2', 'ud/nope'] }), DATA);
    expect(plan.kind).toBe('too_few');
    if (plan.kind !== 'too_few') return;
    expect(plan.leftOut.map((l) => l.slug)).toEqual(['ud/withheld-2', 'ud/nope']);
  });

  it('leaves out a slug the build does not know, with its own reason, instead of throwing', () => {
    const plan = planCombiner(choices({ districts: ['town/alpha', 'ud/beta-1', 'ud/nope'] }), DATA);
    expect(plan.kind).toBe('ready');
    if (plan.kind !== 'ready') return;
    expect(plan.members).toHaveLength(2);
    expect(plan.leftOut).toEqual([
      { slug: 'ud/nope', name: 'ud/nope', reason: 'This district is not in the data this page was built with.' },
    ]);
    const few = planCombiner(choices({ districts: ['town/alpha', 'ud/nope'] }), DATA);
    expect(few.kind).toBe('too_few');
    if (few.kind !== 'too_few') return;
    expect(few.leftOut).toEqual(plan.leftOut);
  });

  it('keeps left-out districts in pick order, and keeps ready members in pick order', () => {
    const plan = planCombiner(choices({ districts: ['ud/withheld-2', 'ud/beta-1', 'ud/nope', 'town/alpha'] }), DATA);
    if (plan.kind !== 'ready') throw new Error('expected a ready plan');
    expect(plan.members.map((m) => m.entity)).toEqual(['ud/beta-1', 'town/alpha']);
    expect(plan.leftOut.map((l) => l.slug)).toEqual(['ud/withheld-2', 'ud/nope']);
  });

  it('does not change the picks it was given', () => {
    const state = choices({ districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'] });
    planCombiner(state, DATA);
    expect(state.districts).toEqual(['town/alpha', 'ud/beta-1', 'ud/withheld-2']);
  });

  it('checks the boxes against the ready districts only: a small school in a left-out district is refused', () => {
    const plan = planCombiner(
      choices({ districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'], school: 'Hill School', enrollment: '40', schoolIn: 'ud/withheld-2' }),
      DATA,
    );
    expect(plan.kind).toBe('input');
    if (plan.kind !== 'input') return;
    expect(plan.items).toEqual([{ box: 'combiner-school-in', text: 'Pick which district the small school is in.' }]);
  });

  it('names a blank spending factor or Act 84 decrease rather than assuming one', () => {
    const plan = planCombiner(choices({ factor: '', act84: ' ' }), DATA);
    expect(plan.kind).toBe('input');
    if (plan.kind !== 'input') return;
    expect(plan.message).toBe('Fix these boxes first:');
    expect(plan.items).toEqual([
      { box: 'combiner-factor', text: 'The spending factor is blank. Put 1 in it to keep spending the same.' },
      { box: 'combiner-act84', text: 'The pooled Act 84 decrease is blank. Put 0 in it for no decrease.' },
    ]);
  });

  it('refuses a small school with no district to belong to', () => {
    const plan = planCombiner(choices({ school: 'Hill School', enrollment: '40' }), DATA);
    expect(plan.kind).toBe('input');
  });

  it('builds members from the data, using only the fiscal year and the one before', () => {
    const plan = planCombiner(choices({ school: 'Hill School', enrollment: '40', schoolIn: 'ud/beta-1' }), DATA);
    expect(plan.kind).toBe('ready');
    if (plan.kind !== 'ready') return;
    const [alpha, beta] = plan.members as [CombinerMember, CombinerMember];
    expect(alpha.membership.adm_years.map((y) => y.fiscal_year)).toEqual([2025, 2026]);
    expect(alpha.membership.small_schools).toEqual([]);
    expect(beta.membership.small_schools).toEqual([{ name: 'Hill School', average_two_year_enrollment: 40 }]);
    expect(beta.towns.map((t) => [t.town, t.cla])).toEqual([
      ['town/beta', 0.9],
      ['town/gamma', 1.1],
    ]);
    expect(plan.options.consolidation_factor).toBe(1);
    expect(plan.options.pooled_persons_per_square_mile).toBeNull();
    expect(plan.options.statewide_average_per_pupil).toBe(13497);
    expect(plan.options.town_districts['town/gamma']).toEqual(['ud/beta-1']);
  });
});

describe('planCombiner and the estimate flags', () => {
  it('passes a flagged count to the engine as estimated, and never state-placed', () => {
    const plan = planCombiner(
      choices({ poverty: '12', el: '3', statePlaced: '1', povertyEstimate: true, elEstimate: true }),
      DATA,
    );
    if (plan.kind === 'ready') {
      expect(plan.options.pooled_inputs_estimated).toEqual({ poverty_185_fpl: true, english_learners: true });
    } else {
      expect(plan.kind).toBe('ready');
    }
  });

  it('marks nothing estimated when the flags are off', () => {
    const plan = planCombiner(choices({ poverty: '12', el: '3', statePlaced: '1' }), DATA);
    if (plan.kind === 'ready') expect(plan.options.pooled_inputs_estimated).toEqual({});
    else expect(plan.kind).toBe('ready');
  });
});

describe('admYearsFor', () => {
  it('turns a withheld band into a blank, never its range', () => {
    const d = district('ud/x', 'X', ['town/x']);
    const withheld = { ...d, adm_years: [{ year: 2026, bands: { ...d.adm_years![0]!.bands, prekindergarten: band(null) } }] };
    expect(admYearsFor(withheld, 2026)[0]?.prekindergarten).toBeNull();
  });
});

describe('blank inputs name what blocks them', () => {
  it('a blank density and the unpublished counts each come back as a named reason', () => {
    const plan = planCombiner(choices(), DATA);
    expect(plan.kind).toBe('ready');
    if (plan.kind !== 'ready') return;
    const result = runCombiner(exampleParameters(), plan.members, plan.options);
    const reasons = blockerList(result, DATA);
    expect(reasons.some((r) => r.includes('population density') && r.includes('is blank'))).toBe(true);
    expect(reasons).toContain(
      'Alpha: the count of pupils at or below 185 percent of the federal poverty level was not published, and no pooled figure was entered.',
    );
    // Slugs are turned into names a reader knows.
    expect(reasons.every((r) => !r.includes('town/alpha'))).toBe(true);
    for (const row of result.towns) {
      expect(row.direction).toBeNull();
      expect(changeText(row)).toBe('not worked out');
      expect(row.notComputable).toMatch(/population density/);
    }
  });
});

describe('changeText', () => {
  const base: Omit<CombinerTownRow, 'delta' | 'direction'> = {
    town: 'town/alpha',
    district: 'town/alpha',
    cla: 1,
    today: null,
    pooled: null,
    notComputable: null,
  };

  it('says which way a rate moves, in words, with its sign', () => {
    expect(changeText({ ...base, delta: 0.0123, direction: 'up' })).toBe('+$0.0123 (goes up)');
    expect(changeText({ ...base, delta: -0.0123, direction: 'down' })).toBe('−$0.0123 (goes down)');
    expect(changeText({ ...base, delta: 0, direction: 'none' })).toBe('no change');
    expect(changeText({ ...base, delta: null, direction: null })).toBe('not worked out');
  });

  it('shows "no change" when a 1.00 floor holds both sides at the base rate', () => {
    // Two complete districts, each spending well under the example yield of
    // $10,000 per weighted pupil, so the spending adjustment is held at the
    // 1.00 floor both alone and pooled: the rate cannot move.
    const complete = (entity: string, pupils: number, spending: number, town: string): CombinerMember => ({
      entity,
      membership: {
        entity,
        adm_years: [2025, 2026].map((fiscal_year) => ({
          fiscal_year,
          prekindergarten: 0,
          kindergarten_through_5: pupils,
          grades_6_through_8: 0,
          grades_9_through_12: 0,
        })),
        state_placed_fte: 0,
        poverty_185_fpl: 0,
        english_learners: 0,
        persons_per_square_mile: 120,
        small_schools: [],
        source: 'test fixture',
      },
      education_spending: spending,
      act84_decrease: 0,
      towns: [{ town, cla: 1, cla_source: 'test fixture' }],
    });
    const result = runCombiner(
      exampleParameters(),
      [complete('town/alpha', 100, 500_000, 'town/alpha'), complete('town/omega', 300, 2_400_000, 'town/omega')],
      {
        consolidation_factor: 1,
        pooled_act84_decrease: 0,
        pooled_persons_per_square_mile: 120,
        statewide_average_per_pupil: 20_000,
        town_districts: {},
      },
    );
    expect(result.towns).toHaveLength(2);
    for (const row of result.towns) {
      expect(row.direction).toBe('none');
      expect(changeText(row)).toBe('no change');
    }
  });
});

describe('resultStatus', () => {
  // One short line for the role="status" region. The result itself is rebuilt on
  // every keystroke and is not live, so this line is all a screen reader hears.
  it('says what is missing when nothing is worked out', () => {
    expect(resultStatus(planCombiner(choices({ districts: ['town/alpha'] }), DATA), null)).toBe(MIN_DISTRICTS_MESSAGE);
    expect(resultStatus(planCombiner(choices({ districts: ['town/alpha', 'ud/withheld-2'] }), DATA), null)).toBe(
      `${MIN_DISTRICTS_MESSAGE} 1 district left out.`,
    );
    expect(resultStatus(planCombiner(choices({ factor: '' }), DATA), null)).toBe(
      'Not worked out. Some boxes need fixing first.',
    );
  });

  it('counts districts, towns, and the towns whose combined rate was worked out', () => {
    const plan = planCombiner(choices(), DATA);
    if (plan.kind !== 'ready') throw new Error('expected a ready plan');
    const result = runCombiner(exampleParameters(), plan.members, plan.options);
    expect(resultStatus(plan, result)).toBe('2 districts, 3 towns. Rate if combined worked out for 0 of 3 towns.');
  });

  it('says how many districts were left out, and says nothing extra when none were', () => {
    const plan = planCombiner(choices({ districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2', 'ud/nope'] }), DATA);
    if (plan.kind !== 'ready') throw new Error('expected a ready plan');
    const result = runCombiner(exampleParameters(), plan.members, plan.options);
    expect(resultStatus(plan, result)).toBe(
      '2 districts, 3 towns. Rate if combined worked out for 0 of 3 towns. 2 districts left out.',
    );
    const one = planCombiner(choices({ districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'] }), DATA);
    if (one.kind !== 'ready') throw new Error('expected a ready plan');
    expect(resultStatus(one, runCombiner(exampleParameters(), one.members, one.options))).toMatch(/ 1 district left out\.$/);
  });

  it('stays the same while a number is typed, so it is not read out on every keystroke', () => {
    const run = (factor: string) => {
      const plan = planCombiner(choices({ factor }), DATA);
      if (plan.kind !== 'ready') throw new Error('expected a ready plan');
      return resultStatus(plan, runCombiner(exampleParameters(), plan.members, plan.options));
    };
    expect(run('1')).toBe(run('1.05'));
  });
});

describe('names', () => {
  it('uses a town name for a town district, and the registry name for a union district', () => {
    expect(nameOf('town/alpha', DATA)).toBe('Alpha');
    expect(nameOf('ud/beta-1', DATA)).toBe('Beta Unified Union School District #1');
    expect(nameOf('ud/nope', DATA)).toBe('ud/nope');
  });

  it('title-cases a town label the State wrote in capitals, keeping a state code', () => {
    const shouting: CombinerData = {
      ...DATA,
      towns: {
        ...DATA.towns,
        'town/underhill-town': { label: 'UNDERHILL TOWN', cla: 1, cla_source: 'test', published_homestead_rate: null, districts: [] },
        'town/orford-nh': { label: 'ORFORD NH', cla: null, cla_source: null, published_homestead_rate: null, districts: [] },
      },
    };
    expect(nameOf('town/underhill-town', shouting)).toBe('Underhill Town');
    expect(nameOf('town/orford-nh', shouting)).toBe('Orford NH');
    expect(plainText('town/underhill-town: the common level of appraisal is not on file.', shouting)).toBe(
      'Underhill Town: the common level of appraisal is not on file.',
    );
  });

  it('rewrites slugs inside a sentence', () => {
    expect(plainText('not computable yet: rate blends more than one district (town/alpha, ud/beta-1)', DATA)).toBe(
      'not computable yet: rate blends more than one district (Alpha, Beta Unified Union School District #1)',
    );
  });
});

describe('the published student count, for scale', () => {
  it('sums every band for the page year, with no state-placed students and no averaging', () => {
    // Each fixture district has 10 + 100 + 50 + 40 = 200 pupils in FY2026.
    const scale = admScale(['town/alpha', 'ud/beta-1'], DATA);
    expect(scale).toEqual({ students: 400, year: 2026, complete: true });
    expect(admScaleText(scale)).toBe(
      'For scale: the districts you picked have about 400 students in all (average daily membership, FY2026, as published).',
    );
  });

  it('says "at least" when a band is withheld, and asks for districts when none are picked', () => {
    const data: CombinerData = {
      ...DATA,
      districts: {
        ...DATA.districts,
        'ud/beta-1': district('ud/beta-1', 'Beta', ['town/beta'], {
          adm_years: [{ year: 2026, bands: { prekindergarten: band(null), kindergarten_through_5: band(1200) } }],
        }),
      },
    };
    const scale = admScale(['town/alpha', 'ud/beta-1'], data);
    expect(scale).toEqual({ students: 1400, year: 2026, complete: false });
    expect(admScaleText(scale)).toMatch(/at least 1,400 students/);
    expect(admScaleText(scale)).toMatch(/not published/);
    expect(admScale([], DATA)).toBeNull();
    expect(admScale(['ud/nope'], DATA)).toBeNull();
    expect(admScaleText(null)).toMatch(/^Pick districts/);
  });
});

describe('the density of the picked districts\' towns', () => {
  const withCensus: CombinerData = {
    ...DATA,
    towns: {
      ...DATA.towns,
      'town/beta': { ...DATA.towns['town/beta']!, land_area_sq_mi: 20, population_2020: 400, population_2025: 440 },
      'town/gamma': { ...DATA.towns['town/gamma']!, land_area_sq_mi: 30, population_2020: 1100, population_2025: 1160 },
    },
  };

  it('sums people and land over the towns, rounded to a tenth, and shows both counts', () => {
    const d = combinedDensity(['ud/beta-1'], withCensus)!;
    expect(d).toMatchObject({ towns: 2, landSqMi: 50, density2020: 30, density2025: 32 });
    expect(combinedDensityText(d)).toMatch(/30 people per square mile.*July 1, 2025 estimate it is 32/);
  });

  it('counts a town once when two picked districts cover it', () => {
    const data: CombinerData = {
      ...withCensus,
      districts: { ...withCensus.districts, 'ud/also': district('ud/also', 'Also', ['town/beta']) },
    };
    expect(combinedDensity(['ud/beta-1', 'ud/also'], data)!.towns).toBe(2);
  });

  it('gives no figure, and names the towns, when any town has none', () => {
    const d = combinedDensity(['ud/beta-1', 'town/alpha'], withCensus)!;
    expect(d.density2020).toBeNull();
    expect(d.missing2020).toEqual(['Alpha']);
    expect(combinedDensityText(d)).toMatch(/Alpha has no land area or 2020 count on file, so nothing is filled in/);
    expect(combinedDensity([], withCensus)).toBeNull();
  });
});

describe('the State’s density figure for the picked districts’ towns (AOE file, land plus water)', () => {
  const STATE_DENSITY: NonNullable<CombinerData['state_density']> = {
    population_year: 2023,
    census_vintage: 2024,
    source: 'Agency of Education, Schools Sparsity and Population Density 2025',
    area: 'land_plus_water',
    water_source: '2023 Census Gazetteer, county subdivisions',
  };
  const fig = (municipality: string, population: number, land: number, water: number, part_of: string | null = null): Partial<CombinerTown> => ({
    state_population: population,
    state_land_sq_mi: land,
    state_water_sq_mi: water,
    state_municipality: municipality,
    state_part_of: part_of,
  });
  const withState: CombinerData = {
    ...DATA,
    state_density: STATE_DENSITY,
    towns: {
      ...DATA.towns,
      // Land 20 + water 5 and land 25 + water 0: 1500 people over 50 square miles is 30.
      'town/beta': { ...DATA.towns['town/beta']!, ...fig('Beta', 400, 20, 5) },
      'town/gamma': { ...DATA.towns['town/gamma']!, ...fig('Gamma', 1100, 25, 0) },
    },
  };

  it('stateDensity sums population over land plus water across the picks’ towns, each town once', () => {
    const d = stateDensity(['ud/beta-1'], withState)!;
    expect(d).toEqual({ towns: 2, municipalities: 2, density: 30, year: 2023, missing: [], villages: [] });
    // Over land alone it would be 1500 / 45 = 33.3.
    expect(d.density).not.toBe(33.3);
    const also: CombinerData = { ...withState, districts: { ...withState.districts, 'ud/also': district('ud/also', 'Also', ['town/beta']) } };
    expect(stateDensity(['ud/beta-1', 'ud/also'], also)).toMatchObject({ towns: 2, municipalities: 2, density: 30 });
    expect(stateDensityText(d)).toBe(
      'The State’s figure for the 2 towns the picked districts cover: 30 people per square mile. It uses the Census estimate of people on July 1, 2023, from the Agency of Education’s 2025 sparsity file. The area is measured the way the Agency of Education does, including lake water. The Census has since revised its 2023 estimates a little.',
    );
  });

  it('counts Barton once for Barton ID and Orleans ID, and names them in the note', () => {
    const data: CombinerData = {
      ...withState,
      districts: {
        ...withState.districts,
        'ud/lake': district('ud/lake', 'Lake Region', ['town/barton-id', 'town/orleans-id', 'town/glover']),
      },
      towns: {
        ...withState.towns,
        'town/barton-id': { label: 'Barton ID', cla: 1, cla_source: 't', published_homestead_rate: 1, districts: ['ud/lake'], ...fig('Barton', 2800, 40, 2, 'Barton') },
        'town/orleans-id': { label: 'Orleans ID', cla: 1, cla_source: 't', published_homestead_rate: 1, districts: ['ud/lake'], ...fig('Barton', 2800, 40, 2, 'Barton') },
        'town/glover': { label: 'Glover', cla: 1, cla_source: 't', published_homestead_rate: 1, districts: ['ud/lake'], ...fig('Glover', 1000, 38, 0) },
      },
    };
    const d = stateDensity(['ud/lake'], data)!;
    // Barton once: (2800 + 1000) / (42 + 38) = 47.5; counted twice it would be 6600 / 122 = 54.1.
    expect(d).toMatchObject({ towns: 3, municipalities: 2, density: 47.5 });
    expect(d.villages).toEqual([
      { village: 'Barton ID', town: 'Barton' },
      { village: 'Orleans ID', town: 'Barton' },
    ]);
    const text = stateDensityText(d);
    expect(text).toContain('The State’s figure for the 2 towns the picked districts cover: 47.5 people per square mile.');
    expect(text.endsWith(' Barton ID and Orleans ID are counted as part of Barton, because the file lists whole towns.')).toBe(true);
    // A village the page already names as its town (the real Barton ID is labelled "Barton") is not named again.
    const real = { ...d, villages: [{ village: 'Barton', town: 'Barton' }, { village: 'Orleans ID', town: 'Barton' }] };
    expect(stateDensityText(real).endsWith(' Orleans ID is counted as part of Barton, because the file lists whole towns.')).toBe(true);
    // A village whose town is also picked counts the town once (Wells River and Newbury).
    const newbury: CombinerData = {
      ...data,
      districts: { ...data.districts, 'ud/blue': district('ud/blue', 'Blue', ['town/wells-river']), 'ud/ox': district('ud/ox', 'Ox', ['town/newbury']) },
      towns: {
        ...data.towns,
        'town/wells-river': { label: 'Wells River', cla: 1, cla_source: 't', published_homestead_rate: 1, districts: ['ud/blue'], ...fig('Newbury', 2369, 64, 0.5, 'Newbury') },
        'town/newbury': { label: 'Newbury', cla: 1, cla_source: 't', published_homestead_rate: 1, districts: ['ud/ox'], ...fig('Newbury', 2369, 64, 0.5) },
      },
    };
    expect(stateDensity(['ud/blue', 'ud/ox'], newbury)).toMatchObject({ towns: 2, municipalities: 1, density: 36.7 });
    expect(stateDensityText(stateDensity(['ud/blue'], newbury)).endsWith(' Wells River is counted as part of Newbury, because the file lists whole towns.')).toBe(true);
  });

  it('says nothing is filled in, naming the towns, when a town has no state figure', () => {
    const d = stateDensity(['ud/beta-1', 'town/alpha'], withState)!;
    expect(d.density).toBeNull();
    expect(d.missing).toEqual(['Alpha']);
    expect(stateDensityText(d)).toBe(
      'The State’s figure for these 3 towns is not complete: Alpha has no figure in the Agency of Education’s file, so nothing is filled in. Enter your own estimate or leave it blank.',
    );
    const two = stateDensity(['ud/beta-1', 'town/alpha', 'ud/withheld-2'], withState)!;
    expect(stateDensityText(two)).toContain('Alpha, Delta have no figure');
  });

  it('gives null for no picks, and for a build with no State figures', () => {
    expect(stateDensity([], withState)).toBeNull();
    expect(stateDensity(['ud/beta-1'], DATA)).toBeNull();
    expect(stateDensityText(null)).toBe('Pick districts and this box can start from the State’s figure for their towns.');
  });

  it('uses only the ready picks', () => {
    const mixed: CombinerData = {
      fiscal_year: 2026,
      state_density: STATE_DENSITY,
      districts: {
        'town/a': district('town/a', 'A', ['town/a']),
        'town/b': district('town/b', 'B', ['town/b']),
        'town/c': district('town/c', 'C', ['town/c'], { blockers: ['No average daily membership (students counted) is available.'] }),
      },
      towns: Object.fromEntries(
        (
          [
            ['town/a', 100],
            ['town/b', 300],
            ['town/c', 1000],
          ] as const
        ).map(([slug, pop]) => [slug, { label: slug, cla: 1, cla_source: 't', published_homestead_rate: 1, districts: [slug], ...fig(slug, pop, 8, 2) }]),
      ),
      sus: {},
      groupings: [],
    };
    const picks = ['town/a', 'town/b', 'town/c'];
    expect(stateDensity(readyPicks(picks, mixed), mixed)?.density).toBe(20);
    expect(stateDensity(picks, mixed)?.density).not.toBe(20);
  });

  it('stateDensityText says the area includes lake water, and never says land only', () => {
    const texts = [
      stateDensityText(stateDensity(['ud/beta-1'], withState)),
      stateDensityText(stateDensity(['ud/beta-1', 'town/alpha'], withState)),
      stateDensityText(null),
    ];
    expect(texts[0]).toContain('measured the way the Agency of Education does, including lake water');
    for (const t of texts) {
      expect(t).not.toMatch(/land( area)? only|not water|Census figure/i);
      expect(t).not.toMatch(/\bAOE\b/);
    }
  });
});

describe('the State’s density figure on the real build', () => {
  const file = fileURLToPath(new URL('../generated/combiner.json', import.meta.url));
  const load = (ctx: { skip: (m: string) => never }): CombinerData => {
    if (!existsSync(file)) ctx.skip('site/src/generated/combiner.json is missing: run `npm run build:data` to test the real districts');
    return JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
  };
  /** Every study group and supervisory union, with its listed districts (the plan's 70 pools). */
  const pools = (real: CombinerData): Array<[string, string[]]> =>
    [
      ...real.groupings.map((g): [string, string[]] => [`Group ${g.number}`, g.members]),
      ...Object.entries(real.sus).map(([slug, s]): [string, string[]] => [slug, s.districts]),
    ]
      .map(([name, members]): [string, string[]] => [name, members.filter((m) => m in real.districts && isListed(m, real))])
      .filter(([, members]) => members.some((m) => (real.districts[m]?.towns.length ?? 0) > 0));
  const pool = (real: CombinerData, name: string): string[] => pools(real).find(([n]) => n === name)?.[1] ?? [];

  it('Grand Isle SU 38.8, Group 13 94.7, Addison Northwest SU 53.6, Orleans Central SU 32.7', (ctx) => {
    const real = load(ctx);
    const density = (name: string) => stateDensity(pool(real, name), real)?.density;
    expect(density('su/grand-isle')).toBe(38.8);
    expect(density('Group 13')).toBe(94.7);
    expect(density('su/addison-northwest')).toBe(53.6);
    expect(density('su/orleans-central')).toBe(32.7);
    const orleans = stateDensityText(stateDensity(pool(real, 'su/orleans-central'), real));
    expect(orleans).toContain('July 1, 2023');
    expect(orleans).toContain('Orleans ID is counted as part of Barton, because the file lists whole towns.');
  });

  it('divides by land plus water: Grand Isle SU is 38.8, not the land-only 91.8', (ctx) => {
    const real = load(ctx);
    const picks = pool(real, 'su/grand-isle');
    expect(stateDensity(picks, real)?.density).toBe(38.8);
    // The same towns over land alone, each municipality once.
    const seen = new Map<string, CombinerTown>();
    for (const d of picks) for (const t of real.districts[d]!.towns) seen.set(real.towns[t]!.state_municipality!, real.towns[t]!);
    const people = [...seen.values()].reduce((a, t) => a + t.state_population!, 0);
    const land = [...seen.values()].reduce((a, t) => a + t.state_land_sq_mi!, 0);
    expect(Math.round((people / land) * 10) / 10).toBe(91.8);
  });

  it('against today’s Census 2020 figure: the band moves only for Grand Isle SU and Addison Northwest SU, and 8 blank pools are filled', (ctx) => {
    const real = load(ctx);
    const all = pools(real);
    expect(all).toHaveLength(70);
    const moved: string[] = [];
    const filled: Record<string, number> = {};
    const blank: string[] = [];
    for (const [name, members] of all) {
      const before = combinedDensity(members, real)?.density2020 ?? null;
      const after = stateDensity(members, real)?.density ?? null;
      if (after === null) blank.push(name);
      else if (before === null) filled[name] = after;
      else if (sparsityBand(before) !== sparsityBand(after)) moved.push(`${name}: ${before} -> ${after}`);
    }
    expect(blank).toEqual([]);
    expect(moved.sort()).toEqual(['su/addison-northwest: 65.9 -> 53.6', 'su/grand-isle: 89.2 -> 38.8']);
    // The plan named 5 (the village towns with no Census row: Wells River, Orleans ID, North
    // Bennington). Its probe read a blank figure as band 0, so it missed 3 more blank boxes whose
    // new figure is also over 100: Group 4 (North Bennington) and Group 14 / Essex Westford SU
    // (Essex Junction has no Census 2020 row).
    expect(filled).toEqual({
      'Group 4': 112,
      'Group 10': 36.8,
      'Group 12': 38.5,
      'Group 14': 311.4,
      'su/essex-westford': 311.4,
      'su/southwest-vermont': 95.5,
      'su/orange-east': 39.4,
      'su/orleans-central': 32.7,
    });
    expect(combinedDensity(pool(real, 'Group 13'), real)?.density2020).toBe(99);
  });
});

describe('the town-level estimate for lower-income and English-learner counts', () => {
  const cell = (c: TownCount | null): Partial<CombinerTown> => ({ ell_sy25: c, frl_sy25: c });
  const hidden = { status: 'suppressed' as const, low: 0, high: 10 };
  const build = (cells: Record<string, TownCount | null>): CombinerData => ({
    ...DATA,
    towns: {
      ...DATA.towns,
      ...Object.fromEntries(Object.entries(cells).map(([slug, c]) => [slug, { ...DATA.towns[slug]!, ...cell(c) }])),
    },
  });

  it('sums published cells; nothing withheld means the sum is also the upper bound', () => {
    const e = combinedSubgroupEstimate(['ud/beta-1'], build({ 'town/beta': { value: 12 }, 'town/gamma': { value: 30 } }), 'ell')!;
    expect(e).toMatchObject({ sum: 42, withheld: [], missing: [], upperBound: 42 });
    expect(subgroupEstimateText(e, 'ell')).not.toMatch(/at least/i);
  });

  it('adds up to 10 for each bounded withheld town to the upper bound', () => {
    const e = combinedSubgroupEstimate(['ud/beta-1'], build({ 'town/beta': { value: 12 }, 'town/gamma': hidden }), 'ell')!;
    expect(e).toMatchObject({ sum: 12, withheld: ['Gamma'], upperBound: 22 });
    expect(subgroupEstimateText(e, 'ell')).toMatch(/at least 12.*up to 22/s);
  });

  it('gives no upper bound for a complement-suppressed cell', () => {
    const e = combinedSubgroupEstimate(['ud/beta-1'], build({ 'town/beta': { value: 12 }, 'town/gamma': { status: 'suppressed' } }), 'frl')!;
    expect(e.upperBound).toBeNull();
    expect(subgroupEstimateText(e, 'frl')).toMatch(/at least 12/);
    expect(subgroupEstimateText(e, 'frl')).toMatch(/no upper limit/i);
  });

  it('is 0 and says "at least 0" when every town is withheld', () => {
    const e = combinedSubgroupEstimate(['ud/beta-1'], build({ 'town/beta': hidden, 'town/gamma': hidden }), 'ell')!;
    expect(e).toMatchObject({ sum: 0, upperBound: 20 });
    expect(subgroupEstimateText(e, 'ell')).toMatch(/at least 0/);
  });

  it('names a town with no record, still gives the sum, and gives no upper bound', () => {
    const e = combinedSubgroupEstimate(['ud/beta-1'], build({ 'town/beta': { value: 12 }, 'town/gamma': null }), 'ell')!;
    expect(e).toMatchObject({ sum: 12, missing: ['Gamma'], upperBound: null });
    expect(subgroupEstimateText(e, 'ell')).toMatch(/Gamma/);
  });

  it('counts a town once when two picked districts cover it, and rounds off float noise', () => {
    const data = build({ 'town/beta': { value: 502.55000000000007 }, 'town/gamma': { value: 1 } });
    data.districts['ud/also'] = district('ud/also', 'Also', ['town/beta']);
    expect(combinedSubgroupEstimate(['ud/beta-1', 'ud/also'], data, 'ell')!.sum).toBe(503.55);
  });

  it('gives nothing when no towns are picked', () => {
    expect(combinedSubgroupEstimate([], DATA, 'ell')).toBeNull();
    expect(subgroupEstimateText(null, 'ell')).toMatch(/^Pick districts/);
  });

  it('adds the lunch caveat for FRL only, and the residency caveat for both', () => {
    const e = combinedSubgroupEstimate(['ud/beta-1'], build({ 'town/beta': { value: 1 }, 'town/gamma': { value: 1 } }), 'frl')!;
    expect(subgroupEstimateText(e, 'frl')).toMatch(/not the same as the 185 percent poverty count/);
    expect(subgroupEstimateText(e, 'frl')).toMatch(/live in/);
    expect(subgroupEstimateText(e, 'ell')).not.toMatch(/185 percent/);
    expect(subgroupEstimateText(e, 'ell')).toMatch(/live in/);
  });
});

describe('a school line', () => {
  it('gives the numbers and the small-test result without calling it eligibility', () => {
    const line = schoolLine({
      name: 'Tiny School',
      grades: 'K,1,2',
      average_enrollment: 24,
      average_grade_size: 8,
      small_screen_met: true,
      blank_reason: null,
    });
    expect(line).toBe('Tiny School: grades K,1,2; 24 students on average, 8 per grade; under 12 per grade.');
    expect(line).not.toMatch(/qualif|eligible/i);
  });

  it('says why a number is blank', () => {
    expect(
      schoolLine({ name: 'X', grades: null, average_enrollment: null, average_grade_size: null, small_screen_met: null, blank_reason: 'not in the fall count' }),
    ).toBe("X: grades not listed; average grade size not worked out (not in the fall count); can't tell.");
  });
});

describe('planCombiner: each input problem names its box', () => {
  const FACTOR_BLANK = 'The spending factor is blank. Put 1 in it to keep spending the same.';
  const FACTOR_RANGE = 'The spending factor must be a number above 0, like 1 or 0.95.';
  const ACT84_BLANK = 'The pooled Act 84 decrease is blank. Put 0 in it for no decrease.';
  const ACT84_RANGE = 'The pooled Act 84 decrease must be 0 or more, in dollars per $100, like 0.05.';

  function items(over: Partial<CombinerShareState>): Array<{ box: string | null; text: string }> {
    const plan = planCombiner(choices(over), DATA);
    if (plan.kind !== 'input') throw new Error(`expected an input plan, got ${plan.kind}`);
    expect(JSON.stringify(plan)).not.toContain('NaN');
    return [...plan.items];
  }

  it('names the spending factor box when it is blank', () => {
    expect(items({ factor: '' })).toEqual([{ box: 'combiner-factor', text: FACTOR_BLANK }]);
    expect(items({ factor: '   ' })).toEqual([{ box: 'combiner-factor', text: FACTOR_BLANK }]);
  });

  it('gives the "above 0" text for a factor of 0, a negative factor, and a non-number', () => {
    for (const factor of ['0', '-1', '-0.5', 'abc', '1.2.3']) {
      expect(items({ factor })).toEqual([{ box: 'combiner-factor', text: FACTOR_RANGE }]);
    }
  });

  it('accepts commas and a leading $ in a number, and a small positive factor', () => {
    expect(planCombiner(choices({ factor: '0.01', avg: '$13,497' }), DATA).kind).toBe('ready');
  });

  it('names the Act 84 box when it is blank, negative or not a number; 0 is fine', () => {
    expect(items({ act84: '' })).toEqual([{ box: 'combiner-act84', text: ACT84_BLANK }]);
    for (const act84 of ['-0.01', 'x']) expect(items({ act84 })).toEqual([{ box: 'combiner-act84', text: ACT84_RANGE }]);
    expect(planCombiner(choices({ act84: '0' }), DATA).kind).toBe('ready');
  });

  it('names the density box for a bad or negative number, and lets it be blank', () => {
    const text = 'Population density must be a number of people per square mile, 0 or more.';
    for (const density of ['abc', '-3']) expect(items({ density })).toEqual([{ box: 'combiner-density', text }]);
    expect(planCombiner(choices({ density: '' }), DATA).kind).toBe('ready');
    expect(planCombiner(choices({ density: '0' }), DATA).kind).toBe('ready');
  });

  it('names the box of each pooled count that is bad or negative, and lets each be blank', () => {
    const cases = [
      ['statePlaced', 'combiner-state-placed', 'state-placed students'],
      ['poverty', 'combiner-poverty', 'students from lower-income homes'],
      ['el', 'combiner-el', 'English learners'],
    ] as const;
    for (const [field, box, what] of cases) {
      for (const bad of ['abc', '-1']) {
        expect(items({ [field]: bad })).toEqual([{ box, text: `The pooled count of ${what} must be a number, 0 or more.` }]);
      }
      expect(planCombiner(choices({ [field]: '' }), DATA).kind).toBe('ready');
      expect(planCombiner(choices({ [field]: '0' }), DATA).kind).toBe('ready');
    }
  });

  it('names the average box for a bad, zero or negative average, and lets it be blank', () => {
    const text = 'The statewide average must be a dollar amount above 0.';
    for (const avg of ['abc', '0', '-5']) expect(items({ avg })).toEqual([{ box: 'combiner-avg', text }]);
    expect(planCombiner(choices({ avg: '' }), DATA).kind).toBe('ready');
  });

  it('names the school box when an enrollment has no school name', () => {
    expect(items({ school: '', enrollment: '40' })).toEqual([
      { box: 'combiner-school', text: 'Give the small school a name, or clear its enrollment.' },
    ]);
  });

  it('names the school-in box when a school has no district', () => {
    const text = 'Pick which district the small school is in.';
    expect(items({ school: 'Hill School', enrollment: '40' })).toEqual([{ box: 'combiner-school-in', text }]);
    expect(items({ school: 'Hill School', enrollment: '40', schoolIn: 'ud/nope' })).toEqual([{ box: 'combiner-school-in', text }]);
  });

  it('names the enrollment box for a bad or negative enrollment, and lets it be blank', () => {
    const text = 'The small school’s enrollment must be a number of students, 0 or more.';
    for (const enrollment of ['many', '-2']) {
      expect(items({ school: 'Hill School', schoolIn: 'ud/beta-1', enrollment })).toEqual([{ box: 'combiner-enrollment', text }]);
    }
    const blank = planCombiner(choices({ school: 'Hill School', schoolIn: 'ud/beta-1', enrollment: '' }), DATA);
    expect(blank.kind).toBe('ready');
  });

  it('lists every problem, each with its own box, in the order of the form', () => {
    const got = items({
      factor: '0',
      act84: '',
      density: 'x',
      statePlaced: 'x',
      poverty: 'x',
      el: 'x',
      avg: 'x',
      school: 'Hill',
      schoolIn: 'ud/beta-1',
      enrollment: 'x',
    });
    expect(got.map((i) => i.box)).toEqual([
      'combiner-factor',
      'combiner-act84',
      'combiner-density',
      'combiner-state-placed',
      'combiner-poverty',
      'combiner-el',
      'combiner-avg',
      'combiner-enrollment',
    ]);
    expect(got.every((i) => i.text.length > 0)).toBe(true);
  });

  it('still reports the boxes when some picks are left out', () => {
    const plan = planCombiner(choices({ districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'], factor: '' }), DATA);
    expect(plan.kind).toBe('input');
    if (plan.kind !== 'input') return;
    expect(plan.items.map((i) => i.box)).toEqual(['combiner-factor']);
  });
});

describe('planCombiner: several small schools', () => {
  const school2 = (over: Partial<{ school: string; enrollment: string; schoolIn: string }>, row = 2) => ({
    row,
    school: '',
    enrollment: '',
    schoolIn: '',
    ...over,
  });

  function ready(over: Partial<CombinerShareState>, data: CombinerData = DATA): [CombinerMember, CombinerMember] {
    const plan = planCombiner(choices(over), data);
    if (plan.kind !== 'ready') throw new Error(`expected a ready plan, got ${JSON.stringify(plan)}`);
    return plan.members as [CombinerMember, CombinerMember];
  }

  function problems(over: Partial<CombinerShareState>): Array<{ box: string | null; text: string }> {
    const plan = planCombiner(choices(over), DATA);
    if (plan.kind !== 'input') throw new Error(`expected an input plan, got ${plan.kind}`);
    return [...plan.items];
  }

  it('sends each school to the district its own row names', () => {
    const [alpha, beta] = ready({
      school: 'Hill School',
      enrollment: '40',
      schoolIn: 'ud/beta-1',
      extraSchools: [school2({ school: 'Oak School', enrollment: '30', schoolIn: 'town/alpha' })],
    });
    expect(alpha.membership.small_schools).toEqual([{ name: 'Oak School', average_two_year_enrollment: 30, row: 2 }]);
    // Row 1 is passed as it always was, with no row: the engine numbers it 1 as the first of its district's schools.
    expect(beta.membership.small_schools).toEqual([{ name: 'Hill School', average_two_year_enrollment: 40 }]);
  });

  it('sends two schools in one district to it, in row order, each with its row', () => {
    const [alpha, beta] = ready({
      school: 'Hill School',
      enrollment: '40',
      schoolIn: 'ud/beta-1',
      extraSchools: [school2({ school: 'Pine School', enrollment: '', schoolIn: 'ud/beta-1' }, 3)],
    });
    expect(alpha.membership.small_schools).toEqual([]);
    expect(beta.membership.small_schools).toEqual([
      { name: 'Hill School', average_two_year_enrollment: 40 },
      { name: 'Pine School', average_two_year_enrollment: null, row: 3 },
    ]);
    // Row 1 blank: rows 2 and 3 each keep their row.
    const [, onlyExtra] = ready({
      extraSchools: [
        school2({ school: 'Pine School', enrollment: '20', schoolIn: 'ud/beta-1' }, 3),
        school2({ school: 'Oak School', enrollment: '30', schoolIn: 'ud/beta-1' }),
      ],
    });
    expect(onlyExtra.membership.small_schools).toEqual([
      { name: 'Oak School', average_two_year_enrollment: 30, row: 2 },
      { name: 'Pine School', average_two_year_enrollment: 20, row: 3 },
    ]);
  });

  it('takes an enrollment of 0, on row 1 or row 2, as 0 students with no problem', () => {
    const [alpha, beta] = ready({
      school: 'Hill School',
      enrollment: '0',
      schoolIn: 'ud/beta-1',
      extraSchools: [school2({ school: 'Oak School', enrollment: '0', schoolIn: 'town/alpha' })],
    });
    expect(alpha.membership.small_schools).toEqual([{ name: 'Oak School', average_two_year_enrollment: 0, row: 2 }]);
    expect(beta.membership.small_schools).toEqual([{ name: 'Hill School', average_two_year_enrollment: 0 }]);
  });

  it('asks row 2 for a name, at its name box as row 1 does, when it has an enrollment and no name', () => {
    expect(problems({ extraSchools: [school2({ school: '  ', enrollment: '40', schoolIn: 'ud/beta-1' })] })).toEqual([
      { box: 'combiner-school-2', text: 'Give small school 2 a name, or clear its enrollment.' },
    ]);
    // A row with only a district, or nothing, is not a school and asks for nothing.
    expect(ready({ extraSchools: [school2({ schoolIn: 'ud/beta-1' })] }).every((m) => m.membership.small_schools.length === 0)).toBe(true);
  });

  it('asks row 2 for its district, at its district box, when it has none or one that is not picked or left out', () => {
    const text = 'Pick which district small school 2 is in.';
    for (const schoolIn of ['', 'ud/nope', 'ud/withheld-2']) {
      expect(
        problems({
          districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'],
          extraSchools: [school2({ school: 'Oak School', enrollment: '30', schoolIn })],
        }),
        schoolIn,
      ).toEqual([{ box: 'combiner-school-in-2', text }]);
    }
  });

  it('flags the district of a linked row 2 that names a district the link did not pick (Review Focus 5)', () => {
    const { state } = decodeCombiner(
      'y=2026&d=town/alpha,ud/beta-1&factor=1&act84=0&avg=13497&school_2=Oak%20School&school_in_2=ud/withheld-2',
      new Set(Object.keys(DATA.districts)),
    );
    const plan = planCombiner(state, DATA);
    expect(plan).toEqual({
      kind: 'input',
      message: 'Fix these boxes first:',
      items: [{ box: 'combiner-school-in-2', text: 'Pick which district small school 2 is in.' }],
    });
  });

  it('names row 2’s enrollment box for a bad or negative enrollment, and lets it be blank', () => {
    const text = 'Small school 2’s enrollment must be a number of students, 0 or more.';
    for (const enrollment of ['-1', 'many']) {
      expect(problems({ extraSchools: [school2({ school: 'Oak School', enrollment, schoolIn: 'ud/beta-1' })] }), enrollment).toEqual([
        { box: 'combiner-enrollment-2', text },
      ]);
    }
    const [, beta] = ready({ extraSchools: [school2({ school: 'Oak School', enrollment: '1,2', schoolIn: 'ud/beta-1' })] });
    expect(beta.membership.small_schools).toEqual([{ name: 'Oak School', average_two_year_enrollment: 12, row: 2 }]);
  });

  it('refuses a name repeated in one district, at the later row’s name box (Review Focus 1)', () => {
    expect(
      problems({
        school: 'Hill School',
        enrollment: '40',
        schoolIn: 'ud/beta-1',
        extraSchools: [
          school2({ school: 'Oak School', enrollment: '30', schoolIn: 'ud/beta-1' }),
          school2({ school: ' hill school ', enrollment: '20', schoolIn: 'ud/beta-1' }, 3),
        ],
      }),
    ).toEqual([{ box: 'combiner-school-3', text: 'Small school 3 and small school 1 have the same name and district. List each school only once.' }]);
  });

  it('refuses a name repeated in another district too: the pooled math would show two rows that look the same', () => {
    const text = 'Small school 2 and small school 1 have the same name. Give each one a different name. For example, add its town to the name.';
    // Blank enrollments: the case whose two "extra weight (enrollment blank)" rows would look the same in the pool.
    expect(
      problems({ school: 'Hill School', schoolIn: 'ud/beta-1', extraSchools: [school2({ school: ' hill  school', schoolIn: 'town/alpha' })] }),
    ).toEqual([{ box: 'combiner-school-2', text }]);
    // With enrollments as well: one rule for the whole pool.
    expect(
      problems({
        school: 'Hill School',
        enrollment: '40',
        schoolIn: 'ud/beta-1',
        extraSchools: [school2({ school: 'Hill School', enrollment: '20', schoolIn: 'town/alpha' })],
      }),
    ).toEqual([{ box: 'combiner-school-2', text }]);
    // Different names in the two districts are fine.
    const [alpha, beta] = ready({
      school: 'Hill School',
      enrollment: '40',
      schoolIn: 'ud/beta-1',
      extraSchools: [school2({ school: 'Hill View School', enrollment: '20', schoolIn: 'town/alpha' })],
    });
    expect(alpha.membership.small_schools).toEqual([{ name: 'Hill View School', average_two_year_enrollment: 20, row: 2 }]);
    expect(beta.membership.small_schools).toEqual([{ name: 'Hill School', average_two_year_enrollment: 40 }]);
  });

  it('lists each row’s problem in row order, after the other boxes, and keeps row 1’s words', () => {
    expect(
      problems({
        avg: 'x',
        school: '',
        enrollment: '5',
        extraSchools: [
          school2({ school: 'Pine School', enrollment: '-3', schoolIn: 'ud/beta-1' }, 4),
          school2({ school: 'Oak School', enrollment: '30' }),
        ],
      }),
    ).toEqual([
      { box: 'combiner-avg', text: 'The statewide average must be a dollar amount above 0.' },
      { box: 'combiner-school', text: 'Give the small school a name, or clear its enrollment.' },
      { box: 'combiner-school-in-2', text: 'Pick which district small school 2 is in.' },
      { box: 'combiner-enrollment-4', text: 'Small school 4’s enrollment must be a number of students, 0 or more.' },
    ]);
  });

  it('reads no row and raises no problem when every pick has AOE’s published weights (Review Focus 3)', () => {
    const longTerm = {
      bands: { prekindergarten: 1, kindergarten_through_5: 5, grades_6_through_8: 3, grades_9_through_12: 2 },
      total: 11,
      fiscal_year: 2026,
      source: 'AOE FY2026 weighting file',
      includes_state_placed: true,
    };
    const weights = {
      grade: { prekindergarten: 0, grades_6_through_8: 0, grades_9_through_12: 0 },
      poverty: 1, english_learner: 0, sparsity: 0, small_school: 0, ltwadm: 11, source: 'AOE FY2026 weighting file',
    };
    const both = (d: CombinerDistrict): CombinerDistrict => ({ ...d, adm_long_term: longTerm, aoe_weights: weights });
    const data: CombinerData = {
      ...DATA,
      districts: { ...DATA.districts, 'town/alpha': both(DATA.districts['town/alpha']!), 'ud/beta-1': both(DATA.districts['ud/beta-1']!) },
    };
    const members = ready(
      {
        school: 'Hill School',
        enrollment: 'x',
        schoolIn: 'ud/beta-1',
        extraSchools: [
          school2({ school: '', enrollment: '40' }),
          school2({ school: 'Oak School', enrollment: '30', schoolIn: 'ud/nope' }, 3),
          school2({ school: 'Pine School', enrollment: '30', schoolIn: 'town/alpha' }, 4),
        ],
      },
      data,
    );
    for (const m of members) expect(m.membership.small_schools, m.entity).toEqual([]);
  });

  it('weights every named school, each on its own row’s slot, only where the pooled density is at or under the ceiling (Review Focus 4)', () => {
    const params = exampleParameters();
    const ceiling = params.parameters.get('weights.small_school.density_ceiling')?.value as number;
    const over = {
      school: 'Hill School',
      enrollment: '40',
      schoolIn: 'ud/beta-1',
      extraSchools: [school2({ school: 'Oak School', enrollment: '30', schoolIn: 'town/alpha' })],
    };
    const schoolNodes = (density: number) => {
      const plan = planCombiner(choices({ ...over, density: String(density) }), DATA);
      if (plan.kind !== 'ready') throw new Error(plan.kind);
      const result = runCombiner(params, plan.members, plan.options);
      return result.pooled.membership.demographicWeightIncrements
        .filter((n) => n.label.startsWith('Additional weighting for the small school'))
        .map((n) => [n.label, tagOf(result.ctx, n.inputs[0]!)?.slot]);
    };
    expect(schoolNodes(ceiling)).toEqual([
      ['Additional weighting for the small school Oak School', 'small_school_enrollment_2'],
      ['Additional weighting for the small school Hill School', 'small_school_enrollment'],
    ]);
    expect(schoolNodes(ceiling + 1)).toEqual([]);
  });
});

describe('blockedReason', () => {
  const withheld = (n: number): string[] =>
    ['prekindergarten', 'grades 6 through 8', 'kindergarten through grade 5', 'grades 9 through 12']
      .slice(0, n)
      .map((band) => `Average daily membership for ${band} in 2026 is withheld by the state.`);
  const NO_ADM = 'No average daily membership (students counted) is available.';
  const NO_SPEND = 'No published education spending.';
  const d = (blockers: string[]) => district('ud/x', 'X', ['town/x'], { blockers });

  it('counts the withheld student counts', () => {
    expect(blockedReason(d(withheld(4)))).toBe('The State hides 4 of its student counts.');
    expect(blockedReason(d(withheld(1)))).toBe('The State hides 1 of its student counts.');
    expect(blockedReason(d(withheld(2)))).toBe('The State hides 2 of its student counts.');
  });

  it('says there is no student count at all when the State has none', () => {
    expect(blockedReason(d([NO_ADM]))).toBe('The State has no student count for it.');
    expect(blockedReason(d([NO_ADM, NO_SPEND]))).toBe('The State has no student count for it.');
  });

  it('counts withheld counts even when spending is also missing, as the real data has both', () => {
    expect(blockedReason(d([...withheld(2), NO_SPEND]))).toBe('The State hides 2 of its student counts.');
  });

  it('says the spending is missing when that is the only problem', () => {
    expect(blockedReason(d([NO_SPEND]))).toBe('The State has no education spending figure for it.');
  });
});

describe('blockedReason on the real districts', () => {
  const file = fileURLToPath(new URL('../generated/combiner.json', import.meta.url));
  const SKIP = 'site/src/generated/combiner.json is missing: run `npm run build:data` to test the real districts';

  it('reads the real withheld and no-count blockers', (ctx) => {
    if (!existsSync(file)) ctx.skip(SKIP);
    const real = JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
    // Barstow's 4 hidden town-sum counts block nothing now: it runs on AOE's long-term counts (Q27).
    const barstow = real.districts['ud/barstow-49'];
    expect(barstow?.blockers).toEqual([]);
    expect(barstow?.adm_long_term?.source).toBe('AOE FY2026 weighting file');

    // The 9 left with no count at all also have no spending figure; the count reason comes first.
    const noCount = Object.values(real.districts).filter((x) =>
      x.blockers.includes('No average daily membership (students counted) is available.'),
    );
    expect(noCount).toHaveLength(9);
    for (const x of noCount) expect(blockedReason(x)).toBe('The State has no student count for it.');
  });

  it('gives every blocked real district a count or spending reason, never "hides 0"', (ctx) => {
    if (!existsSync(file)) ctx.skip(SKIP);
    const real = JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
    const blocked = Object.values(real.districts).filter((x) => x.blockers.length > 0);
    expect(blocked.length).toBeGreaterThan(0);
    for (const x of blocked) {
      const withheldCount = x.blockers.filter((b) => b.endsWith('is withheld by the state.')).length;
      const reason = blockedReason(x);
      if (x.blockers.some((b) => b.startsWith('No average daily membership'))) {
        expect(reason).toBe('The State has no student count for it.');
      } else if (x.blockers.length === 1 && x.blockers[0] === 'No published education spending.') {
        // Ferdinand and Somerset: AOE counts, but no spending figure.
        expect(reason).toBe('The State has no education spending figure for it.');
      } else {
        expect(withheldCount).toBeGreaterThan(0);
        expect(reason).toBe(`The State hides ${withheldCount} of its student counts.`);
      }
    }
  });
});

describe('readyPicks', () => {
  it('keeps the picks that can be combined, in pick order, and drops withheld and unknown slugs', () => {
    expect(readyPicks(['ud/withheld-2', 'ud/beta-1', 'ud/nope', 'town/alpha'], DATA)).toEqual(['ud/beta-1', 'town/alpha']);
    expect(readyPicks([], DATA)).toEqual([]);
  });

  it('agrees with the members planCombiner runs on', () => {
    const picks = ['town/alpha', 'ud/withheld-2', 'ud/beta-1', 'ud/nope'];
    const plan = planCombiner(choices({ districts: picks }), DATA);
    if (plan.kind !== 'ready') throw new Error('expected a ready plan');
    expect(plan.members.map((m) => m.entity)).toEqual(readyPicks(picks, DATA));
  });
});

describe('leftOutText', () => {
  it('names each district with its own reason', () => {
    expect(leftOutText([])).toBe('');
    expect(
      leftOutText([
        { slug: 'town/averill', name: 'Averill', reason: 'The State hides 4 of its student counts.' },
        { slug: 'ud/nope', name: 'ud/nope', reason: 'This district is not in the data this page was built with.' },
      ]),
    ).toBe(
      'Left out: Averill (The State hides 4 of its student counts); ud/nope (This district is not in the data this page was built with).',
    );
  });
});

describe('the boxes the page fills from the picks use the ready picks only', () => {
  // Two ready districts and one the State withholds, each in its own town, with
  // different land and people, so a density that wrongly includes the third differs.
  function town(land: number, pop: number, slug: string): CombinerTown {
    return {
      label: slug,
      cla: 1,
      cla_source: 'test',
      published_homestead_rate: 1,
      land_area_sq_mi: land,
      population_2020: pop,
      population_2025: pop,
      ell_sy25: { value: 1 },
      frl_sy25: { value: 10 },
      districts: [slug],
    };
  }
  const MIXED: CombinerData = {
    fiscal_year: 2026,
    districts: {
      'town/a': district('town/a', 'A', ['town/a']),
      'town/b': district('town/b', 'B', ['town/b']),
      'town/c': district('town/c', 'C', ['town/c'], { blockers: ['No average daily membership (students counted) is available.'] }),
    },
    towns: { 'town/a': town(10, 100, 'town/a'), 'town/b': town(10, 300, 'town/b'), 'town/c': town(10, 1000, 'town/c') },
    sus: {},
    groupings: [],
  };
  const picks = ['town/a', 'town/b', 'town/c'];

  it('computes the density from the ready members, not the left-out district', () => {
    expect(combinedDensity(readyPicks(picks, MIXED), MIXED)?.density2020).toBe(20);
    expect(combinedDensity(picks, MIXED)?.density2020).not.toBe(20);
  });

  it('computes the lower-income and English-learner estimates from the ready members only', () => {
    expect(combinedSubgroupEstimate(readyPicks(picks, MIXED), MIXED, 'frl')?.sum).toBe(20);
    expect(combinedSubgroupEstimate(readyPicks(picks, MIXED), MIXED, 'ell')?.sum).toBe(2);
  });

  it('gives the student-count scale of the ready members only', () => {
    const ready = admScale(readyPicks(picks, MIXED), MIXED);
    expect(ready?.students).toBe(2 * 200);
    expect(ready?.complete).toBe(true);
    expect(admScale(picks, MIXED)?.students).toBe(3 * 200);
  });
});

describe('the real alburgh / arlington / averill example', () => {
  const file = fileURLToPath(new URL('../generated/combiner.json', import.meta.url));

  it('works out density from alburgh and arlington alone when averill is left out', (ctx) => {
    if (!existsSync(file)) ctx.skip('site/src/generated/combiner.json is missing: run `npm run build:data` to test the real districts');
    const real = JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
    const picks = ['town/alburgh', 'town/arlington', 'town/averill'];
    expect(real.districts['town/averill']?.blockers.length).toBeGreaterThan(0);
    expect(readyPicks(picks, real)).toEqual(['town/alburgh', 'town/arlington']);
    const members = combinedDensity(['town/alburgh', 'town/arlington'], real)?.density2020;
    expect(members).toBe(64.2);
    expect(combinedDensity(readyPicks(picks, real), real)?.density2020).toBe(members);
    expect(combinedDensity(picks, real)?.density2020).not.toBe(members);
  });
});

describe('AOE FY2026 long-term counts (Q27, Q33)', () => {
  const AOE = {
    bands: { prekindergarten: 5, kindergarten_through_5: 100.25, grades_6_through_8: 40, grades_9_through_12: 0 },
    total: 145.25,
    fiscal_year: 2026,
    source: 'AOE FY2026 weighting file',
    includes_state_placed: true,
  } as const;
  const withAoe = district('ud/aoe-1', 'Aoe Union School District #1', ['town/beta'], {
    adm_long_term: AOE,
    // A hidden town-sum count is kept for display only.
    adm_years: [{ year: 2026, bands: { prekindergarten: band(null), kindergarten_through_5: band(100), grades_6_through_8: band(50), grades_9_through_12: band(40) } }],
  });
  const data: CombinerData = { ...DATA, districts: { ...DATA.districts, 'ud/aoe-1': withAoe } };

  it('passes AOE long-term counts to the engine and no adm_years', () => {
    const m = toMember(withAoe, data, null);
    expect(m.membership.adm_years).toEqual([]);
    expect(m.membership.long_term).toEqual({ bands: AOE.bands, source: 'AOE FY2026 weighting file', includes_state_placed: true });
    // In the lowest-counts mode too: AOE's counts are never swapped for limits.
    expect(toMember(withAoe, data, null, 'lower_limits').membership.long_term).toEqual(m.membership.long_term);
    // A district without them keeps its yearly counts and no long_term.
    const plain = toMember(data.districts['town/alpha']!, data, null);
    expect(plain.membership.long_term).toBeUndefined();
    expect(plain.membership.adm_years.map((y) => y.fiscal_year)).toEqual([2025, 2026]);
  });

  it('admScale uses the AOE total and calls it complete', () => {
    const scale = admScale(['ud/aoe-1'], data);
    expect(scale).toEqual({ students: 145.25, year: 2026, complete: true, longTerm: 'all' });
    expect(admScaleText(scale)).toBe(
      'For scale: the districts you picked have about 145 students in all (the State’s long-term count for FY2026, from the AOE FY2026 weighting file).',
    );
    // Mixed with a town-sum district: both added, the text keeps today's words.
    const mixed = admScale(['ud/aoe-1', 'town/alpha'], data);
    expect(mixed).toEqual({ students: 145.25 + 200, year: 2026, complete: true, longTerm: 'some' });
    expect(admScaleText(mixed)).toBe(admScaleText({ students: 345.25, year: 2026, complete: true }));
    // Without AOE counts the scale is as before (no longTerm key).
    expect(admScale(['town/alpha'], data)).toEqual({ students: 200, year: 2026, complete: true });
  });

  it('passes AOE’s published amounts and counts to the engine, and no school', () => {
    const weights = {
      grade: { prekindergarten: -2.5, grades_6_through_8: 14.4, grades_9_through_12: 0 },
      poverty: 30.12,
      english_learner: 4.4,
      sparsity: 21.79,
      small_school: 6.5,
      ltwadm: 220,
      source: 'AOE FY2026 weighting file',
    };
    const published = district('ud/aoe-1', 'Aoe Union School District #1', ['town/beta'], {
      adm_long_term: AOE,
      aoe_weights: weights,
      poverty_185_fpl: 29.25,
      english_learners: 2,
    });
    const school = { name: 'Hilltop School', average_two_year_enrollment: 40 };
    const m = toMember(published, { ...data, districts: { ...data.districts, 'ud/aoe-1': published } }, school);
    expect(m.membership.published_weights).toEqual({ ...weights, source: 'AOE FY2026 weighting file' });
    expect(m.membership.poverty_185_fpl).toBe(29.25);
    expect(m.membership.english_learners).toBe(2);
    // The visitor's school is not passed: AOE's small-school amount already holds the district's schools.
    expect(m.membership.small_schools).toEqual([]);
    expect(m.membership.persons_per_square_mile).toBeNull();
    // A district without AOE's amounts keeps the visitor's school and passes no published amounts.
    const plain = toMember(withAoe, data, school);
    expect(plain.membership.published_weights).toBeUndefined();
    expect(plain.membership.small_schools).toEqual([school]);
  });
});

describe('not-listed districts (Q28, Q32)', () => {
  // Gore is ready by its own data but not listed: only the not-listed mark keeps it out.
  const gore = district('town/gore', 'GORE', ['town/gore', 'town/beta']);
  const data: CombinerData = {
    ...DATA,
    districts: { ...DATA.districts, 'town/gore': gore },
    towns: {
      ...DATA.towns,
      'town/beta': { ...DATA.towns['town/beta']!, districts: ['town/gore', 'ud/beta-1'] },
      'town/gore': { label: 'Gore', cla: 1, cla_source: 'test', published_homestead_rate: null, districts: ['town/gore'] },
    },
    not_listed: [{ entity: 'town/gore', why: 'no_town_government' }],
  };

  it('isListed and isUsable say no for a not-listed district; older data lists every district', () => {
    expect(isListed('town/gore', data)).toBe(false);
    expect(isListed('town/alpha', data)).toBe(true);
    const { not_listed: _drop, ...older } = data;
    expect(isListed('town/gore', older)).toBe(true);
    expect(isUsable(gore, 'published', data)).toBe(false);
    expect(isUsable(gore, 'lower_limits', data)).toBe(false);
    expect(isUsable(gore)).toBe(true);
    expect(readyPicks(['town/gore', 'town/alpha', 'ud/beta-1'], data)).toEqual(['town/alpha', 'ud/beta-1']);
    expect(blockedReason(gore, 'published', data)).toBe(NOT_LISTED_REASON);
    expect(lowerLimitAvailable({ ...data, districts: { ...data.districts, 'town/gore': { ...gore, blockers: ['x'], lower_limit_ok: true } } })).toBe(false);
  });

  it('townDistricts leaves the not-listed district out of every town', () => {
    const towns = townDistricts(data);
    expect(towns['town/beta']).toEqual(['ud/beta-1']);
    expect(towns['town/gore']).toEqual([]);
    expect(towns['town/alpha']).toEqual(['town/alpha']);
  });

  it('a link that picks a not-listed district runs without it and names the reason', () => {
    const plan = planCombiner(choices({ districts: ['town/gore', 'town/alpha', 'ud/beta-1'] }), data);
    expect(plan.kind).toBe('ready');
    if (plan.kind !== 'ready') return;
    expect(plan.members.map((m) => m.entity)).toEqual(['town/alpha', 'ud/beta-1']);
    expect(plan.leftOut).toEqual([{ slug: 'town/gore', name: 'Gore', reason: NOT_LISTED_REASON }]);
    expect(plan.options.town_districts['town/beta']).toEqual(['ud/beta-1']);
    expect(leftOutText(plan.leftOut)).toBe('Left out: Gore (It is not listed: it has no school district budget of its own).');
  });

  describe('on the real data', () => {
    const file = fileURLToPath(new URL('../generated/combiner.json', import.meta.url));
    const SKIP = 'site/src/generated/combiner.json is missing: run `npm run build:data` to test the not-listed districts';
    const load = (ctx: { skip: (message: string) => never }): CombinerData => {
      if (!existsSync(file)) ctx.skip(SKIP);
      return JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
    };
    const paid = { statePlaced: '0', poverty: '0', el: '0', density: '60' };

    it('townDistricts drops not-listed districts, so Fairfield is served by Maple Run alone and Norwich by Norwich', (ctx) => {
      const real = load(ctx);
      // The records still say two districts each; only the engine's view drops the not-listed one.
      expect(real.towns['town/fairfield']?.districts).toEqual(['town/fairfield', 'ud/maple-run-57']);
      expect(real.towns['town/norwich']?.districts).toEqual(['town/norwich', 'ud/dresden-interstate-union-school']);
      const towns = townDistricts(real);
      expect(towns['town/fairfield']).toEqual(['ud/maple-run-57']);
      expect(towns['town/norwich']).toEqual(['town/norwich']);
      const shared = Object.values(towns).filter((list) => list.length > 1);
      expect(shared).toHaveLength(42);
    });

    it('a link that picks town/fairfield shows it left out with the not-listed reason', (ctx) => {
      const real = load(ctx);
      const plan = planCombiner(choices({ districts: ['town/fairfield', 'ud/maple-run-57', 'town/alburgh'], ...paid }), real);
      expect(plan.kind).toBe('ready');
      if (plan.kind !== 'ready') return;
      expect(plan.leftOut).toEqual([{ slug: 'town/fairfield', name: 'Fairfield', reason: NOT_LISTED_REASON }]);
      // Fairfield's town row is no longer refused as a blend of two districts: Maple Run alone serves it.
      const row = runCombiner(exampleParameters(), plan.members, plan.options).towns.find((t) => t.town === 'town/fairfield');
      expect(row).toBeDefined();
      expect(row!.notComputable ?? '').not.toMatch(/more than one district/);
      expect(row!.pooled).not.toBeNull();
    });

    it('Norwich’s town row is worked out when Norwich is picked (its budget covers its Dresden share, Q41)', (ctx) => {
      const real = load(ctx);
      const plan = planCombiner(choices({ districts: ['town/norwich', 'town/alburgh'], ...paid }), real);
      if (plan.kind !== 'ready') throw new Error(`expected a ready plan, got ${plan.kind}`);
      const row = runCombiner(exampleParameters(), plan.members, plan.options).towns.find((t) => t.town === 'town/norwich');
      expect(row!.notComputable ?? '').not.toMatch(/more than one district/);
      expect(row!.pooled).not.toBeNull();
    });
  });
});
