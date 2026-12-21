/**
 * A matrix of calculation trees for the wizard's tests.
 *
 * Each scenario builds the weighted-membership tree and the tax tree the way
 * `recompute()` in `model-tool.ts` does (the block that starts
 * `const ctx = createContext(parameters)`, down to `townRate`), from the same
 * kind of parameter set, with one thing changed. The tag test walks every
 * scenario, so a node shape that only turns up in one year or one combination
 * of boxes is still checked. The three `foundation card` scenarios also build
 * the compare card on top (`buildFoundation`), as `recompute()` will.
 *
 * Test-only: it reads the parameter files from disk.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildFoundation,
  computeWeightedMembership,
  createContext,
  exampleDeflator,
  exampleFoundationParameters,
  FOUNDATION_YEARS,
  mergeParameterSets,
  type AdmYear,
  type CalcNode,
  type DeflatorRecord,
  type FoundationBoxValues,
  type FoundationResult,
  input,
  type InputEstimate,
  mean,
  perWeightedPupil,
  sum,
  tag,
  townRate,
  type EngineContext,
  type MembershipInput,
  type MembershipResult,
  type Parameter,
  type ParameterSet,
  type TownRateResult,
} from '@vt-budget/model';
import { listParameterFiles, loadParameterFile } from '@vt-budget/model/parameters';

import { districtInputEstimates } from '../district-inputs.ts';
import { exampleParameters, SPENDING_INPUT_TAG } from '../model-tool.ts';
import { editedBoxes, membershipParts, stateLoadInEffect, type StateLoad, type StateParts } from '../state-parts.ts';
import { boxTexts, readerFor } from './matrix-reader.ts';

export interface MatrixScenario {
  readonly name: string;
  readonly ctx: EngineContext;
  /** The nodes the page reads: the membership roots, then the billed rate. */
  readonly roots: readonly CalcNode[];
  /** The results the page shows, for tests that pin values. */
  readonly result: {
    readonly membership: MembershipResult;
    readonly perPupil: CalcNode;
    readonly rate: TownRateResult;
  };
  /** What the scenario was built from, so a test can build it again with one box changed. */
  readonly parameters: ParameterSet;
  readonly boxes: Boxes;
  /**
   * The foundation formula's tree on top of the page's nodes (every year, FY2030 to FY2034), or null for a
   * scenario that has none. When it is set, `roots` also holds the roots of every year, so a walk from
   * `roots` reaches the `compare` nodes; ask `compare.rootsFor(year)` for one year's box.
   */
  readonly compare: FoundationResult | null;
  /** The card boxes and price series the foundation tree was built from, or null. */
  readonly foundation: FoundationSetup | null;
}

/** What the compare card adds to a scenario: its three boxes and the price series. */
export interface FoundationSetup {
  readonly boxes: FoundationBoxValues;
  readonly series: DeflatorRecord | null;
}

/** The scenario built again from its parameter set and `boxes`. */
export function rebuild(scenario: MatrixScenario, boxes: Boxes): MatrixScenario {
  return build(scenario.name, scenario.parameters, boxes, scenario.foundation ?? undefined);
}

/**
 * `boxes` with the form box `id` filled with a plausible number, as a reader
 * typing it would leave it: the figure from the filled scenario, and no
 * "use suggestion" estimate on it. The small school's enrollment also names
 * the school, since the form weighs no unnamed school.
 */
