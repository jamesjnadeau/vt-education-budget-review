import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import {
  computeWeightedMembership,
  createContext,
  demographicCounts,
  parseParameterSet,
  weightedMembershipFromComponents,
  type MembershipInput,
  type PublishedComponents,
} from './index.ts';
import { syntheticParameters } from './testing/synthetic.ts';

const YEARS = [
  { fiscal_year: 2025, poverty_185_fpl: 100, english_learners: 10 },
  { fiscal_year: 2026, poverty_185_fpl: 120, english_learners: 20 },
] as const;

describe('demographicCounts (synthetic weights)', () => {
  it('two_year averages the two years; single_year takes the newest', () => {
    const ctx = createContext(syntheticParameters());
    const two = demographicCounts(ctx, YEARS, 'two_year', 'test');
    expect(two.poverty.value).toBe(110);
    expect(two.englishLearners.value).toBe(15);
    expect(two.poverty.label).toBe('Pupils in poverty, average of FY2025 and FY2026');
    expect(two.englishLearners.label).toBe('English learner pupils, average of FY2025 and FY2026');

    const one = demographicCounts(ctx, YEARS, 'single_year', 'test');
    expect(one.poverty.value).toBe(120);
    expect(one.englishLearners.value).toBe(20);
    expect(one.poverty.label).toBe('Pupils in poverty, FY2026 only (how AOE worked it out)');
  });

  it('two_year with a missing prior-year count has no value and says why', () => {
    const ctx = createContext(syntheticParameters());
    const r = demographicCounts(
      ctx,
      [{ fiscal_year: 2025, poverty_185_fpl: null, english_learners: 10 }, YEARS[1]],
      'two_year',
      'test',
    );
    expect(r.poverty.value).toBeNull();
    expect(r.poverty.blockers.length).toBeGreaterThan(0);
    expect(r.poverty.status).toBe('missing_input');
    // The EL count is complete, so it still averages.
    expect(r.englishLearners.value).toBe(15);
    // single_year does not need the prior year.
    const one = demographicCounts(
      ctx,
      [{ fiscal_year: 2025, poverty_185_fpl: null, english_learners: null }, YEARS[1]],
      'single_year',
      'test',
    );
    expect(one.poverty.value).toBe(120);
  });

  it('two_year with only one year supplied is not a silent single-year number', () => {
    const ctx = createContext(syntheticParameters());
    const r = demographicCounts(ctx, [YEARS[1]], 'two_year', 'test');
    expect(r.poverty.value).toBeNull();
    expect(r.poverty.blockers.length).toBeGreaterThan(0);
  });

  it('follows the long-term membership window parameter', () => {
    const ctx = createContext(syntheticParameters({ overrides: { 'membership.long_term_membership_years': 3 } }));
    const r = demographicCounts(
      ctx,
      [{ fiscal_year: 2024, poverty_185_fpl: 90, english_learners: 0 }, ...YEARS],
      'two_year',
      'test',
    );
    expect(r.poverty.value).toBe(310 / 3);
    expect(r.poverty.label).toBe('Pupils in poverty, average of FY2024 and FY2025 and FY2026');
  });
});

describe('demographicCounts window slicing', () => {
  it('with 3 years supplied and a 2-year window, averages only the last two', () => {
    const ctx = createContext(syntheticParameters());
    const r = demographicCounts(
      ctx,
      [{ fiscal_year: 2024, poverty_185_fpl: 1000, english_learners: 500 }, ...YEARS],
      'two_year',
      'test',
    );
    expect(r.poverty.value).toBe(110);
    expect(r.englishLearners.value).toBe(15);
    expect(r.poverty.label).toBe('Pupils in poverty, average of FY2025 and FY2026');
  });
});

