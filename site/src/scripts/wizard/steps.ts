/**
 * The what-if wizard's steps, and the maps that tie the engine's tagged nodes
 * to the form's boxes and to short, plain names.
 *
 * Pure data: no DOM. The step order is the engine's `STEP_KEYS` after a Start
 * step that holds the year and the "how to fill the boxes" choice. The last
 * step, `compare`, comes after Result: a look ahead at the new formula, not
 * needed for the rate.
 */

import type { Slot, StepKey } from '@vt-budget/model';

import { rowId, rowNumbers, slotBoxes } from '../small-school-rows.ts';

/** Each small-school row's name box then its enrollment box, rows 1..SMALL_SCHOOL_CAP. */
const SMALL_SCHOOL_ROW_BOXES: string[] = rowNumbers().flatMap((n) => [rowId('small-school-name', n), rowId('small-school-enrollment', n)]);

/**
 * `Id` is `string` for a page's own list; the engine's list is `StepDef<StepKey | 'start'>`
 * (see `WIZARD_STEPS`), so code that needs an engine step key still gets one.
 */
export interface StepDef<Id extends string = string> {
  id: Id;
  title: string;
  /** The step's name on the step bar. */
  bar: string;
  /** One plain question under the title. */
  ask: string;
  /** The form boxes (by id) shown on this step. Every form box is on exactly one step. */
  boxes: string[];
  /**
   * The boxes whose blank state gives the step a "has blanks" marker: each one,
   * left blank where it shows, leaves the tax rate blank. Optional boxes (blank
   * counts as none) are never listed. Some listed boxes count only in some years
   * (`econ-prior`, `el-prior`, `prior-year-membership`, `act84-decrease`, and
   * `statewide-avg`, which a year that pauses excess spending never reads), so
   * the caller's `isBlank` must treat a hidden box, or one `boxApplies` rules
   * out, as not blank.
   */
  required: string[];
}

const GRADE_BOXES = ['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2'];

export const WIZARD_STEPS: readonly StepDef<StepKey | 'start'>[] = [
  {
    id: 'start',
    title: 'Start',
    bar: 'Start',
    ask: 'Pick how you want to begin. You can change every number later.',
    boxes: ['parameter-mode', 'load-entity', 'load-year'],
    required: [],
  },
  {
    id: 'students',
    title: 'Students',
    bar: 'Students',
    ask: 'How many students are in each grade group? Use the average for each school year.',
    boxes: [...GRADE_BOXES, 'state-placed'],
    required: [...GRADE_BOXES, 'state-placed'],
  },
  {
    id: 'extra_weight',
    title: 'Some students count differently',
    bar: 'Weights',
    ask:
      'A weight changes how much a student counts. The law adds or takes away weight for some grades. ' +
      'It adds weight for students from low-income homes and for students learning English.',
    boxes: ['econ', 'el', 'econ-prior', 'el-prior'],
    required: ['econ', 'el', 'econ-prior', 'el-prior'],
  },
  {
    id: 'sparse_small',
    title: 'Sparse areas and small schools',
    bar: 'Sparse areas',
    ask:
      'The number of people per square mile in your district picks a weight. A district with fewer people can get more. ' +
      'A small school can get a weight too, when its district has few people per square mile.',
    boxes: ['density', ...SMALL_SCHOOL_ROW_BOXES, 'prior-year-membership'],
    required: ['density', 'prior-year-membership'],
  },
  {
    id: 'spending_town',
    title: 'Spending and your town',
    bar: 'Spending',
    ask:
      'How much does the district spend? The math splits it over the weighted students to get spending per weighted student. ' +
      'And how close are town values to real sale prices?',
    boxes: ['spending', 'cla', 'cla-town'],
    required: ['spending', 'cla'],
  },
  {
    id: 'state_figure',
    title: "The State's figure",
    bar: 'State figure',
    ask:
      'Here the State turns spending per weighted student into a tax rate. In some years, spending far above the State average ' +
      '(called excess spending) adds to the rate. In other years that rule is paused.',
    boxes: ['statewide-avg', 'capital-reserve', 'bond-exclusion', 'act84-decrease'],
    required: ['statewide-avg', 'act84-decrease'],
  },
  {
    id: 'result',
    title: 'Result',
    bar: 'Result',
    ask: 'Every number you gave, and what it turned into.',
    boxes: [],
    required: [],
  },
  {
    // The compare card's boxes sit on this step's panel, outside the form, so they are not in `boxes`
    // (that list is the form's 27 boxes); see COMPARE_BOXES.
    id: 'compare',
    title: 'How the foundation formula would work',
    bar: 'New formula',
    ask: 'This is not law yet. It follows Act 73 as Act 170 changed it.',
    boxes: [],
    required: [],
  },
];