export function fillBox(boxes: Boxes, id: string): Boxes {
  const estimates = new Map(boxes.estimates ?? []);
  estimates.delete(id);
  const out = { ...boxes, estimates };
  const band = /^(prek|k5|g68|g912)-([12])$/.exec(id);
  if (band) {
    const key = band[1] as keyof Boxes['earlier'];
    const year = band[2] === '1' ? 'earlier' : 'later';
    return { ...out, [year]: { ...boxes[year], [key]: FILLED[year][key] } };
  }
  switch (id) {
    case 'state-placed':
      return { ...out, statePlaced: FILLED.statePlaced };
    case 'econ':
      return { ...out, poverty: FILLED.poverty };
    case 'el':
      return { ...out, english: FILLED.english };
    case 'econ-prior':
      return { ...out, povertyEarlier: 25 };
    case 'el-prior':
      return { ...out, englishEarlier: 4 };
    case 'density':
      return { ...out, density: FILLED.density };
    case 'small-school-enrollment':
      return { ...out, smallSchoolName: boxes.smallSchoolName || 'Hill School', smallSchoolEnrollment: 80 };
    case 'prior-year-membership':
      return { ...out, priorYear: FILLED.priorYear };
    case 'spending':
      return { ...out, spending: FILLED.spending };
    case 'cla':
      return { ...out, cla: FILLED.cla };
    case 'statewide-avg':
      return { ...out, statewideAverage: FILLED.statewideAverage };
    case 'capital-reserve':
      return { ...out, capitalReserve: 100_000 };
    case 'bond-exclusion':
      return { ...out, bondExclusion: 50_000 };
    case 'act84-decrease':
      return { ...out, act84Decrease: FILLED.act84Decrease };
    default:
      throw new Error(`fillBox: no number box ${id}`);
  }
}

/** What the form's boxes hold. `null` is a blank box. */
export interface Boxes {
  readonly earlier: { readonly prek: number | null; readonly k5: number | null; readonly g68: number | null; readonly g912: number | null };
  readonly later: { readonly prek: number | null; readonly k5: number | null; readonly g68: number | null; readonly g912: number | null };
  readonly statePlaced: number | null;
  readonly poverty: number | null;
  readonly english: number | null;
  /** Older-year counts. `undefined` leaves the adjusted boxes out, as every year but FY2026-adjusted does. */
  readonly povertyEarlier?: number | null;
  readonly englishEarlier?: number | null;
  readonly density: number | null;
  readonly smallSchoolName: string;
  readonly smallSchoolEnrollment: number | null;
  readonly priorYear: number | null;
  readonly spending: number | null;
  /** The town's common level of appraisal, as a ratio. */
  readonly cla: number | null;
  readonly statewideAverage: number | null;
  readonly capitalReserve: number | null;
  readonly bondExclusion: number | null;
  /** Read only in a year whose parameter file has the Act 84 transition. */
  readonly act84Decrease: number | null;
  /** Boxes filled from a "use suggestion" checkbox, by form id, as `recompute()` keeps them. */
  readonly estimates?: ReadonlyMap<string, InputEstimate>;
  /**
   * A loaded FY2026 district's published parts and what the load wrote into the count's boxes, as
   * the island keeps it (`computeModel`'s `stateLoad`). Absent for every scenario but the district one.
   */
  readonly stateLoad?: StateLoad;
}

/** The page's made-up starting counts, plus figures for the boxes that start blank. */
const FILLED: Boxes = {
  earlier: { prek: 10, k5: 100, g68: 50, g912: 50 },
  later: { prek: 20, k5: 200, g68: 100, g912: 100 },
  statePlaced: 0,
  poverty: 30,
  english: 5,
  density: 20,
  smallSchoolName: '',
  smallSchoolEnrollment: null,
  priorYear: 300,
  spending: 3_370_000,
  cla: 0.8,
  statewideAverage: exampleParameters().inputs.get('statewide_average_per_pupil')?.value ?? null,
  capitalReserve: null,
  bondExclusion: null,
  act84Decrease: 0.05,
};

const BLANK: Boxes = {
  earlier: { prek: null, k5: null, g68: null, g912: null },
  later: { prek: null, k5: null, g68: null, g912: null },
  statePlaced: null,
  poverty: null,
  english: null,
  density: null,
  smallSchoolName: '',
  smallSchoolEnrollment: null,
  priorYear: null,
  spending: null,
  cla: null,
  statewideAverage: null,
  capitalReserve: null,
  bondExclusion: null,
  act84Decrease: null,
};