describe('computeWeightedMembership window slicing (synthetic weights)', () => {
  it('with 3 years of counts and a 2-year window, averages only the last two', () => {
    const band = { prekindergarten: 0, kindergarten_through_5: 100, grades_6_through_8: 0, grades_9_through_12: 0 };
    const r = computeWeightedMembership(createContext(syntheticParameters()), {
      entity: 'Test',
      adm_years: [
        { fiscal_year: 2024, ...band, poverty_185_fpl: 1000, english_learners: 500 },
        { fiscal_year: 2025, ...band, poverty_185_fpl: 100, english_learners: 10 },
        { fiscal_year: 2026, ...band, poverty_185_fpl: 120, english_learners: 20 },
      ],
      state_placed_fte: 0,
      poverty_185_fpl: null,
      english_learners: null,
      persons_per_square_mile: 200,
      small_schools: [],
      source: 'test',
    });
    // 100 + 110*1 + 15*2
    expect(r.total.value).toBe(240);
  });
});

describe('computeWeightedMembership with per-year counts (synthetic weights)', () => {
  const base: MembershipInput = {
    entity: 'Test',
    adm_years: [
      { fiscal_year: 2025, prekindergarten: 0, kindergarten_through_5: 100, grades_6_through_8: 0, grades_9_through_12: 0, poverty_185_fpl: 100, english_learners: 10 },
      { fiscal_year: 2026, prekindergarten: 0, kindergarten_through_5: 100, grades_6_through_8: 0, grades_9_through_12: 0, poverty_185_fpl: 120, english_learners: 20 },
    ],
    state_placed_fte: 0,
    poverty_185_fpl: null,
    english_learners: null,
    persons_per_square_mile: 200,
    small_schools: [],
    source: 'test',
  };

  it('defaults to the two-year average (synthetic weights: poverty 1, EL 2)', () => {
    const r = computeWeightedMembership(createContext(syntheticParameters()), base);
    // 100 + 110*1 + 15*2
    expect(r.total.value).toBe(240);
  });

  it('single_year uses the newest year only', () => {
    const r = computeWeightedMembership(createContext(syntheticParameters()), {
      ...base,
      demographic_count_method: 'single_year',
    });
    // 100 + 120*1 + 20*2
    expect(r.total.value).toBe(260);
  });

  it('a missing count blocks the two-year total instead of falling back', () => {
    const years = base.adm_years.map((y, i) => (i === 0 ? { ...y, poverty_185_fpl: null } : y));
    const r = computeWeightedMembership(createContext(syntheticParameters()), { ...base, adm_years: years });
    expect(r.total.value).toBeNull();
    expect(r.total.blockers.length).toBeGreaterThan(0);
  });

  it('without per-year counts, the top-level single values are used as before', () => {
    const plain = base.adm_years.map(({ poverty_185_fpl: _p, english_learners: _e, ...rest }) => rest);
    const r = computeWeightedMembership(createContext(syntheticParameters()), {
      ...base,
      adm_years: plain,
      poverty_185_fpl: 120,
      english_learners: 20,
    });
    expect(r.total.value).toBe(260);
  });
});

// ---------------------------------------------------------------------------
// Real districts. Literals are the output of the Task 2 parsers
// (tools/src/aoe/weighting/parse.ts parseFy26 / parseFy25) run on
//   intake/aoe-weighting/fy2026/FY26 Weighting FINAL summary.xlsx
//   intake/aoe-weighting/fy2025/F.17.-F.18.-District-Level-Data.xlsx
// per FY26 member row: lt_adm, grade_weighted (= prek + middle + secondary
// weighted amounts), sparsity_weighted, small_school_weighted, poverty_count,
// el_count; and the FY25 district poverty / EL totals. Float noise in the
// parsers' sums is rounded away (to hundredths).
// model does not import from tools/, so they are pasted here.
// ---------------------------------------------------------------------------
type Row = PublishedComponents['rows'][number];
const row = (
  lt_adm: number,
  grade_weighted: number,
  sparsity_weighted: number,
  small_school_weighted: number,
  poverty_count: number,
  el_count: number,
): Row => ({ lt_adm, grade_weighted, sparsity_weighted, small_school_weighted, poverty_count, el_count });