/** The form box behind each input slot. The `-1` grade boxes are the older year, `-2` the newer. */
export const BOX_FOR_SLOT: Record<Slot, string> = {
  'adm.prek.earlier': 'prek-1',
  'adm.k5.earlier': 'k5-1',
  'adm.g68.earlier': 'g68-1',
  'adm.g912.earlier': 'g912-1',
  'adm.prek.later': 'prek-2',
  'adm.k5.later': 'k5-2',
  'adm.g68.later': 'g68-2',
  'adm.g912.later': 'g912-2',
  state_placed: 'state-placed',
  'poverty_185.earlier': 'econ-prior',
  'poverty_185.later': 'econ',
  'english_learners.earlier': 'el-prior',
  'english_learners.later': 'el',
  density: 'density',
  // Row 1's key is typed; rows 2..10 are numbered keys the `Slot` union cannot name here.
  ...(slotBoxes('small-school-enrollment') as { small_school_enrollment: string }),
  prior_year_membership: 'prior-year-membership',
  spending: 'spending',
  cla: 'cla',
  statewide_average: 'statewide-avg',
  capital_reserve: 'capital-reserve',
  bond_exclusion: 'bond-exclusion',
  act84_decrease: 'act84-decrease',
  fy2025_spending: 'fy2025-spending',
  statewide_rate: 'foundation-rate',
  supplemental_yield: 'foundation-yield',
};

/**
 * Boxes for the two placeholder inputs that have no slot. The engine's density
 * input feeds nothing (the sparsity band is read straight from the figure), so
 * the density box reaches the tree only through these placeholders: the sparsity
 * weight when the band is "none" or the box is blank, and the small-school
 * weight, which the engine builds only while the density is unknown (it cannot
 * tell whether the district is sparse enough for a small-school weight). Both
 * clear when the density box is filled, so both point at it.
 */
export const BOX_FOR_KEY: Record<string, string> = {
  'sparse.weight': 'density',
  'sparse.small_school.weight': 'density',
};

/**
 * A law number that a box picks, by the row it sits in. The density box feeds
 * no node of its own (the engine reads the band straight from it), so without
 * this a filled density box would light no chip at all. The sparsity weight
 * from the law is the number it picks, so that chip stands for the box.
 */
export const PICKED_BY_ROW: Readonly<Record<string, string>> = { 'sparse.weight': 'density' };