/**
 * The `long_term` and `published_weights` a scenario's State load gives (nothing without one, or
 * in another year): `computeModel`'s block, on the boxes as the page's DOM ids hold them.
 */
function stateChoice(
  boxes: Boxes,
  foundation: FoundationSetup | undefined,
  parameters: ParameterSet,
  adjusted: boolean,
): Pick<MembershipInput, 'long_term' | 'published_weights'> {
  const load = stateLoadInEffect(boxes.stateLoad, { kind: 'live', year: parameters.fiscal_year, adjusted }, parameters);
  if (load === null) return {};
  const choice = membershipParts(load.parts, editedBoxes(readerFor(boxes, foundation ?? null), load.loaded), adjusted);
  return { long_term: choice.long_term, published_weights: choice.published_weights };
}

function build(name: string, parameters: ParameterSet, boxes: Boxes, foundation?: FoundationSetup): MatrixScenario {
  const ctx = createContext(parameters);
  const laterYear = parameters.fiscal_year;
  const earlierYear = laterYear - 1;
  const adjusted = boxes.povertyEarlier !== undefined || boxes.englishEarlier !== undefined;
  const floorApplies = parameters.parameters.get('membership.hold_harmless_applies')?.value === true;

  // As in `recompute()`: band estimates by box (`prek-1` ... `g912-2`), district ones by `districtInputEstimates`.
  const estimates = boxes.estimates ?? new Map<string, InputEstimate>();
  const BAND_FIELD = { prekindergarten: 'prek', kindergarten_through_5: 'k5', grades_6_through_8: 'g68', grades_9_through_12: 'g912' };
  const bandEstimates = (slot: '1' | '2'): NonNullable<AdmYear['estimates']> => {
    const out: Record<string, InputEstimate> = {};
    for (const [band, prefix] of Object.entries(BAND_FIELD)) {
      const estimate = estimates.get(`${prefix}-${slot}`);
      if (estimate !== undefined) out[band] = estimate;
    }
    return out;
  };
  const districtEstimates = districtInputEstimates(estimates);
  const spendingEstimate = estimates.get('spending');

  const year = (
    fiscal_year: number,
    slot: '1' | '2',
    b: Boxes['earlier'],
    poverty?: number | null,
    english?: number | null,
  ): AdmYear => ({
    fiscal_year,
    prekindergarten: b.prek,
    kindergarten_through_5: b.k5,
    grades_6_through_8: b.g68,
    grades_9_through_12: b.g912,
    estimates: bandEstimates(slot),
    ...(adjusted ? { poverty_185_fpl: poverty ?? null, english_learners: english ?? null } : {}),
  });

  const membershipInput: MembershipInput = {
    entity: 'ud/illustrative',
    adm_years: [
      year(earlierYear, '1', boxes.earlier, boxes.povertyEarlier, boxes.englishEarlier),
      year(laterYear, '2', boxes.later, boxes.poverty, boxes.english),
    ],
    state_placed_fte: boxes.statePlaced,
    poverty_185_fpl: boxes.poverty,
    english_learners: boxes.english,
    demographic_count_method: 'two_year',
    persons_per_square_mile: boxes.density,
    estimates: districtEstimates.membership,
    prior_year_weighted_membership: floorApplies ? boxes.priorYear : null,
    small_schools:
      boxes.smallSchoolName !== ''
        ? [{ name: boxes.smallSchoolName, average_two_year_enrollment: boxes.smallSchoolEnrollment }]
        : [],
    source: 'figures entered by you in this form',
    // As in `computeModel`: a State load in its own year gives AOE's parts, less those whose boxes were edited.
    ...stateChoice(boxes, foundation, parameters, adjusted),
  };
  const membership = computeWeightedMembership(ctx, membershipInput);

  // The spending box is built in `recompute()` itself; its tag is shared with this builder.
  const spending = tag(
    ctx,
    input(ctx, 'Education spending', boxes.spending, 'usd', {
      source: 'figures entered by you in this form',
      ...(spendingEstimate !== undefined ? { estimate: spendingEstimate } : {}),
    }),
    SPENDING_INPUT_TAG,
  );
  const perPupil = perWeightedPupil(ctx, spending, membership.total);
  const rate = townRate(
    ctx,
    perPupil,
    { town: 'your town', cla: boxes.cla, cla_source: 'figure entered by you in this form', cla_estimate: districtEstimates.cla },
    boxes.statewideAverage,
    {
      capitalReserveFivePlusYears: boxes.capitalReserve,
      bondExclusionPreJuly2024: boxes.bondExclusion,
      weightedMembership: membership.total,
    },
    { fy2025RateDecrease: boxes.act84Decrease, source: 'figure entered by you in this form' },
  );
  // The compare card, as `recompute()` will build it: from the page's own nodes and the card's boxes.
  const compare =
    foundation === undefined
      ? null
      : buildFoundation(ctx, {
          longTermMembership: membership.longTermMembership,
          prekindergartenMembership: membership.prekindergartenMembership,
          povertyCount: membership.povertyCount,
          englishLearnerCount: membership.englishLearnerCount,
          spending,
          claDivisor: rate.claDivisor,
          currentEqualizedRate: rate.equalizedRate,
          currentBilledRate: rate.billedRate,
          boxes: foundation.boxes,
          series: foundation.series,
        });
  return {
    name,
    ctx,
    roots: [
      membership.total,
      membership.enteredHeadcountBothYears,
      membership.gradeWeightTotal,
      membership.demographicWeightTotal,
      membership.allWeightsTotal,
      rate.billedRate,
      ...(compare === null ? [] : FOUNDATION_YEARS.flatMap((y) => compare.rootsFor(y))),
    ],
    result: { membership, perPupil, rate },
    parameters,
    boxes,
    compare,
    foundation: foundation ?? null,
  };
}