const REAL: Record<string, { components: PublishedComponents; single: number; two: number }> = {
  U014: {
    single: 2935.85,
    two: 2881.43,
    components: {
      entity: 'U014',
      fiscal_year: 2026,
      source: 'AOE FY26 Weighting FINAL summary; FY25 F.17-F.18 District-Level-Data',
      rows: [
        row(874.74, 331.73, 0, 0, 661.25, 15),
        row(120.29, 45.68, 0, 0, 83, 0),
        row(165.08, 62.7, 0, 0, 129.3, 1),
        row(181.14, 68.96, 0, 0, 109.35, 0),
        row(16.65, 6.35, 0, 0, 10, 0),
      ],
      prior_year_counts: { poverty_185_fpl: 904.15, english_learners: 9 },
    },
  },
  T005: {
    single: 635.53,
    two: 628.08,
    components: {
      entity: 'T005',
      fiscal_year: 2026,
      source: 'AOE FY26 Weighting FINAL summary; FY25 F.17-F.18 District-Level-Data',
      rows: [row(354.67, 45.17, 24.83, 0, 202.3, 1)],
      prior_year_counts: { poverty_185_fpl: 184.8, english_learners: 2.25 },
    },
  },
  U080: {
    single: 192.43,
    two: 178.01,
    components: {
      entity: 'U080',
      fiscal_year: 2026,
      source: 'AOE FY26 Weighting FINAL summary; FY25 F.17-F.18 District-Level-Data',
      rows: [row(44.46, 8.18, 6.67, 0, 29.01, 0), row(52.5, 7.84, 7.88, 0, 34, 0)],
      prior_year_counts: { poverty_185_fpl: 35, english_learners: 0 },
    },
  },
  U061: {
    single: 1938.61,
    two: 1941.11,
    components: {
      entity: 'U061',
      fiscal_year: 2026,
      source: 'AOE FY26 Weighting FINAL summary; FY25 F.17-F.18 District-Level-Data',
      rows: [
        row(532.41, 55.37, 37.27, 0, 213.26, 5),
        row(254.92, 26.65, 17.84, 0, 74.43, 1.4),
        row(181.25, 25.97, 12.69, 0, 76.5, 2),
        row(225.04, 35.18, 15.75, 0, 109, 4),
      ],
      prior_year_counts: { poverty_185_fpl: 483.85, english_learners: 10 },
    },
  },
};

describe('weightedMembershipFromComponents (real FY2026 districts)', () => {
  const paramsFile = fileURLToPath(new URL('../parameters/fy2026.yaml', import.meta.url));
  const params = parseParameterSet(parseYaml(readFileSync(paramsFile, 'utf8')));

  for (const [id, { components, single, two }] of Object.entries(REAL)) {
    it(`${id}: single_year ${single}, two_year ${two}`, () => {
      const s = weightedMembershipFromComponents(createContext(params), components, 'single_year');
      expect(s.method).toBe('single_year');
      expect(s.total.value).toBe(single);
      const t = weightedMembershipFromComponents(createContext(params), components, 'two_year');
      expect(t.method).toBe('two_year');
      expect(t.total.value).toBe(two);
    });
  }

  it('reads the weights from the parameter set, not from a constant', () => {
    const doubled = syntheticParameters(); // poverty 1, EL 2: a different answer
    const r = weightedMembershipFromComponents(createContext(doubled), REAL.T005!.components, 'single_year');
    // 354.67 + 45.17 + 24.83 + 202.3*1 + 1*2
    expect(r.total.value).toBe(628.97);
  });

  it('two_year with no prior-year count has no value and a blocker', () => {
    const c = { ...REAL.T005!.components, prior_year_counts: { poverty_185_fpl: null, english_learners: 2.25 } };
    const r = weightedMembershipFromComponents(createContext(params), c, 'two_year');
    expect(r.total.value).toBeNull();
    expect(r.total.blockers.length).toBeGreaterThan(0);
    // single_year is unaffected by the missing prior year.
    expect(weightedMembershipFromComponents(createContext(params), c, 'single_year').total.value).toBe(635.53);
  });
});