/** Plain names for the form boxes, for lines like "Education spending is blank". */
export const BOX_LABEL: Record<string, string> = {
  'parameter-mode': 'Which numbers to use',
  'load-entity': 'District to load',
  'load-year': 'Budget year to load',
  'prek-1': 'Pre-K count for the older year',
  'k5-1': 'K–5 count for the older year',
  'g68-1': 'Grades 6–8 count for the older year',
  'g912-1': 'Grades 9–12 count for the older year',
  'prek-2': 'Pre-K count for the newer year',
  'k5-2': 'K–5 count for the newer year',
  'g68-2': 'Grades 6–8 count for the newer year',
  'g912-2': 'Grades 9–12 count for the newer year',
  'state-placed': 'State-placed students',
  econ: 'Students in low-income homes',
  el: 'Students learning English',
  'econ-prior': 'Students in low-income homes for the older year',
  'el-prior': 'Students learning English for the older year',
  density: 'People per square mile',
  'small-school-name': 'Small school name',
  'small-school-enrollment': 'Small school enrollment',
  ...Object.fromEntries(
    rowNumbers()
      .slice(1)
      .flatMap((n) => [
        [rowId('small-school-name', n), `Small school ${n} name`],
        [rowId('small-school-enrollment', n), `Small school ${n} enrollment`],
      ]),
  ),
  'prior-year-membership': "Last year's membership",
  spending: 'Education spending',
  cla: 'Common level of appraisal',
  'cla-town': 'Town for the common level of appraisal',
  'statewide-avg': 'Statewide average spending per student',
  'capital-reserve': 'Old capital reserve draws',
  'bond-exclusion': 'Old bond payments',
  'act84-decrease': 'Act 84 rate decrease',
  // The compare card's boxes sit outside the form, on the compare step (see COMPARE_BOXES).
  'fy2025-spending': "Your district's education spending in FY2025",
  'foundation-rate': 'Statewide tax rate to assume',
  'foundation-yield': 'Yield for extra spending',
};

/**
 * The compare card's three boxes, in the order the card shows them. They sit
 * on the compare step's panel (the last step), outside the `<form>`, so they
 * are in no step's `boxes` list (that list is the form's boxes). A row on
 * another step that names a blank one links to the compare step; on the
 * compare step itself it gets no "Go to step N" link.
 */
export const COMPARE_BOXES: readonly string[] = ['fy2025-spending', 'foundation-rate', 'foundation-yield'];

const BANDS = { prek: 'pre-K', k5: 'K–5', g68: 'grades 6–8', g912: 'grades 9–12' } as const;
const PERIODS = { earlier: 'older year', later: 'newer year' } as const;

function perBandNames(): Record<string, string> {
  const names: Record<string, string> = {};
  for (const [band, words] of Object.entries(BANDS)) {
    for (const [period, year] of Object.entries(PERIODS)) {
      // The two input families for one grade box (the band average's and the entered total's) share a name.
      names[`students.adm.${band}.${period}`] = `${words}, ${year}`;
      names[`students.adm_average.${band}.${period}`] = `${words}, ${year}`;
    }
    names[`students.band_mean.${band}`] = `${words} average`;
    names[`students.band.${band}`] = `${words} students`;
    names[`weights.grade.${band}`] = `change for ${words}`;
  }
  return names;
}