const PARAMETERS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'model', 'parameters');

/** One scenario from any parameter set, boxes and compare-card setup, for a test that needs a shape the matrix has not got. */
export const buildScenario = build;

/** A copy of the set with the hold harmless floor switched on (the example set has no floor figure, so it gets one). */
function withFloorOn(set: ParameterSet): ParameterSet {
  const applies = set.parameters.get('membership.hold_harmless_applies');
  if (applies === undefined) throw new Error(`no hold harmless switch in the FY${set.fiscal_year} set`);
  const parameters = new Map(set.parameters);
  parameters.set('membership.hold_harmless_applies', { ...applies, value: true });
  if (!parameters.has('membership.hold_harmless_floor')) {
    parameters.set('membership.hold_harmless_floor', {
      ...applies,
      key: 'membership.hold_harmless_floor',
      value: 0.965,
      unit: 'ratio',
      description: 'the hold harmless floor, as a share of last year',
    });
  }
  return { ...set, parameters };
}

/** A copy of the set with one parameter changed: how a set looks when that figure is unverified, estimated or contingent. */
function withParameter(set: ParameterSet, key: string, change: (p: Parameter) => Parameter): ParameterSet {
  const p = set.parameters.get(key);
  if (p === undefined) throw new Error(`no ${key} in the FY${set.fiscal_year} set`);
  const parameters = new Map(set.parameters);
  parameters.set(key, change(p));
  return { ...set, parameters };
}

/** The worked example on the page: the made-up counts, with the figures its hand check uses. */
const WORKED: Boxes = { ...FILLED, poverty: 40, english: 8, density: 30 };

const AOE_SOURCE = 'AOE FY2026 weighting file';

/**
 * Milton's FY2026 parts as AOE's weighting file has them (the Task 1 fixture of plan
 * 2026-12-20-model-matches-state), written here so the matrix needs no `build:data`.
 */
