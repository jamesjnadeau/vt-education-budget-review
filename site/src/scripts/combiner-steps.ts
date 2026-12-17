/**
 * The combiner's steps, and the maps that tie the engine's tagged nodes to its boxes and to plain names.
 *
 * Nine steps (the design's "Steps" table). The engine steps keep the engine's ids (`students`,
 * `extra_weight`, ...) so the formula view groups rows by the engine's own tag; `start` and
 * `districts` have no engine step, and `districts` has no box (the picker is not a form box).
 * Pure data: no DOM.
 */

import { makeStepSet, type StepSet } from './wizard/page-steps.ts';
import { MODEL_MAPS, SHORT_NAME, type FormulaMaps, type StepDef } from './wizard/steps.ts';

export const COMBINER_STEPS: readonly StepDef[] = [
  {
    id: 'start',
    title: 'Start',
    bar: 'Start',
    ask:
      'Pick how to build your group: a merger study group, a supervisory union (a set of school districts that share one main office), ' +
      'or districts you pick yourself. Then pick the school year.',
    boxes: ['combiner-year'],
    required: [],
  },
  {
    id: 'districts',
    title: 'Your districts',
    bar: 'Districts',
    ask: 'Search for districts and add the ones you want to look at together. You need two or more that can be combined.',
    boxes: [],
    required: [],
  },
  {
    id: 'students',
    title: 'Check your group',
    bar: 'Your group',
    ask:
      'Here is the group you picked and how many students it has. A count is the average daily membership ' +
      '(the average number of students in school each day). If you know how many State-placed students there are, add them.',
    boxes: ['combiner-state-placed'],
    required: [],
  },
  {
    id: 'extra_weight',
    title: 'Counting some students extra',
    bar: 'Extra weight',
    ask:
      'The law counts some students extra. That extra is called weight. ' +
      'Students from lower-income homes and students learning English each add weight. How many are in the whole group?',
    boxes: ['combiner-poverty', 'combiner-el'],
    required: ['combiner-poverty', 'combiner-el'],
  },
  {
    id: 'sparse_small',
    title: 'Sparse areas and a small school',
    bar: 'Sparse areas',
    ask:
      'A district where few people live in each square mile can count extra students. ' +
      'A very small school can add weight too. How many people live in each square mile? Is there a small school?',
    boxes: ['combiner-density', 'combiner-school', 'combiner-enrollment', 'combiner-school-in'],
    required: ['combiner-density'],
  },
  {
    id: 'spending_town',
    title: 'Spending',
    bar: 'Spending',
    ask:
      'How much would the new district spend? A factor of 1 means the same total as now. 0.95 means 5% less. ' +
      "Each town's tax rate also depends on its common level of appraisal (how close its listed property values are to what the property would sell for).",
    boxes: ['combiner-factor'],
    required: ['combiner-factor'],
  },
  {
    id: 'state_figure',
    title: "The State's figure",
    bar: 'State figure',
    ask:
      'Here the State turns spending per student into a tax rate. It starts from the statewide average. ' +
      'Act 84 of 2024 cuts the rate for some districts for a few years. No one has said what cut a combined district would get, so that one is a guess.',
    boxes: ['combiner-avg', 'combiner-act84'],
    required: ['combiner-avg', 'combiner-act84'],
  },
  {
    id: 'result',
    title: 'Result',
    bar: 'Result',
    ask: "Each town's tax rate if the districts were combined, next to its rate today, and every number behind it.",
    boxes: [],
    required: [],
  },
  {
    // The card's boxes sit on this step's panel, outside the form, so they are not in `boxes`; see COMBINER_COMPARE_BOXES.
    id: 'compare',
    title: 'How the new formula would work',
    bar: 'New formula',
    ask: "This is not law yet. It follows Act 73 as Act 170 changed it. Here is what it would do to each town's rate in your group.",
    boxes: [],
    required: [],
  },
];

/** The step-9 card's boxes, in the order the card shows them. They sit outside the form, on the compare step. */
export const COMBINER_COMPARE_BOXES: readonly string[] = ['combiner-fy2025', 'combiner-frate', 'combiner-fyield'];