/** Short chip names, by tag key. Engine labels are full sentences; these are the plain words a chip shows. */
export const SHORT_NAME: Record<string, string> = {
  ...perBandNames(),
  // AOE's own weighted amounts for a loaded FY2026 district (plan 2026-12-20-model-matches-state),
  // the names `/combiner/` gives them (combiner-steps.ts PUBLISHED_NAMES). No box links them.
  'weights.grade.prek.published': 'change for pre-K (the State’s figure)',
  'weights.grade.g68.published': 'change for grades 6–8 (the State’s figure)',
  'weights.grade.g912.published': 'change for grades 9–12 (the State’s figure)',
  'weights.poverty.published': 'extra for low-income homes (the State’s figure)',
  'weights.english.published': 'extra for English learners (the State’s figure)',
  'sparse.weight.published': 'extra for sparse areas (the State’s figure)',
  'sparse.small_school.published': 'extra for small schools (the State’s figure)',
  'students.rule_window': 'averaging rule',
  'students.state_placed': 'State-placed students',
  'students.total': 'students counted',
  'students.entered': 'students entered, both years',

  'weights.poverty': 'extra for low-income homes',
  'weights.english': 'extra for English learners',
  'weights.poverty_count': 'students in low-income homes, two-year average',
  'weights.english_count': 'students learning English, two-year average',
  'weights.poverty_185.earlier': 'students in low-income homes, older year',
  'weights.poverty_185.later': 'students in low-income homes',
  'weights.english_learners.earlier': 'students learning English, older year',
  'weights.english_learners.later': 'students learning English',
  'weights.grade_total': 'change from grade weights',
  'weights.demographic_total': 'extra from other weights',
  'weights.all_total': 'change from all weights',

  'sparse.density': 'people per square mile',
  'sparse.weight': 'extra for sparse areas',
  'sparse.small_school.enrollment': 'small school enrollment',
  'sparse.small_school.weight': 'extra for small schools',
  'sparse.before_floor': 'weighted students before the floor',
  'sparse.prior_year': "last year's weighted students",
  'sparse.floor': 'lowest count allowed (the floor)',
  'sparse.rule_floor': 'floor rule',
  'sparse.weighted_total': 'weighted students',

  'spend.spending': 'education spending',
  'spend.per_pupil': 'spending per weighted student',
  'spend.cla': 'your appraisal ratio',
  'spend.cla_ratio': 'appraisal ratio ÷ State adjustment',

  'state.average': 'State average per student',
  'state.threshold': 'excess spending line (spending above it is "excess")',
  'state.capital_reserve': 'old capital reserve draws',
  'state.capital_reserve_counted': 'capital reserve counted (150%)',
  'state.bond': 'old bond payments',
  'state.net_adjustment': 'net adjustment',
  'state.per_pupil_adjustment': 'adjustment per weighted student',
  'state.compared': 'spending compared to the line',
  'state.excess': 'excess spending',
  'state.plus_excess': 'spending plus excess',
  'state.vs_yield': 'spending as a share of the yield',
  'state.adjustment': 'spending adjustment',
  'state.equalized': "equalized rate (before your town's appraisal ratio)",
  'state.act84_input': '2025 Act 84 decrease',
  'state.act84_phased': "this year's share of the Act 84 decrease",
  'state.act84_decrease': 'Act 84 decrease',
  'state.act84_after': 'rate less the Act 84 decrease',
  'state.act84_floor': 'rate after Act 84',

  'result.billed': 'your tax rate as billed',

  // The compare step: the foundation formula, one name per key (the same key in every year).
  'compare.price_ratio': 'price change since FY2025',
  'compare.base_today': "base amount per pupil, in today's dollars",
  'compare.prek_weighted': 'pre-K students, weighted',
  'compare.poverty_weighted': 'students in low-income homes, weighted',
  'compare.english_weighted': 'English learners, weighted',
  'compare.weighted_membership': 'weighted students, new formula',
  'compare.formula_payment': 'formula payment',
  // On projected student counts only ("Our projection"). The 2030 ones are the start of the gap in 2031 to 2033.
  'compare.student_factor': "projected students, as a share of today's",
  'compare.projected_students': 'projected students',
  'compare.projected_weighted': 'projected weighted students',
  'compare.student_factor_2030': "projected students in 2030, as a share of today's",
  'compare.projected_weighted_2030': 'projected weighted students in 2030',
  'compare.formula_payment_2030': 'formula payment in 2030',
  'compare.fy2025_spending': 'your FY2025 spending',
  'compare.fy2025_spending_today': "FY2025 spending in today's dollars",
  'compare.gap': 'gap between FY2025 spending and the formula payment',
  'compare.statewide_rate': 'statewide tax rate you assumed',
  'compare.supplemental_yield': 'yield for extra spending',
  'compare.statewide_part_billed': 'statewide part of the rate, as billed',
  'compare.rate_gap': "today's rate above the statewide rate",
  'compare.phase_in_amount': "this year's share of the gap",
  'compare.payment': 'payment from the State',
  'compare.cap_per_pupil': 'limit on extra spending per pupil',
  'compare.cap': 'limit on extra spending',
  'compare.excess': 'spending above the payment',
  'compare.supplemental': 'extra spending voters approve',
  'compare.supplemental_per_pupil': 'extra spending per pupil',
  'compare.extra_part_equalized': 'extra part of the rate',
  'compare.extra_part_billed': 'extra part of the rate, as billed',
  'compare.rate_phase_in': "share of the gap kept this year",
  'compare.equalized_rate': "new-formula rate (before your town's appraisal ratio)",
  'compare.billed_rate': 'new-formula rate, as billed',
  'compare.difference': "change from today's rate",
};

