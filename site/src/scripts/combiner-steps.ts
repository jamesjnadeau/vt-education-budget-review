/**
 * The combiner's steps, and the maps that tie the engine's tagged nodes to its boxes and to plain names.
 *
 * Nine steps (the design's "Steps" table). The engine steps keep the engine's ids (`students`,
 * `extra_weight`, ...) so the formula view groups rows by the engine's own tag; `start` and
 * `districts` have no engine step, and `districts` has no box (the picker is not a form box).
 * Pure data: no DOM.
 */

import { rowId, rowNumbers, slotBoxes } from './small-school-rows.ts';
import { makeStepSet, type StepSet } from './wizard/page-steps.ts';
import { MODEL_MAPS, SHORT_NAME, type FormulaMaps, type StepDef } from './wizard/steps.ts';

/** Each small-school row's three boxes: row 1 keeps these ids, row n is `…-n` (`rowId`). */
export const COMBINER_SCHOOL_IDS = {
  name: 'combiner-school',
  enrollment: 'combiner-enrollment',
  schoolIn: 'combiner-school-in',
} as const;

/** Every small-school row's name, enrollment and district boxes, rows 1..SMALL_SCHOOL_CAP, row by row. */
export const COMBINER_SCHOOL_ROW_BOXES: readonly string[] = rowNumbers().flatMap((n) => [
  rowId(COMBINER_SCHOOL_IDS.name, n),
  rowId(COMBINER_SCHOOL_IDS.enrollment, n),
  rowId(COMBINER_SCHOOL_IDS.schoolIn, n),
]);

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
      '(the number of students who live in a district and are enrolled in school). The State counts them from the 11th ' +
      'to the 30th day of the school year, with a part-time student counted as part of one. State-placed students ' +
      '(the law counts them on their own) are already in the State’s long-term counts.',
    boxes: ['combiner-state-placed'],
    required: [],
  },
  {
    id: 'extra_weight',
    title: 'Counting some students extra',
    bar: 'Extra weight',
    ask:
      'The law counts some students extra. That extra is called weight. ' +
      'Students from lower-income homes and students learning English each add weight. ' +
      'The State already counts them for each district. Where it does not, how many are in the whole group?',
    boxes: ['combiner-poverty', 'combiner-el'],
    required: ['combiner-poverty', 'combiner-el'],
  },
  {
    id: 'sparse_small',
    title: 'Sparse areas and a small school',
    bar: 'Sparse areas',
    ask:
      'A district where few people live in each square mile can count extra students. ' +
      'A very small school can add weight too, but only where 55 or fewer people live in each square mile. ' +
      'How many people live in each square mile?',
    // Rows 2..10 are made by the page script; each row has the three boxes.
    boxes: ['combiner-density', ...COMBINER_SCHOOL_ROW_BOXES],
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
      'Here the State turns spending per weighted student into a tax rate. It compares that spending to a yield, a dollar amount the State sets each year. ' +
      'In some years, spending far above the statewide average (called excess spending) adds to the rate. ' +
      'Act 84 (a 2024 law that lowers the rate for some districts, by less each year) can cut it. ' +
      'The law says a combined district gets the largest cut any of its districts had, so that box starts there.',
    boxes: ['combiner-avg', 'combiner-act84'],
    required: ['combiner-avg', 'combiner-act84'],
  },
  {
    id: 'result',
    title: 'Result',
    bar: 'Result',
    ask: "Each town's tax rate if the districts were combined, and every number behind it.",
    boxes: [],
    required: [],
  },
  {
    // The card's boxes sit on this step's panel, outside the form, so they are not in `boxes`; see COMBINER_COMPARE_BOXES.
    id: 'compare',
    title: 'How the new formula would work',
    bar: 'New formula',
    ask:
      'This is not law yet. It follows Act 73 (a 2025 law that sets up a new school funding formula) as Act 170 (a 2026 law) changed it. ' +
      "Here is what it would do to each town's rate in your group.",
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
  // Rows 2..10 name their number. Row 1's district label above stays as it was.
  ...Object.fromEntries(
    rowNumbers()
      .slice(1)
      .flatMap((n) => [
        [rowId(COMBINER_SCHOOL_IDS.name, n), `Small school ${n} name`],
        [rowId(COMBINER_SCHOOL_IDS.enrollment, n), `Small school ${n} enrollment`],
        [rowId(COMBINER_SCHOOL_IDS.schoolIn, n), `Small school ${n}’s district`],
      ]),
  ),
  'combiner-factor': 'Spending factor',
  'combiner-avg': 'Statewide average spending per weighted student',
  'combiner-act84': 'Act 84 rate decrease',
  'combiner-fy2025': 'Combined education spending in FY2025',
  'combiner-frate': 'Statewide tax rate to assume',
  'combiner-fyield': 'Yield for extra spending',
};

const BLANK_SCHOOL_WEIGHT = 'sparse.blank_school.school.';

/**
 * The four totals `blockBlankSmallSchools` rebuilds, and the total each one replaces. A rebuilt total is named
 * for the total it replaces plus what it adds, so one strip never shows two rows with the same name.
 */