const MILTON_PARTS: StateParts = {
  entity: 'town/milton',
  fiscal_year: 2026,
  long_term: {
    bands: { prekindergarten: 160.87, kindergarten_through_5: 590.09, grades_6_through_8: 306.52, grades_9_through_12: 417.98 },
    source: AOE_SOURCE,
    includes_state_placed: true,
  },
  weights: {
    grade: { prekindergarten: -86.87, grades_6_through_8: 110.35, grades_9_through_12: 163.01 },
    poverty: 640.98,
    english_learner: 114.54,
    sparsity: 0,
    small_school: 0,
    ltwadm: 2417.47,
    source: AOE_SOURCE,
  },
};

/** Milton's boxes after an FY2026 load (state-parts.test.ts pins these), with the statewide average and CLA filled. */
const MILTON_BOXES: Boxes = {
  earlier: { prek: 165, k5: 593.45, g68: 305.22, g912: 405.66 },
  later: { prek: 157.3, k5: 581.69, g68: 304.56, g912: 407.67 },
  statePlaced: 0,
  poverty: 622.31,
  english: 46,
  // The State's FY2026 figure a load fills (plan 2026-12-21-model-aoe-density; was the Census 2020 count over land, 207.9).
  density: 176.7,
  smallSchoolName: '',
  smallSchoolEnrollment: null,
  priorYear: null,
  spending: 33_266_933,
  cla: 0.8848,
  statewideAverage: 13_497,
  capitalReserve: null,
  bondExclusion: null,
  act84Decrease: 0.07,
};

/** The count's boxes a district load writes (never State-placed or the small-school boxes). */
const LOADED_IDS = ['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2', 'econ', 'el', 'econ-prior', 'el-prior', 'density'];

/** Milton's boxes with the State load the island records for them: `loaded` is what the boxes hold. */
function miltonLoaded(): Boxes {
  const texts = boxTexts(MILTON_BOXES, null);
  const loaded = new Map(LOADED_IDS.map((id) => [id, texts[id] ?? ''] as const));
  return { ...MILTON_BOXES, stateLoad: { parts: MILTON_PARTS, loaded } };
}