/**
 * Short chip names for the numbers from the law, by parameter key. The
 * engine's own description of a parameter is a long legal phrase (and
 * sometimes a note for developers), so a law chip never shows it. Every key
 * that can be a term in a year's math has a name here; a test holds that.
 */
export const LAW_NAME: Record<string, string> = {
  'weights.grade.prekindergarten': 'pre-K weight',
  'weights.grade.kindergarten_through_5': 'K–5 weight',
  'weights.grade.6_through_8': 'grades 6–8 weight',
  'weights.grade.9_through_12': 'grades 9–12 weight',
  'weights.poverty_185_fpl': 'low-income weight',
  'weights.english_learner': 'English learner weight',
  'weights.sparsity.density_under_36': 'weight for under 36 people per square mile',
  'weights.sparsity.density_36_to_55': 'weight for 36 to 55 people per square mile',
  'weights.sparsity.density_55_to_100': 'weight for 55 to 100 people per square mile',
  'weights.small_school.enrollment_under_100': 'small school weight, under 100',
  'weights.small_school.enrollment_100_to_250': 'small school weight, 100 to 250',
  'membership.hold_harmless_floor': 'lowest share of last year allowed',
  'tax.excess_spending_threshold_ratio': 'how many times the State average per student',
  'tax.excess_spending_capital_reserve_multiplier': 'how much old capital reserve draws count',
  'tax.homestead_base_rate': 'base tax rate',
  'tax.spending_adjustment_floor': 'lowest spending adjustment',
  'yield.property_dollar_equivalent': 'yield (spending for a $1.00 rate)',
  'tax.statewide_adjustment': 'State adjustment',
  'tax.transition.phase_out_share': "this year's share of the decrease",
  'tax.transition.rate_floor': 'lowest rate after Act 84',
  'foundation_formula.base_amount': 'foundation base amount',
  'foundation_formula.weights.prekindergarten': 'pre-K weight (new formula)',
  'foundation_formula.weights.poverty_185_fpl': 'low-income weight (new formula)',
  'foundation_formula.weights.english_learner.level_5_6': 'English learner weight (new formula)',
  'foundation_formula.supplemental_cap_share.fy2030': 'limit on extra spending, as a share',
  'foundation_formula.supplemental_cap_share.fy2031': 'limit on extra spending, as a share',
  'foundation_formula.supplemental_cap_share.fy2032': 'limit on extra spending, as a share',
  'foundation_formula.supplemental_cap_share.fy2033': 'limit on extra spending, as a share',
  'foundation_formula.supplemental_cap_share.fy2034': 'limit on extra spending, as a share',
  'foundation_formula.phase_in.share.fy2030': "this year's share of the move",
  'foundation_formula.phase_in.share.fy2031': "this year's share of the move",
  'foundation_formula.phase_in.share.fy2032': "this year's share of the move",
  'foundation_formula.phase_in.share.fy2033': "this year's share of the move",
};

/** What a law chip says when its key has no plain name. Tests hold that this never shows. */
export const LAW_NAME_FALLBACK = 'a number from the law';

/**
 * Plain names for the rules the math checks but that add nothing, by
 * parameter key. They show as a badge: "rule checked: <name> (adds nothing)".
 * The engine's own label is the parameter's legal description, so a badge
 * never shows it. The floor badge shows only in a year the floor is off (when
 * it is on, the floor is its own row), so "off this year" is always true.
 */
