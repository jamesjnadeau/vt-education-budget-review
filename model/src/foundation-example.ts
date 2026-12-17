/**
 * SYNTHETIC foundation parameters and price series, for example mode and tests.
 *
 * Nothing here is Vermont law or BEA data. Every value is a round number
 * chosen so a reader can check the arithmetic by hand, and every citation says
 * SYNTHETIC. The keys are exactly the keys of model/parameters/fy2030-foundation.yaml
 * (a test holds that), so the engine reads the same names in example mode and
 * in a live mode. The real file is unverified; this set is marked verified so
 * the engine computes from it, which is what makes example mode show numbers.
 */

import type { DeflatorRecord } from './deflator.ts';
import type { Citation, Parameter, ParameterSet } from './types.ts';

const SYNTHETIC_CITATION: Citation = {
  statute: 'SYNTHETIC TEST FIXTURE: not a statutory value and not Vermont law',
  session_law: null,
  source_url: null,
  quote: null,
  verified: true,
  verified_date: '2000-01-01',
  verified_by: 'illustrative example',
};

type Entry = readonly [key: string, value: number, unit: string, description: string];

const ENTRIES: readonly Entry[] = [
  ['foundation_formula.base_amount', 10_000, 'usd_per_pupil', 'the foundation base amount per pupil, in fiscal year 2025 dollars'],
  ['foundation_formula.categorical_base_amount', 5_000, 'usd_per_pupil', 'the categorical base amount per pupil'],
  ['foundation_formula.weights.prekindergarten', -0.5, 'multiplier', 'the prekindergarten weight under the new formula'],
  ['foundation_formula.weights.poverty_185_fpl', 1, 'multiplier', 'the economic disadvantage weight under the new formula'],
  ['foundation_formula.weights.english_learner.level_1', 2, 'multiplier', 'the English learner weight for pupils assessed at Level 1'],
  ['foundation_formula.weights.english_learner.level_2_3', 1, 'multiplier', 'the English learner weight for pupils assessed at Level 2 or 3'],
  ['foundation_formula.weights.english_learner.level_4', 0.5, 'multiplier', 'the English learner weight for pupils assessed at Level 4'],
  ['foundation_formula.weights.english_learner.level_5_6', 0.1, 'multiplier', 'the English learner weight for pupils assessed at Level 5 or 6'],
  ['foundation_formula.weights.english_learner.newcomer_slife', 0.5, 'multiplier', 'the added weight for English learners who are Newcomer or SLIFE'],
  ['foundation_formula.weights.special_education.category_a', 1, 'multiplier', 'the special education weight for Category A'],
  ['foundation_formula.weights.special_education.category_b', 2, 'multiplier', 'the special education weight for Category B'],
  ['foundation_formula.weights.special_education.category_c', 3, 'multiplier', 'the special education weight for Category C'],
  ...[2030, 2031, 2032, 2033, 2034].map(
    (fy): Entry => [
      `foundation_formula.supplemental_cap_share.fy${fy}`,
      0.1,
      'ratio',
      `the cap on supplemental district spending in fiscal year ${fy}, as a share of base amount times long-term membership`,
    ],
  ),
  ...(
    [
      [2030, 0.8],
      [2031, 0.6],
      [2032, 0.4],
      [2033, 0.2],
    ] as const
  ).map(
    ([fy, share]): Entry => [
      `foundation_formula.phase_in.share.fy${fy}`,
      share,
      'ratio',
      `the share of the transition gap added in fiscal year ${fy}`,
    ],
  ),
];

/** The synthetic foundation parameters: fiscal year 2030, verified, SYNTHETIC citations. */
export function exampleFoundationParameters(): ParameterSet {
  const parameters = new Map<string, Parameter>();
  for (const [key, value, unit, description] of ENTRIES) {
    parameters.set(key, {
      key,
      value,
      unit,
      description,
      citation: SYNTHETIC_CITATION,
      applies_to: null,
      range: null,
      contingent: false,
      is_law: true,
      structural_note: null,
    });
  }
  return {
    fiscal_year: 2030,
    status: 'draft',
    note: 'ILLUSTRATIVE EXAMPLE. Not Vermont law.',
    parameters,
    inputs: new Map(),
  };
}

/**
 * A synthetic price series: fiscal year 2025 at 100, fiscal year 2026 at 110,
 * and one quarter of fiscal year 2027 at 120 (so 2027 is incomplete and 2026
 * is the latest full year). Round numbers, so a restated dollar is easy to check.
 */
export function exampleDeflator(): DeflatorRecord {
  const quarters: Record<string, number> = {};
  for (const key of ['2024Q3', '2024Q4', '2025Q1', '2025Q2']) quarters[key] = 100;
  for (const key of ['2025Q3', '2025Q4', '2026Q1', '2026Q2']) quarters[key] = 110;
  quarters['2026Q3'] = 120;
  return {
    series: {
      id: 'SYNTHETIC',
      table: 'SYNTHETIC',
      name: 'SYNTHETIC price series (not BEA data)',
      base: 'fiscal year 2025 = 100',
    },
    released: '2000-01-01',
    credit: 'SYNTHETIC example series. Not BEA data.',
    source: 'SYNTHETIC (model/src/foundation-example.ts)',
    quarters,
  };
}