export function treeMatrix(): MatrixScenario[] {
  const scenarios: MatrixScenario[] = [];
  const example = exampleParameters();
  const adjustedCounts = { ...FILLED, povertyEarlier: 25, englishEarlier: 4 };

  scenarios.push(build('example set', example, FILLED));

  const files = listParameterFiles(PARAMETERS_DIR).sort((a, b) => a.fiscalYear - b.fiscalYear);
  for (const file of files) {
    const set = loadParameterFile(file.path);
    // A year file with numbers nobody has signed (FY2028 before its sign-off)
    // blocks every row on "not checked yet", which no box can clear, so it says
    // nothing about the box wiring this matrix tests. It joins once signed.
    // A figure carried as an estimate (value null, range central) counts as ready.
    const ready = [...set.parameters.values()].every(
      (p) => p.citation.verified || (p.value === null && p.range !== null && p.range.central !== null),
    );
    if (!ready) continue;
    scenarios.push(build(`FY${file.fiscalYear} file`, set, FILLED));
    scenarios.push(build(`FY${file.fiscalYear} file, adjusted two-year counts`, set, adjustedCounts));
    scenarios.push(build(`FY${file.fiscalYear} file, every box blank`, set, BLANK));
    scenarios.push(build(`FY${file.fiscalYear} file, floor on, prior year blank`, withFloorOn(set), { ...FILLED, priorYear: null }));
    scenarios.push(build(`FY${file.fiscalYear} file, Act 84 decrease blank`, set, { ...FILLED, act84Decrease: null }));
    scenarios.push(build(`FY${file.fiscalYear} file, statewide average blank`, set, { ...FILLED, statewideAverage: null }));
    scenarios.push(
      build(`FY${file.fiscalYear} file, capital reserve and bonds`, set, { ...FILLED, capitalReserve: 100_000, bondExclusion: 50_000 }),
    );
    // A loaded FY2026 district with nothing edited: AOE's own long-term counts and weighted amounts.
    if (file.fiscalYear === 2026) scenarios.push(build(`FY2026 file, the State's figures for a district`, set, miltonLoaded()));
  }

  const floorOn = withFloorOn(example);
  scenarios.push(build('floor on, prior year given', floorOn, FILLED));
  scenarios.push(build('floor on, prior year blank', floorOn, { ...FILLED, priorYear: null }));

  scenarios.push(build('adjusted two-year counts', example, adjustedCounts));
  scenarios.push(build('adjusted, older-year counts blank', example, { ...FILLED, povertyEarlier: null, englishEarlier: null }));

  scenarios.push(build('sparsity under 36', example, { ...FILLED, density: 20 }));
  scenarios.push(build('sparsity 36 to 55', example, { ...FILLED, density: 45 }));
  scenarios.push(build('sparsity 55 to 100', example, { ...FILLED, density: 70 }));
  scenarios.push(build('sparsity none, density 100 or more', example, { ...FILLED, density: 150 }));
  scenarios.push(build('sparsity none, density blank', example, { ...FILLED, density: null }));

  scenarios.push(build('small school present', example, { ...FILLED, smallSchoolName: 'Hill School', smallSchoolEnrollment: 80 }));
  scenarios.push(build('small school, middle tier', example, { ...FILLED, smallSchoolName: 'Hill School', smallSchoolEnrollment: 150 }));
  scenarios.push(build('small school, enrollment blank', example, { ...FILLED, smallSchoolName: 'Hill School' }));
  scenarios.push(
    build('small school, density blank', example, { ...FILLED, density: null, smallSchoolName: 'Hill School', smallSchoolEnrollment: 80 }),
  );
  scenarios.push(build('small school absent', example, FILLED));

  scenarios.push(build('worked example', example, WORKED));
  scenarios.push(build('statewide average present', example, FILLED));
  scenarios.push(build('statewide average blank', example, { ...FILLED, statewideAverage: null }));
  scenarios.push(build('spending over the threshold', example, { ...FILLED, spending: 20_000_000 }));
  scenarios.push(build('capital reserve and bonds', example, { ...FILLED, capitalReserve: 100_000, bondExclusion: 50_000 }));
  scenarios.push(build('capital reserve only', example, { ...FILLED, capitalReserve: 100_000 }));
  scenarios.push(build('bonds only', example, { ...FILLED, bondExclusion: 50_000 }));
  scenarios.push(
    build('capital reserve and bonds, statewide average blank', example, {
      ...FILLED,
      capitalReserve: 100_000,
      bondExclusion: 50_000,
      statewideAverage: null,
    }),
  );

  // The foundation formula's compare card, on the example set joined to the SYNTHETIC foundation parameters.
  // Spending 4,000,000 sits above the formula payment (about 3.7 million), so the extra part is capped in the
  // early years and under the cap in FY2034.
  const withFoundation = mergeParameterSets(example, exampleFoundationParameters());
  const cardBoxes: FoundationBoxValues = { fy2025Spending: 3_000_000, statewideRate: 1, supplementalYield: 10_000 };
  const cardFilled: Boxes = { ...FILLED, spending: 4_000_000 };
  scenarios.push(build('foundation card, filled', withFoundation, cardFilled, { boxes: cardBoxes, series: exampleDeflator() }));
  scenarios.push(
    build('foundation card, card boxes blank', withFoundation, cardFilled, {
      boxes: { fy2025Spending: null, statewideRate: null, supplementalYield: null },
      series: exampleDeflator(),
    }),
  );
  scenarios.push(build('foundation card, price series missing', withFoundation, cardFilled, { boxes: cardBoxes, series: null }));

  scenarios.push(build('every box blank', example, BLANK));
  scenarios.push(build('every box blank, adjusted', example, { ...BLANK, povertyEarlier: null, englishEarlier: null }));

  // One box blank at a time, for the boxes a step marks as needed.
  scenarios.push(build('State-placed students blank', example, { ...FILLED, statePlaced: null }));
  scenarios.push(build('adjusted, older-year poverty count blank', example, { ...adjustedCounts, povertyEarlier: null }));
  scenarios.push(build('adjusted, older-year English learner count blank', example, { ...adjustedCounts, englishEarlier: null }));
  scenarios.push(build('bonds only, statewide average blank', example, { ...FILLED, bondExclusion: 50_000, statewideAverage: null }));

  // No real year file has an unverified figure on the what-if path, so one is marked so on a copy.
  const fy2027 = files.find((f) => f.fiscalYear === 2027);
  if (fy2027 === undefined) throw new Error('no FY2027 parameter file');
  scenarios.push(
    build(
      'FY2027 file, poverty weight unverified',
      withParameter(loadParameterFile(fy2027.path), 'weights.poverty_185_fpl', (p) => ({
        ...p,
        citation: { ...p.citation, verified: false },
      })),
      FILLED,
    ),
  );

  // Boxes filled from "use suggestion": two grade boxes, the poverty count, and spending as a lower limit.
  scenarios.push(
    build('estimated inputs', example, {
      ...WORKED,
      estimates: new Map<string, InputEstimate>([
        ['prek-1', { how: 'the middle of the published range' }],
        ['prek-2', { how: 'the middle of the published range' }],
        ['econ', { how: 'the share of last year applied to this year' }],
        ['spending', { how: 'the published spending floor', lowerLimit: true }],
      ]),
    }),
  );

  // A weight from a range with no published figure: computed from the range's middle, labeled an estimate.
  scenarios.push(
    build(
      'English learner weight estimated from a range',
      withParameter(example, 'weights.english_learner', (p) => ({
        ...p,
        value: null,
        range: { low: 0.4, high: 0.6, central: 0.5, basis: 'a made-up range for the test' },
      })),
      WORKED,
    ),
  );

  // A weight that rests on a bill not yet passed, with a range: every number built on it carries a range.
  scenarios.push(
    build(
      'grades 9-12 weight contingent, with a range',
      withParameter(example, 'weights.grade.9_through_12', (p) => ({
        ...p,
        contingent: true,
        range: { low: 0.9, high: 1.1, central: null, basis: 'a made-up range for the test' },
      })),
      WORKED,
    ),
  );

  return scenarios;
}