export const RULE_NAME: Record<string, string> = {
  'membership.long_term_membership_years': 'the law averages two years of counts',
  'membership.hold_harmless_applies': 'the floor on a big drop in students is off this year',
};

/** What a rule badge says when its key has no plain name. Tests hold that this never shows. */
export const RULE_NAME_FALLBACK = 'a rule from the law';

/**
 * A plain sentence for a law number whose short name needs one, shown after
 * its "Law:" line. From the definition the parameter file quotes (32 V.S.A.
 * § 5401(17): the aggregate grand list of all towns over the aggregate
 * equalized grand list).
 */
export const LAW_GLOSS: Record<string, string> = {
  'tax.statewide_adjustment':
    "The State adjustment is all towns' property values on the tax lists, divided by what the same property is worth at market value.",
};

/**
 * `/model/`'s `PICKED_BY_ROW` (above), as the `pickedBy` map of `MODEL_MAPS`.
 * Another page passes its own map through its `FormulaMaps`.
 */
export const PICKED_BY: Record<string, string> = { ...PICKED_BY_ROW };

/**
 * A page's own boxes and names for the formula view (`formula.ts`,
 * `math-view.ts`). The engine's tags are the same on every page; what a tag
 * leads to (a box id, a plain name) is the page's.
 */
export interface FormulaMaps {
  /** The form box behind each input slot. */
  boxForSlot: Record<string, string>;
  /** Boxes for tagged inputs with no slot, by tag key. */
  boxForKey: Record<string, string>;
  /** Short chip and row names, by tag key. */
  shortName: Record<string, string>;
  /** Plain names for the boxes, for lines like "Education spending is blank" and chip titles. */
  boxLabel: Record<string, string>;
  /** A name by tag key, asked before `shortName` (for keys made per district, like `spend.member.<slug>`). */
  nameOfKey?: (key: string) => string | undefined;
  /**
   * A plural noun by row key. A sum row with such a key and three or more terms
   * folds its terms under "sum of N <noun>" (`FormulaRow.foldNoun`).
   */
  foldNoun?: Record<string, string>;
  /** When true, a term from an input carries the node's own `source` text. Off on `/model/`. */
  withInputSource?: boolean;
  /** The box that picks a law number, by the key of the row it sits in (see `PICKED_BY`). */
  pickedBy?: Record<string, string>;
  /**
   * Tag keys whose `input` nodes are the State's own figures (`/model/` with a district loaded):
   * such a term draws as a `data` chip with the node's source, its name ending `STATE_FIGURE_LABEL`.
   */
  stateFigureKeys?: ReadonlySet<string>;
}

/** What a State's-figure chip's name ends with. */
export const STATE_FIGURE_LABEL = '(the State’s figure)';

/**
 * `/model/`'s State's figures for a loaded FY2026 district (plan 2026-12-20-model-matches-state,
 * Task 8): AOE's 7 published amounts and its four long-term band counts. `/combiner/` passes none,
 * so its chips are unchanged.
 */
export const STATE_FIGURE_KEYS: ReadonlySet<string> = new Set([
  'weights.grade.prek.published',
  'weights.grade.g68.published',
  'weights.grade.g912.published',
  'weights.poverty.published',
  'weights.english.published',
  'sparse.weight.published',
  'sparse.small_school.published',
  ...Object.keys(BANDS).map((band) => `students.band_mean.${band}`),
]);

/** `/model/`'s maps: the tables above, as they are. */
export const MODEL_MAPS: FormulaMaps = {
  boxForSlot: BOX_FOR_SLOT,
  boxForKey: BOX_FOR_KEY,
  shortName: SHORT_NAME,
  boxLabel: BOX_LABEL,
  pickedBy: PICKED_BY,
  stateFigureKeys: STATE_FIGURE_KEYS,
};