const REBUILT_TOTAL: Record<string, string> = {
  'sparse.blank_school.demographic_total': 'weights.demographic_total',
  'sparse.blank_school.all_weights_total': 'weights.all_total',
  'sparse.blank_school.before_floor': 'sparse.before_floor',
  'sparse.blank_school.total': 'sparse.weighted_total',
};
const REBUILT_SUFFIX = ', with the extra weight for schools with a blank enrollment added';

/**
 * `/model/` names that say "your town", "your district" or "your FY2025 spending". A combiner strip is about a
 * group of districts, or one of several towns, so each is reworded.
 */
const YOUR_NAMES: Record<string, string> = {
  // A strip shows one town at a time.
  'spend.cla': "the town's appraisal ratio",
  'result.billed': "the town's tax rate as billed",
  // District-wide: the pooled district (or a member alone), before any town's appraisal ratio.
  'state.equalized': "equalized rate of the district (before a town's appraisal ratio)",
  'compare.equalized_rate': "new-formula rate of the group (before a town's appraisal ratio)",
  'compare.fy2025_spending': "the group's FY2025 spending",
};

/**
 * `/model/` names that say "today's rate". Both of step 9's rates are "if combined": the one it
 * compares with is the rate if combined under today's rules, never a town's rate today.
 */
const TODAY_NAMES: Record<string, string> = {
  'compare.rate_gap': 'rate under today’s rules, above the statewide rate',
  'compare.difference': 'change from the rate under today’s rules',
};

/**
 * AOE's own weighted amounts for a member (P2 of plan 2026-12-19-combiner-rate-today), and the pool's small-school
 * amount carried from them. No box links them: they are the State's figures, never typed.
 */
const PUBLISHED_NAMES: Record<string, string> = {
  'weights.grade.prek.published': 'change for pre-K (the State’s figure)',
  'weights.grade.g68.published': 'change for grades 6–8 (the State’s figure)',
  'weights.grade.g912.published': 'change for grades 9–12 (the State’s figure)',
  'weights.poverty.published': 'extra for low-income homes (the State’s figure)',
  'weights.english.published': 'extra for English learners (the State’s figure)',
  'sparse.weight.published': 'extra for sparse areas (the State’s figure)',
  'sparse.small_school.published': 'extra for small schools (the State’s figure)',
  'sparse.small_school.carried': 'extra for small schools, kept from the districts',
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
      // School n of the engine's numbered slot leads to row n's enrollment box.
      ...slotBoxes(COMBINER_SCHOOL_IDS.enrollment),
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
      ...YOUR_NAMES,
      ...TODAY_NAMES,
      ...PUBLISHED_NAMES,
    },
    boxLabel: BOX_LABEL,
    nameOfKey: (key) => {
      if (key.startsWith(MEMBER_SPENDING)) return `${nameOfSlug(key.slice(MEMBER_SPENDING.length))} education spending`;
      // Strip the whole prefix: `sparse.blank_school.total` and the other rebuilt totals are not schools.
      if (key.startsWith(BLANK_SCHOOL_WEIGHT)) return `${key.slice(BLANK_SCHOOL_WEIGHT.length)} extra weight (enrollment blank)`;
      const replaced = REBUILT_TOTAL[key];
      return replaced === undefined ? undefined : `${SHORT_NAME[replaced]}${REBUILT_SUFFIX}`;
    },
    foldNoun: { 'spend.pooled_base': 'districts' },
    withInputSource: true,
    pickedBy: { 'sparse.weight': 'combiner-density' },
  };
}

/**
 * The maps with every slot and key that leads to a hidden box taken out. The page hides the State-placed box when
 * every pick has AOE's long-term counts, and the poverty, English learner and small-school boxes when every pick has
 * AOE's weighted amounts (plan 2026-12-19-combiner-rate-today, P2). A figure the State published for every pick is
 * then not the visitor's number, so its chip must not say "Your number in …" or lead to a box no one can see.
 */
export function withoutHiddenBoxes(maps: FormulaMaps, hidden: ReadonlySet<string>): FormulaMaps {
  if (hidden.size === 0) return maps;
  const keep = (table: Readonly<Record<string, string>>): Record<string, string> =>
    Object.fromEntries(Object.entries(table).filter(([, box]) => !hidden.has(box)));
  return { ...maps, boxForSlot: keep(maps.boxForSlot), boxForKey: keep(maps.boxForKey) };
}

/** The maps with a district's slug as its name: for tests, and the default where a page has no names. */
export const COMBINER_MAPS: FormulaMaps = makeCombinerMaps((slug) => slug);

/**
 * Step 9's math box: the page's maps plus the card's three boxes, which sit on step 9 outside the form. Without
 * them a blank FY2025 box would show the engine's own reason ("Your district's education spending in FY2025")
 * instead of naming the box. Only step 9 uses this: the strips on steps 3 to 8 lead only to boxes on a step.
 */
export function withCardBoxes(maps: FormulaMaps): FormulaMaps {
  return {
    ...maps,
    boxForSlot: {
      ...maps.boxForSlot,
      fy2025_spending: 'combiner-fy2025',
      statewide_rate: 'combiner-frate',
      supplemental_yield: 'combiner-fyield',
    },
  };
}

export const COMBINER_STEP_SET: StepSet = makeStepSet({
  page: 'combiner',
  steps: COMBINER_STEPS,
  compareBoxes: COMBINER_COMPARE_BOXES,
  extraBoxes: COMBINER_COMPARE_BOXES,
});