/** A member district's spending as the combiner feeds it: its slug and its figure (null when it published none). */
export type MemberFigure = readonly [slug: string, spending: number | null];

/**
 * A small tree shaped like the combiner's pooled spending (`runCombiner` in `combine.ts`): one tagged input per
 * member (key `spend.member.<slug>`, no slot, with a source) and their sum (key `spend.pooled_base`), on the
 * spending step. `op: 'mean'` puts the same inputs under an average instead, for a mapped row that is no sum.
 */
export function memberSumTree(
  members: readonly MemberFigure[],
  op: 'sum' | 'mean' = 'sum',
): { readonly ctx: EngineContext; readonly roots: readonly CalcNode[] } {
  const ctx = createContext(exampleParameters());
  const inputs = members.map(([slug, spending]) =>
    tag(ctx, input(ctx, `${slug} education spending`, spending, 'usd', { source: `${slug}'s published budget` }), {
      step: 'spending_town',
      key: `spend.member.${slug}`,
      slot: null,
    }),
  );
  const combine = op === 'sum' ? sum : mean;
  const root = tag(ctx, combine(ctx, 'Combined published education spending', inputs, 'usd'), {
    step: 'spending_town',
    key: 'spend.pooled_base',
  });
  return { ctx, roots: [root] };
}