/** Plain names for the combiner's boxes, for lines like "Spending factor is blank" and chip titles. */
const BOX_LABEL: Record<string, string> = {
  'combiner-year': 'Fiscal year',
  'combiner-state-placed': 'State-placed students',
  'combiner-poverty': 'Students from lower-income homes',
  'combiner-el': 'English learners',
  'combiner-density': 'People per square mile',
  'combiner-school': 'Small school name',
  'combiner-enrollment': 'Small school enrollment',
  'combiner-school-in': 'District the small school is in',
  'combiner-factor': 'Spending factor',
  'combiner-avg': 'Statewide average spending per weighted student',
  'combiner-act84': 'Act 84 rate decrease',
  'combiner-fy2025': 'Combined education spending in FY2025',
  'combiner-frate': 'Statewide tax rate to assume',
  'combiner-fyield': 'Yield for extra spending',
};

const BLANK_SCHOOL_WEIGHT = 'sparse.blank_school.school.';

/** The four totals `blockBlankSmallSchools` rebuilds: each reads as the total it replaces. */
const REBUILT_TOTAL: Record<string, string> = {
  'sparse.blank_school.demographic_total': 'weights.demographic_total',
  'sparse.blank_school.all_weights_total': 'weights.all_total',
  'sparse.blank_school.before_floor': 'sparse.before_floor',
  'sparse.blank_school.total': 'sparse.weighted_total',
};

const MEMBER_SPENDING = 'spend.member.';

/**
 * The combiner's maps. A member's spending node is keyed by its district's slug (`spend.member.ud/a`), and a chip
 * must say the district's name, so the page passes `nameOfSlug` (see `nameOf` in `combiner-view.ts`).
 * `/model/`'s tables are reused, with only what differs overridden.
 */
export function makeCombinerMaps(nameOfSlug: (slug: string) => string): FormulaMaps {
  return {
    boxForSlot: {
      state_placed: 'combiner-state-placed',
      'poverty_185.later': 'combiner-poverty',
      'english_learners.later': 'combiner-el',
      density: 'combiner-density',
      small_school_enrollment: 'combiner-enrollment',
      statewide_average: 'combiner-avg',
      act84_decrease: 'combiner-act84',
    },
    // The density box reaches the tree through these two placeholders, as on /model/; the factor has no slot.
    boxForKey: {
      'spend.factor': 'combiner-factor',
      'sparse.weight': 'combiner-density',
      'sparse.small_school.weight': 'combiner-density',
    },
    shortName: {
      ...MODEL_MAPS.shortName,
      'spend.pooled_base': 'published spending of the districts, added up',
      'spend.factor': 'spending factor',
      'spend.pooled': 'spending of the combined district',
      // A strip shows one town at a time.
      'spend.cla': "the town's appraisal ratio",
      'result.billed': "the town's tax rate as billed",
    },
    boxLabel: BOX_LABEL,
    nameOfKey: (key) => {
      if (key.startsWith(MEMBER_SPENDING)) return `${nameOfSlug(key.slice(MEMBER_SPENDING.length))} education spending`;
      // Strip the whole prefix: `sparse.blank_school.total` and the other rebuilt totals are not schools.
      if (key.startsWith(BLANK_SCHOOL_WEIGHT)) return `${key.slice(BLANK_SCHOOL_WEIGHT.length)} extra weight (enrollment blank)`;
      const replaced = REBUILT_TOTAL[key];
      return replaced === undefined ? undefined : SHORT_NAME[replaced];
    },
    foldNoun: { 'spend.pooled_base': 'districts' },
    withInputSource: true,
    pickedBy: { 'sparse.weight': 'combiner-density' },
  };
}

/** The maps with a district's slug as its name: for tests, and the default where a page has no names. */
export const COMBINER_MAPS: FormulaMaps = makeCombinerMaps((slug) => slug);

export const COMBINER_STEP_SET: StepSet = makeStepSet({
  page: 'combiner',
  steps: COMBINER_STEPS,
  compareBoxes: COMBINER_COMPARE_BOXES,
  extraBoxes: COMBINER_COMPARE_BOXES,
});
