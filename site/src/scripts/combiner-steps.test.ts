/**
 * The combiner's step list, its formula maps and its step set.
 *
 * The formula view draws a strip from the engine's tagged nodes (`tagOf`), so what a tag leads to
 * (a box on this page, a plain name) is this page's own table. The tests below walk the same
 * trees `model/src/combine-tags.test.ts` pins (built with `runCombiner`) and hold the tables
 * against them: every input chip either leads to a box that is on a step or is plain text on purpose,
 * and every key a combiner tree can carry has a plain name.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  runCombiner,
  STEP_KEYS,
  tagOf,
  walk,
  type CalcNode,
  type CombinerMember,
  type CombinerOptions,
  type CombinerResult,
  type EngineContext,
  type MembershipInput,
  type MembershipResult,
  type SmallSchool,
} from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import {
  COMBINER_COMPARE_BOXES,
  COMBINER_MAPS,
  COMBINER_SCHOOL_ROW_BOXES,
  COMBINER_STEP_SET,
  COMBINER_STEPS,
  makeCombinerMaps,
  withoutHiddenBoxes,
} from './combiner-steps.ts';
import { slotBoxes } from './small-school-rows.ts';
import { COMBINER_SCHOOL_ROWS } from './small-school-rows-dom.ts';
import { madeRowBoxIds } from './small-school-rows-dom.test-support.ts';
import { stepRows } from './wizard/formula.ts';
import { SHORT_NAME as MODEL_SHORT_NAME } from './wizard/steps.ts';

// ---------------------------------------------------------------------------
// The step list
// ---------------------------------------------------------------------------

/** Small-school rows 2..10's name, enrollment and district boxes, row by row: the page script makes these rows. */
const MADE_ROW_BOXES: readonly string[] = [2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((n) => [
  `combiner-school-${n}`,
  `combiner-enrollment-${n}`,
  `combiner-school-in-${n}`,
]);

const EXPECTED_STEPS: ReadonlyArray<{ id: string; boxes: string[]; required: string[] }> = [
  { id: 'start', boxes: ['combiner-year'], required: [] },
  { id: 'districts', boxes: [], required: [] },
  { id: 'students', boxes: ['combiner-state-placed'], required: [] },
  { id: 'extra_weight', boxes: ['combiner-poverty', 'combiner-el'], required: ['combiner-poverty', 'combiner-el'] },
  {
    id: 'sparse_small',
    boxes: ['combiner-density', 'combiner-school', 'combiner-enrollment', 'combiner-school-in', ...MADE_ROW_BOXES],
    required: ['combiner-density'],
  },
  { id: 'spending_town', boxes: ['combiner-factor'], required: ['combiner-factor'] },
  { id: 'state_figure', boxes: ['combiner-avg', 'combiner-act84'], required: ['combiner-avg', 'combiner-act84'] },
  { id: 'result', boxes: [], required: [] },
  { id: 'compare', boxes: [], required: [] },
];

describe('COMBINER_STEPS', () => {
  it('has the nine steps, in order, each with its boxes and its required boxes', () => {
    expect(COMBINER_STEPS.map((s) => ({ id: s.id, boxes: s.boxes, required: s.required }))).toEqual(EXPECTED_STEPS);
  });

  it('keeps every required box on its own step', () => {
    for (const s of COMBINER_STEPS) {
      for (const r of s.required) expect(s.boxes, `${s.id} requires ${r}`).toContain(r);
    }
  });

  it('puts every box on exactly one step', () => {
    const all = COMBINER_STEPS.flatMap((s) => s.boxes);
    expect(new Set(all).size).toBe(all.length);
    // 11 boxes, plus small-school rows 2..10 (three boxes each).
    expect(all).toHaveLength(11 + 27);
  });

  it('names the three card boxes the step-9 card uses, in the order the card shows them', () => {
    expect(COMBINER_COMPARE_BOXES).toEqual(['combiner-fy2025', 'combiner-frate', 'combiner-fyield']);
  });

  it('gives every step a title, a short bar name and an ask', () => {
    for (const s of COMBINER_STEPS) {
      expect(s.title.trim(), `${s.id} title`).not.toBe('');
      expect(s.ask.trim(), `${s.id} ask`).not.toBe('');
      expect(s.bar.trim(), `${s.id} bar`).not.toBe('');
      expect(s.bar.length, `${s.id} bar "${s.bar}"`).toBeLessThanOrEqual(14);
    }
    expect(new Set(COMBINER_STEPS.map((s) => s.bar)).size).toBe(COMBINER_STEPS.length);
    expect(new Set(COMBINER_STEPS.map((s) => s.title)).size).toBe(COMBINER_STEPS.length);
  });

  it('uses no word about saving, ranking or scoring a group, and no ids or jargon in public text', () => {
    for (const s of COMBINER_STEPS) {
      for (const text of [s.title, s.bar, s.ask]) {
        expect(text, `${s.id}: ${text}`).not.toMatch(/\b(sav(e|es|ed|ing|ings)|best|better|worse|worst|rank\w*|scor\w*|top|winner\w*)\b/i);
        expect(text, `${s.id}: ${text}`).not.toMatch(/combiner-|_/);
      }
    }
  });

  it('keeps each sentence of an ask short enough for a 5th-grade reader', () => {
    for (const s of COMBINER_STEPS) {
      const sentences = s.ask.split(/(?<=[.?!])\s+/);
      for (const sentence of sentences) {
        // A gloss in brackets is part of its sentence; count every word.
        const words = sentence.split(/\s+/).filter(Boolean).length;
        expect(words, `${s.id}: "${sentence}"`).toBeLessThanOrEqual(32);
      }
    }
  });

  it('glosses each legal term the first time an ask uses it', () => {
    const terms = [
      'supervisory union',
      'average daily membership',
      'common level of appraisal',
      'State-placed students',
      'Act 73',
      'Act 170',
      'Act 84',
    ];
    for (const term of terms) {
      const first = COMBINER_STEPS.find((s) => s.ask.includes(term));
      expect(first, `no ask uses "${term}"`).toBeDefined();
      const at = (first as { ask: string }).ask.indexOf(term);
      const after = (first as { ask: string }).ask.slice(at + term.length);
      expect(after.startsWith(' ('), `"${term}" in step ${first?.id} has no gloss: ...${after.slice(0, 30)}`).toBe(true);
    }
  });
});

// The exact public text, written out by hand: a reworded title, ask, bar or box label is a decision, not an accident.
const EXPECTED_TEXT: ReadonlyArray<{ id: string; title: string; bar: string; ask: string }> = [
  {
    id: 'start',
    title: 'Start',
    bar: 'Start',
    ask:
      'Pick how to build your group: a merger study group, a supervisory union (a set of school districts that share one main office), ' +
      'or districts you pick yourself. Then pick the school year.',
  },
  {
    id: 'districts',
    title: 'Your districts',
    bar: 'Districts',
    ask: 'Search for districts and add the ones you want to look at together. You need two or more that can be combined.',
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
  },
  {
    id: 'extra_weight',
    title: 'Counting some students extra',
    bar: 'Extra weight',
    ask:
      'The law counts some students extra. That extra is called weight. ' +
      'Students from lower-income homes and students learning English each add weight. ' +
      'The State already counts them for each district. Where it does not, how many are in the whole group?',
  },
  {
    id: 'sparse_small',
    title: 'Sparse areas and a small school',
    bar: 'Sparse areas',
    ask:
      'A district where few people live in each square mile can count extra students. ' +
      'A very small school can add weight too, but only where 55 or fewer people live in each square mile. ' +
      'How many people live in each square mile?',
  },
  {
    id: 'spending_town',
    title: 'Spending',
    bar: 'Spending',
    ask:
      'How much would the new district spend? A factor of 1 means the same total as now. 0.95 means 5% less. ' +
      "Each town's tax rate also depends on its common level of appraisal (how close its listed property values are to what the property would sell for).",
  },
  {
    id: 'state_figure',
    title: "The State's figure",
    bar: 'State figure',
    ask:
      'Here the State turns spending per weighted student into a tax rate. It compares that spending to a yield, a dollar amount the State sets each year. ' +
      'In some years, spending far above the statewide average (called excess spending) adds to the rate. ' +
      'Act 84 (a 2024 law that lowers the rate for some districts, by less each year) can cut it. ' +
      // Was 'No one has said what cut a combined district would get, so that box is a guess.' Act 84 Sec. 3(g)(1),
      // added by Act 183 Sec. 17, says what it gets (owner decision on PR #172, 2026-12-20).
      'The law says a combined district gets the largest cut any of its districts had, so that box starts there.',
  },
  {
    id: 'result',
    title: 'Result',
    bar: 'Result',
    ask: "Each town's tax rate if the districts were combined, and every number behind it.",
  },
  {
    id: 'compare',
    title: 'How the new formula would work',
    bar: 'New formula',
    ask:
      'This is not law yet. It follows Act 73 (a 2025 law that sets up a new school funding formula) as Act 170 (a 2026 law) changed it. ' +
      "Here is what it would do to each town's rate in your group.",
  },
];

const EXPECTED_LABELS: Record<string, string> = {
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
  // Small-school rows 2..10.
  ...Object.fromEntries(
    [2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((n) => [
      [`combiner-school-${n}`, `Small school ${n} name`],
      [`combiner-enrollment-${n}`, `Small school ${n} enrollment`],
      [`combiner-school-in-${n}`, `District small school ${n} is in`],
    ]),
  ),
};

describe('the public text, pinned', () => {
  it('has the nine titles, bars and asks, each on its own step', () => {
    expect(COMBINER_STEPS.map((s) => ({ id: s.id, title: s.title, bar: s.bar, ask: s.ask }))).toEqual(EXPECTED_TEXT);
  });

  it('has the 41 box labels (14, plus three for each of small-school rows 2..10), each on its own box', () => {
    expect(Object.keys(EXPECTED_LABELS)).toHaveLength(14 + 27);
    expect(COMBINER_MAPS.boxLabel).toEqual(EXPECTED_LABELS);
  });
});

// ---------------------------------------------------------------------------
// The step set
// ---------------------------------------------------------------------------

describe('COMBINER_STEP_SET', () => {
  const set = COMBINER_STEP_SET;

  it('is the page "combiner" with the nine ids', () => {
    expect(set.page).toBe('combiner');
    expect(set.ids).toEqual(EXPECTED_STEPS.map((s) => s.id));
    expect(set.steps).toBe(COMBINER_STEPS);
  });

  it('numbers the steps from 1, with Students at 3 (so "Go to step 3" links work)', () => {
    expect(set.numberOf('students')).toBe(3);
    expect(EXPECTED_STEPS.map((s) => set.numberOf(s.id))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(set.numberOf('not_a_step')).toBe(0);
    // The model's own step ids that the combiner lacks are not on this page.
    expect(set.numberOf('capital_reserve')).toBe(0);
  });

  it('titles each step from the list, and gives "" for a step the page does not have', () => {
    for (const s of COMBINER_STEPS) expect(set.titleOf(s.id)).toBe(s.title);
    expect(set.titleOf('nope')).toBe('');
  });

  it('lists the form boxes in step order, then the card boxes after them', () => {
    const form = EXPECTED_STEPS.flatMap((s) => s.boxes);
    expect(set.boxes).toEqual(form);
    expect(set.boxOrder).toEqual([...form, ...COMBINER_COMPARE_BOXES]);
    // A share link and a reset touch the card boxes too.
    expect(set.allBoxes).toEqual([...form, ...COMBINER_COMPARE_BOXES]);
  });

  it('maps each box to its step, and the card boxes to compare', () => {
    for (const s of EXPECTED_STEPS) for (const box of s.boxes) expect(set.stepOfBox.get(box), box).toBe(s.id);
    for (const box of COMBINER_COMPARE_BOXES) expect(set.stepOfBox.get(box), box).toBe('compare');
    expect(set.stepOfBox.size).toBe(11 + 27 + COMBINER_COMPARE_BOXES.length);
  });
});

// ---------------------------------------------------------------------------
// The scenarios: the trees the tag test pins, built again here
// ---------------------------------------------------------------------------

// The members and options are the ones `model/src/combine.fixtures.ts` builds (the tag test's), written out here:
// a site test cannot import a file from the model project's source (tsc: TS2878).

interface CombinerScenario {
  readonly members: readonly CombinerMember[];
  readonly opts: CombinerOptions;
}

/** A district with only K-5 pupils, one year of counts, nothing that carries a weight. */
function k5Only(entity: string, pupils: number | null): MembershipInput {
  return {
    entity,
    adm_years: [
      { fiscal_year: 2026, prekindergarten: 0, kindergarten_through_5: pupils, grades_6_through_8: 0, grades_9_through_12: 0 },
    ],
    state_placed_fte: 0,
    poverty_185_fpl: 0,
    english_learners: 0,
    persons_per_square_mile: 120,
    small_schools: [],
    source: 'test fixture',
  };
}

/** Pupils in every band and both years, so the grade weights and the two-year counts carry real numbers. */
const fullDistrict = (entity: string, scale: number): MembershipInput => ({
  ...k5Only(entity, null),
  adm_years: [
    { fiscal_year: 2025, prekindergarten: 10 * scale, kindergarten_through_5: 100 * scale, grades_6_through_8: 60 * scale, grades_9_through_12: 40 * scale },
    { fiscal_year: 2026, prekindergarten: 20 * scale, kindergarten_through_5: 200 * scale, grades_6_through_8: 100 * scale, grades_9_through_12: 80 * scale },
  ],
  state_placed_fte: 5,
  poverty_185_fpl: 40,
  english_learners: 8,
});

function member(
  entity: string,
  membership: MembershipInput,
  spending: number | null,
  towns: ReadonlyArray<readonly [string, number | null]>,
  act84: number | null = 0,
): CombinerMember {
  return {
    entity,
    membership: { ...membership, entity },
    education_spending: spending,
    act84_decrease: act84,
    towns: towns.map(([town, cla]) => ({ town, cla, cla_source: 'test fixture' })),
  };
}

const OPTIONS: CombinerOptions = {
  consolidation_factor: 1,
  pooled_act84_decrease: 0,
  pooled_persons_per_square_mile: 120,
  statewide_average_per_pupil: 10_000,
  town_districts: {},
};
const POOLED_INPUTS = { state_placed_fte: 2, poverty_185_fpl: 10, english_learners: 3 } as const;

const A = (): CombinerMember => member('ud/a', k5Only('ud/a', 100), 1_000_000, [['town/a', 1]]);
const B = (): CombinerMember => member('ud/b', k5Only('ud/b', 200), 2_400_000, [['town/b', 1]]);

const withSchool = (m: CombinerMember, enrollment: number, density: number): CombinerMember => ({
  ...m,
  membership: {
    ...m.membership,
    persons_per_square_mile: density,
    small_schools: [{ name: 'Hilltop School', average_two_year_enrollment: enrollment }],
  },
});

const withBlankSchool = (m: CombinerMember, name = 'Hilltop School'): CombinerMember => ({
  ...m,
  membership: { ...m.membership, persons_per_square_mile: 40, small_schools: [{ name, average_two_year_enrollment: null }] },
});

/** The page's own member shape (`toMember` in `combiner-view.ts`): a member's density is blank. */
const asOnThePage = (m: CombinerMember, school: SmallSchool | null = null): CombinerMember => ({
  ...m,
  membership: { ...m.membership, persons_per_square_mile: null, small_schools: school === null ? [] : [school] },
});
const TYPED_SCHOOL: SmallSchool = { name: 'Hilltop School', average_two_year_enrollment: 80 };
const pageMembers = (): CombinerMember[] => [asOnThePage(A()), asOnThePage(B(), TYPED_SCHOOL)];

/** The page's member shape from P2 of plan 2026-12-19-combiner-rate-today: AOE's long-term counts and published amounts. */
const withPublished = (m: CombinerMember, smallSchool: number): CombinerMember => ({
  ...m,
  membership: {
    ...m.membership,
    adm_years: [],
    long_term: {
      bands: { prekindergarten: 4, kindergarten_through_5: 50, grades_6_through_8: 30, grades_9_through_12: 20 },
      source: 'AOE FY2026 weighting file',
      includes_state_placed: true,
    },
    published_weights: {
      grade: { prekindergarten: -2, grades_6_through_8: 10.8, grades_9_through_12: 7.8 },
      poverty: 12.4,
      english_learner: 3.1,
      sparsity: 12.5,
      small_school: smallSchool,
      ltwadm: 104 + 44.6 + smallSchool,
      source: 'AOE FY2026 weighting file',
    },
    state_placed_fte: null,
    poverty_185_fpl: 12,
    english_learners: 3,
    persons_per_square_mile: null,
    small_schools: [],
  },
});
const publishedMembers = (): CombinerMember[] => [withPublished(A(), 6.5), withPublished(B(), 0)];

/** A member that did not publish its three student-type counts: the pooled boxes become live nodes. */
const unpublishedMembers = (): CombinerMember[] => [
  member('ud/a', fullDistrict('ud/a', 1), 5_000_000, [['town/a', 0.8]], 0.03),
  member(
    'ud/b',
    { ...fullDistrict('ud/b', 2), state_placed_fte: null, poverty_185_fpl: null, english_learners: null },
    11_000_000,
    [['town/b', 1.1]],
    0.05,
  ),
];
const unpublishedOpts: CombinerOptions = { ...OPTIONS, pooled_act84_decrease: 0.04, pooled_inputs: POOLED_INPUTS };

const ALL_SCENARIOS: Record<string, CombinerScenario> = {
  twoDistrictPool: { members: [A(), B()], opts: { ...OPTIONS, consolidation_factor: 0.95, pooled_inputs: POOLED_INPUTS } },
  sharedTown: {
    members: [
      member('ud/a', k5Only('ud/a', 100), 1_000_000, [['town/a', 1], ['town/shared', 0.9]]),
      member('ud/b', k5Only('ud/b', 200), 2_400_000, [['town/b', 1], ['town/shared', 0.9]]),
    ],
    opts: { ...OPTIONS, pooled_inputs: POOLED_INPUTS },
  },
  smallSchool: {
    members: [A(), withSchool(B(), 80, 40)],
    opts: { ...OPTIONS, pooled_persons_per_square_mile: 40, pooled_inputs: POOLED_INPUTS },
  },
  act84Decrease: {
    members: [
      member('ud/a', fullDistrict('ud/a', 1), 5_000_000, [['town/a', 0.8], ['town/a2', 1.05]], 0.03),
      member('ud/b', fullDistrict('ud/b', 2), 11_000_000, [['town/b', 1.1]], 0.05),
    ],
    opts: { ...OPTIONS, pooled_act84_decrease: 0.04, pooled_inputs: POOLED_INPUTS },
  },
  unpublishedCounts: { members: unpublishedMembers(), opts: unpublishedOpts },
  blankSmallSchool: { members: [A(), withBlankSchool(B())], opts: { ...OPTIONS, pooled_persons_per_square_mile: 40 } },
  // A school whose name has a full stop in it: the name is read from the key, so it must survive.
  blankSchoolWithStop: {
    members: [A(), withBlankSchool(B(), 'St. Albans School')],
    opts: { ...OPTIONS, pooled_persons_per_square_mile: 40 },
  },
  estimatesTicked: {
    members: unpublishedMembers(),
    opts: { ...unpublishedOpts, pooled_inputs_estimated: { poverty_185_fpl: true, english_learners: true } },
  },
  pageShape: { members: pageMembers(), opts: { ...OPTIONS, pooled_persons_per_square_mile: 40 } },
  pageShapeNoDensity: { members: pageMembers(), opts: { ...OPTIONS, pooled_persons_per_square_mile: null } },
  publishedWeights: { members: publishedMembers(), opts: { ...OPTIONS, pooled_persons_per_square_mile: 40 } },
  publishedWeightsDense: { members: publishedMembers(), opts: { ...OPTIONS, pooled_persons_per_square_mile: 60 } },
};

interface Tree {
  readonly label: string;
  readonly roots: readonly CalcNode[];
}

interface Run {
  readonly name: string;
  readonly result: CombinerResult;
  readonly ctx: EngineContext;
  /** The sets of roots the page would hand `stepRows` together: the district's, each member's, each town's. */
  readonly trees: readonly Tree[];
  /** Every node under every root, once each. */
  readonly nodes: readonly CalcNode[];
}

const membershipRoots = (m: MembershipResult): CalcNode[] => [
  m.total,
  m.enteredHeadcountBothYears,
  m.gradeWeightTotal,
  m.demographicWeightTotal,
  m.allWeightsTotal,
  m.beforeHoldHarmless,
];

function nodesUnder(roots: readonly CalcNode[]): CalcNode[] {
  const byId = new Map<string, CalcNode>();
  for (const root of roots) {
    walk(root, (n) => {
      if (!byId.has(n.id)) byId.set(n.id, n);
    });
  }
  return [...byId.values()];
}

/** The FY2026 parameter file: it has the Act 84 transition, so the Act 84 box is in the tree. */
const PARAMETERS = loadParameterFile(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'model', 'parameters', 'fy2026.yaml'));

function runOf(name: string, scenario: CombinerScenario): Run {
  const result = runCombiner(PARAMETERS, scenario.members, scenario.opts);
  const trees: Tree[] = [
    {
      label: 'pooled district',
      roots: [result.pooled.perPupil, result.pooled.membership.total, result.pooled.spending, ...membershipRoots(result.pooled.membership)],
    },
    ...result.members.map((m) => ({ label: `${m.entity} alone`, roots: [m.perPupil, m.spending, ...membershipRoots(m.membership)] })),
    ...result.townTrees.map((t) => ({ label: `${t.town} pooled`, roots: [t.pooled.billedRate] })),
    // A town every serving district joins has no today tree (Q30).
    ...result.townTrees.flatMap((t) => (t.today === null ? [] : [{ label: `${t.town} today`, roots: [t.today.billedRate] }])),
  ];
  return { name, result, ctx: result.ctx, trees, nodes: nodesUnder(trees.flatMap((t) => t.roots)) };
}

const RUNS: readonly Run[] = Object.entries(ALL_SCENARIOS).map(([name, scenario]) => runOf(name, scenario));
const runNamed = (name: string): Run => {
  const found = RUNS.find((r) => r.name === name);
  if (found === undefined) throw new Error(`no scenario ${name}`);
  return found;
};

const keyOf = (r: Run, n: CalcNode): string | undefined => tagOf(r.ctx, n)?.key;

/** Every key a tagged node carries, in any scenario. */
const ALL_KEYS: ReadonlySet<string> = new Set(RUNS.flatMap((r) => r.nodes.map((n) => keyOf(r, n)).filter((k): k is string => k !== undefined)));

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

const DISTRICT_NAMES: Record<string, string> = { 'ud/a': 'Quarry Valley', 'ud/b': 'Maple Ridge' };
const MAPS = makeCombinerMaps((slug) => DISTRICT_NAMES[slug] ?? `Unknown ${slug.length}`);

const nameFor = (key: string): string | undefined => MAPS.nameOfKey?.(key) ?? MAPS.shortName[key];

/** A plain name never shows a key's own words or a slug. */
const RAW_WORDS = ['spend.', 'sparse.', 'students.', 'weights.', 'result.', 'state.', 'compare.', 'ud/', 'town/'];

describe('the walked trees are the ones the tag test pins', () => {
  it('carry every new key and both keyed families', () => {
    for (const key of [
      'spend.pooled_base',
      'spend.pooled',
      'spend.factor',
      'sparse.blank_school.total',
      'sparse.blank_school.before_floor',
      'sparse.blank_school.demographic_total',
      'sparse.blank_school.all_weights_total',
      'sparse.blank_school.school.Hilltop School',
      'sparse.blank_school.school.St. Albans School',
      'spend.member.ud/a',
      'spend.member.ud/b',
      'sparse.small_school.weight',
      'sparse.weight',
      // AOE's published amounts and the pool's carried small-school amount (plan 2026-12-19-combiner-rate-today, P2).
      'weights.grade.prek.published',
      'weights.grade.g68.published',
      'weights.grade.g912.published',
      'weights.poverty.published',
      'weights.english.published',
      'sparse.weight.published',
      'sparse.small_school.published',
      'sparse.small_school.carried',
    ]) {
      expect(ALL_KEYS.has(key), key).toBe(true);
    }
    expect(runNamed('blankSmallSchool').result.pooled.perPupil.value).toBeNull();
    expect(runNamed('sharedTown').result.towns.map((t) => t.town)).toContain('town/shared');
  });
});

describe('COMBINER_MAPS names', () => {
  it('gives every key a combiner tree can carry a plain name', () => {
    const problems: string[] = [];
    for (const key of ALL_KEYS) {
      const name = nameFor(key);
      if (name === undefined || name.trim() === '') {
        problems.push(`${key}: no name`);
        continue;
      }
      for (const raw of RAW_WORDS) if (name.includes(raw)) problems.push(`${key}: "${name}" has "${raw}"`);
    }
    expect(problems).toEqual([]);
  });

  it('names a member by its district, through the function the page passes', () => {
    const asked: string[] = [];
    const maps = makeCombinerMaps((slug) => {
      asked.push(slug);
      return DISTRICT_NAMES[slug] ?? slug;
    });
    expect(maps.nameOfKey?.('spend.member.ud/a')).toBe('Quarry Valley education spending');
    expect(maps.nameOfKey?.('spend.member.ud/b')).toBe('Maple Ridge education spending');
    expect(asked).toEqual(['ud/a', 'ud/b']);
    // The default value has no names to give: it says the slug, and only the test and the page's default use it.
    expect(COMBINER_MAPS.nameOfKey?.('spend.member.ud/a')).toBe('ud/a education spending');
  });

  it('names a blank school by the school, reading the whole name after the prefix', () => {
    expect(MAPS.nameOfKey?.('sparse.blank_school.school.Hilltop School')).toBe('Hilltop School extra weight (enrollment blank)');
    expect(MAPS.nameOfKey?.('sparse.blank_school.school.St. Albans School')).toBe('St. Albans School extra weight (enrollment blank)');
  });

  it('does not take the rebuilt totals for schools', () => {
    for (const key of ['total', 'before_floor', 'demographic_total', 'all_weights_total']) {
      const name = MAPS.nameOfKey?.(`sparse.blank_school.${key}`);
      expect(name, key).toBeDefined();
      expect(name, key).not.toContain('enrollment blank');
    }
    // Each rebuilt total has its own name: not the total it replaces (one strip shows both), and not each other's.
    const SUFFIX = ', with the extra weight for schools with a blank enrollment added';
    const REBUILT: ReadonlyArray<readonly [string, string, string]> = [
      ['sparse.blank_school.total', 'sparse.weighted_total', `weighted students${SUFFIX}`],
      ['sparse.blank_school.before_floor', 'sparse.before_floor', `weighted students before the floor${SUFFIX}`],
      ['sparse.blank_school.demographic_total', 'weights.demographic_total', `extra from other weights${SUFFIX}`],
      ['sparse.blank_school.all_weights_total', 'weights.all_total', `change from all weights${SUFFIX}`],
    ];
    for (const [key, replaced, want] of REBUILT) {
      expect(MAPS.nameOfKey?.(key), key).toBe(want);
      expect(MAPS.nameOfKey?.(key), key).not.toBe(MAPS.shortName[replaced]);
    }
    expect(new Set(REBUILT.map(([key]) => MAPS.nameOfKey?.(key))).size).toBe(4);
  });

  it('leaves every other key to the short-name table', () => {
    for (const key of ['spend.per_pupil', 'state.average', 'students.total', 'spend.factor', 'spend.pooled', 'sparse.small_school.weight']) {
      expect(MAPS.nameOfKey?.(key), key).toBeUndefined();
    }
  });

  it('says what the pooled spending nodes are, in words a reader knows', () => {
    expect(MAPS.shortName['spend.pooled_base']).toBe('published spending of the districts, added up');
    expect(MAPS.shortName['spend.factor']).toBe('spending factor');
    expect(MAPS.shortName['spend.pooled']).toBe('spending of the combined district');
  });

  it('names a town by "the town", not "your"', () => {
    expect(MAPS.shortName['spend.cla']).toBe("the town's appraisal ratio");
    expect(MAPS.shortName['result.billed']).toBe("the town's tax rate as billed");
  });

  it('rewords every /model/ name that says "your", and says no "your" anywhere a strip can show', () => {
    const yours = Object.entries(MODEL_SHORT_NAME).filter(([, name]) => /\byour\b/i.test(name));
    // The five the review found; the list is read from /model/'s table, so a new "your" name there fails here.
    expect(yours.map(([key]) => key).sort()).toEqual(
      ['compare.equalized_rate', 'compare.fy2025_spending', 'result.billed', 'spend.cla', 'state.equalized'].sort(),
    );
    for (const [key, modelName] of yours) {
      expect(MAPS.shortName[key], key).toBeDefined();
      expect(MAPS.shortName[key], key).not.toBe(modelName);
    }
    expect(MAPS.shortName['state.equalized']).toBe("equalized rate of the district (before a town's appraisal ratio)");
    expect(MAPS.shortName['compare.equalized_rate']).toBe("new-formula rate of the group (before a town's appraisal ratio)");
    expect(MAPS.shortName['compare.fy2025_spending']).toBe("the group's FY2025 spending");
    for (const [key, name] of Object.entries(MAPS.shortName)) expect(name, key).not.toMatch(/\byour\b/i);
    for (const [box, label] of Object.entries(MAPS.boxLabel)) expect(label, box).not.toMatch(/\byour\b/i);
    for (const key of ALL_KEYS) expect(nameFor(key) ?? '', key).not.toMatch(/\byour\b/i);
  });
});

// ---------------------------------------------------------------------------
// Boxes
// ---------------------------------------------------------------------------

/** What each input key should lead to: the combiner's box, or null for plain text on purpose. */
const EXPECTED_BOX: ReadonlyArray<readonly [RegExp, string | null]> = [
  [/^students\.state_placed$/, 'combiner-state-placed'],
  [/^weights\.poverty_185\.later$/, 'combiner-poverty'],
  [/^weights\.english_learners\.later$/, 'combiner-el'],
  [/^sparse\.small_school\.enrollment$/, 'combiner-enrollment'],
  // The density box reaches the tree only through these two placeholders (see `BOX_FOR_KEY`).
  [/^sparse\.weight$/, 'combiner-density'],
  [/^sparse\.small_school\.weight$/, 'combiner-density'],
  [/^spend\.factor$/, 'combiner-factor'],
  [/^state\.average$/, 'combiner-avg'],
  [/^state\.act84_input$/, 'combiner-act84'],
  // NO_BOX: figures the page has no box for. The chip is plain text.
  [/^students\.adm\./, null],
  [/^students\.adm_average\./, null],
  [/^spend\.member\./, null],
  [/^spend\.cla$/, null],
  // AOE's long-term counts and published amounts, and the pool's carried small-school amount (plan
  // 2026-12-19-combiner-rate-today, P2): the State's figures, never typed, so no box.
  [/^students\.band_mean\./, null],
  [/^students\.entered$/, null],
  [/\.published$/, null],
  [/^sparse\.small_school\.carried$/, null],
];

const expectedBoxOf = (key: string): string | null | undefined => EXPECTED_BOX.find(([pattern]) => pattern.test(key))?.[1];

/**
 * What every step's rows say about the inputs of a run, with every box blank (so a blank input names its box):
 * the box each input term leads to, by node id, and the boxes a row names as blank. A blank small school's
 * enrollment feeds a pass-through row with no terms, so only the blank line reaches it.
 */
function inputBoxes(r: Run): { terms: Map<string, { key: string; box: string | null }>; blankNamed: Set<string> } {
  const terms = new Map<string, { key: string; box: string | null }>();
  const blankNamed = new Set<string>();
  const allBlank = new Set(COMBINER_STEP_SET.boxes);
  for (const tree of r.trees) {
    for (const step of STEP_KEYS) {
      for (const row of stepRows(r.ctx, tree.roots, step, allBlank, COMBINER_STEP_SET, COMBINER_MAPS)) {
        for (const term of row.terms) {
          if (term.kind === 'input') terms.set(term.nodeId, { key: row.key, box: term.box });
        }
        for (const box of row.blankBoxes) blankNamed.add(box);
      }
    }
  }
  return { terms, blankNamed };
}

describe('COMBINER_MAPS boxes', () => {
  it('is a set of maps that asks for input sources and the districts fold', () => {
    expect(COMBINER_MAPS.withInputSource).toBe(true);
    expect(COMBINER_MAPS.foldNoun).toEqual({ 'spend.pooled_base': 'districts' });
    expect(COMBINER_MAPS.pickedBy).toEqual({ 'sparse.weight': 'combiner-density' });
    expect(MAPS.withInputSource).toBe(true);
    expect(MAPS.foldNoun).toEqual({ 'spend.pooled_base': 'districts' });
    expect(MAPS.pickedBy).toEqual({ 'sparse.weight': 'combiner-density' });
  });

  it('leads each slot and key to the combiner box for it, and to no box the combiner lacks', () => {
    expect(COMBINER_MAPS.boxForSlot).toEqual({
      state_placed: 'combiner-state-placed',
      'poverty_185.later': 'combiner-poverty',
      'english_learners.later': 'combiner-el',
      density: 'combiner-density',
      ...slotBoxes('combiner-enrollment'),
      statewide_average: 'combiner-avg',
      act84_decrease: 'combiner-act84',
    });
    expect(COMBINER_MAPS.boxForKey).toEqual({
      'spend.factor': 'combiner-factor',
      'sparse.weight': 'combiner-density',
      'sparse.small_school.weight': 'combiner-density',
    });
    // The CLA, per-member spending, per-grade counts and last year's membership have no box here.
    for (const slot of ['cla', 'spending', 'prior_year_membership', 'adm.k5.later', 'capital_reserve', 'bond_exclusion']) {
      expect(COMBINER_MAPS.boxForSlot[slot], slot).toBeUndefined();
    }
  });

  it('points every box a chip can lead to at a box that is on a step', () => {
    const targets = [...Object.values(COMBINER_MAPS.boxForSlot), ...Object.values(COMBINER_MAPS.boxForKey), ...Object.values(COMBINER_MAPS.pickedBy ?? {})];
    for (const box of targets) expect(COMBINER_STEP_SET.boxes, box).toContain(box);
    // No chip leads to a box that is a /model/ id.
    for (const box of targets) expect(box.startsWith('combiner-'), box).toBe(true);
  });

  it('gives every box on the page a plain label', () => {
    for (const box of COMBINER_STEP_SET.boxOrder) {
      const label = COMBINER_MAPS.boxLabel[box];
      expect(label, box).toBeDefined();
      expect((label as string).trim(), box).not.toBe('');
      expect(label, box).not.toMatch(/combiner-/);
    }
  });

  describe.each(RUNS.map((r) => [r.name, r] as const))('%s: each typed input is mapped to a step box, or is plain text on purpose', (_name, r) => {
    it('leads to the box the hand table names', () => {
      const { terms, blankNamed } = inputBoxes(r);
      const problems: string[] = [];
      for (const n of r.nodes) {
        if (n.op !== 'input') continue;
        const key = keyOf(r, n);
        if (key === undefined) {
          problems.push(`untagged input "${n.label}"`);
          continue;
        }
        const want = expectedBoxOf(key);
        if (want === undefined) {
          problems.push(`${key} (input "${n.label}") is neither mapped nor in the no-box list`);
          continue;
        }
        const got = terms.get(n.id);
        if (got === undefined) {
          // AOE published a two-year average, not each year's count: the long-term "entered" node is a blank
          // display node no row shows (membership.ts), so it needs no term.
          if (key === 'students.entered' && n.value === null && want === null) continue;
          // No term shows it: it may only be a blank box named in a row's "needs" line.
          if (!(n.value === null && want !== null && blankNamed.has(want))) {
            problems.push(`${key} (input "${n.label}") shows in no row's terms, and no row names ${want} as blank`);
          }
          continue;
        }
        if (got.box !== want) problems.push(`${key} leads to ${got.box}, not ${want}`);
        if (got.box !== null && !COMBINER_STEP_SET.boxes.includes(got.box)) problems.push(`${key} leads to ${got.box}, which is on no step`);
      }
      expect(problems).toEqual([]);
    });
  });

  it('reaches every box the hand table names in some scenario, so no chip is checked only on paper', () => {
    const seen = new Set<string>();
    for (const r of RUNS) {
      const { terms, blankNamed } = inputBoxes(r);
      for (const term of terms.values()) if (term.box !== null) seen.add(term.box);
      for (const box of blankNamed) seen.add(box);
    }
    expect([...seen].sort()).toEqual(
      [
        'combiner-act84',
        'combiner-avg',
        'combiner-density',
        'combiner-el',
        'combiner-enrollment',
        'combiner-factor',
        'combiner-poverty',
        'combiner-state-placed',
      ].sort(),
    );
  });

});

describe('the pooled spending row', () => {
  it('folds under "sum of N districts" from three terms up', () => {
    const members = ['a', 'b', 'c'].map((s) =>
      ({ ...A(), entity: `ud/${s}`, membership: { ...A().membership, entity: `ud/${s}` }, towns: [{ town: `town/${s}`, cla: 1, cla_source: 'test' }] }) satisfies CombinerMember,
    );
    const result = runCombiner(PARAMETERS, members, OPTIONS);
    const rows = stepRows(result.ctx, [result.pooled.spending], 'spending_town', new Set(), COMBINER_STEP_SET, makeCombinerMaps((s) => s));
    const base = rows.find((row) => row.key === 'spend.pooled_base');
    expect(base?.foldNoun).toBe('districts');
    expect(base?.terms).toHaveLength(3);
    // The terms are the members' own spending, named "<district> education spending".
    expect(base?.terms.map((t) => t.name)).toEqual(['ud/a education spending', 'ud/b education spending', 'ud/c education spending']);
    // Two districts read on one line.
    const two = runNamed('twoDistrictPool');
    const twoRows = stepRows(two.ctx, [two.result.pooled.spending], 'spending_town', new Set(), COMBINER_STEP_SET, COMBINER_MAPS);
    expect(twoRows.find((row) => row.key === 'spend.pooled_base')?.foldNoun).toBeUndefined();
  });
});

describe('the combiner page', () => {
  // Task 8 left this one to the page's task: the page did not exist yet.
  it('has every box of COMBINER_STEPS as an element id in CombinerWizardPage.astro', () => {
    const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'components', 'CombinerWizardPage.astro'), 'utf8');
    // Small-school rows 2..10 are made by the page script from the page's row template (mounted on a fake document).
    const made = madeRowBoxIds(page, COMBINER_SCHOOL_ROWS);
    expect(made).toEqual(MADE_ROW_BOXES);
    const boxes = COMBINER_STEPS.flatMap((s) => s.boxes).filter((id) => !made.includes(id));
    expect(boxes.length).toBeGreaterThan(0);
    for (const id of boxes) expect(page, id).toMatch(new RegExp(`\\sid="${id}"`));
    for (const id of made) expect(page, id).not.toMatch(new RegExp(`\\sid="${id}"`));
  });
});

describe('withoutHiddenBoxes (plan 2026-12-19-combiner-rate-today, P2)', () => {
  it('drops every slot and key that leads to a hidden box, and keeps the rest', () => {
    const hidden = new Set(['combiner-state-placed', 'combiner-poverty', 'combiner-el', 'combiner-enrollment']);
    const maps = withoutHiddenBoxes(MAPS, hidden);
    expect(Object.values(maps.boxForSlot).filter((box) => hidden.has(box))).toEqual([]);
    expect(Object.values(maps.boxForKey).filter((box) => hidden.has(box))).toEqual([]);
    expect(maps.boxForSlot['density']).toBe('combiner-density');
    expect(maps.boxForSlot['statewide_average']).toBe('combiner-avg');
    expect(maps.boxForKey['spend.factor']).toBe('combiner-factor');
    // Names, labels and the rest are the same maps.
    expect(maps.shortName).toBe(MAPS.shortName);
    expect(maps.nameOfKey).toBe(MAPS.nameOfKey);
    expect(withoutHiddenBoxes(MAPS, new Set())).toBe(MAPS);
  });

  it('a pooled count the members published is not "your number" while its box is hidden', () => {
    const r = runNamed('publishedWeights');
    const hidden = new Set(['combiner-state-placed', 'combiner-poverty', 'combiner-el']);
    const rows = stepRows(r.ctx, [r.result.pooled.membership.total], 'extra_weight', new Set(), COMBINER_STEP_SET, withoutHiddenBoxes(COMBINER_MAPS, hidden));
    const poverty = rows.find((row) => row.key === 'weights.poverty');
    const count = poverty?.terms.find((t) => t.kind === 'input');
    expect(count?.value).toBe(24);
    expect(count?.kind === 'input' && count.box).toBeNull();
    // With the box shown, the same count leads to it, as before.
    const shown = stepRows(r.ctx, [r.result.pooled.membership.total], 'extra_weight', new Set(), COMBINER_STEP_SET, COMBINER_MAPS);
    const before = shown.find((row) => row.key === 'weights.poverty')?.terms.find((t) => t.kind === 'input');
    expect(before?.kind === 'input' && before.box).toBe('combiner-poverty');
  });
});

describe('several small schools: the step map, the boxes and the labels', () => {
  /** Row n's three boxes, by the naming rule: row 1 bare, row n with `-n`. */
  const rowBoxes = (n: number): string[] =>
    n === 1
      ? ['combiner-school', 'combiner-enrollment', 'combiner-school-in']
      : [`combiner-school-${n}`, `combiner-enrollment-${n}`, `combiner-school-in-${n}`];
  const ROWS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  it('leads school n’s enrollment slot to row n’s enrollment box, and every other slot where it led before', () => {
    expect(COMBINER_MAPS.boxForSlot).toEqual({
      state_placed: 'combiner-state-placed',
      'poverty_185.later': 'combiner-poverty',
      'english_learners.later': 'combiner-el',
      density: 'combiner-density',
      small_school_enrollment: 'combiner-enrollment',
      small_school_enrollment_2: 'combiner-enrollment-2',
      small_school_enrollment_3: 'combiner-enrollment-3',
      small_school_enrollment_4: 'combiner-enrollment-4',
      small_school_enrollment_5: 'combiner-enrollment-5',
      small_school_enrollment_6: 'combiner-enrollment-6',
      small_school_enrollment_7: 'combiner-enrollment-7',
      small_school_enrollment_8: 'combiner-enrollment-8',
      small_school_enrollment_9: 'combiner-enrollment-9',
      small_school_enrollment_10: 'combiner-enrollment-10',
      statewide_average: 'combiner-avg',
      act84_decrease: 'combiner-act84',
    });
    expect(COMBINER_MAPS.boxForSlot).toEqual({
      ...{
        state_placed: 'combiner-state-placed',
        'poverty_185.later': 'combiner-poverty',
        'english_learners.later': 'combiner-el',
        density: 'combiner-density',
        statewide_average: 'combiner-avg',
        act84_decrease: 'combiner-act84',
      },
      ...slotBoxes('combiner-enrollment'),
    });
  });

  it('puts every row’s name, enrollment and district boxes on the sparse step, row by row, after the density', () => {
    const sparse = COMBINER_STEPS.find((s) => s.id === 'sparse_small');
    expect(sparse?.boxes).toEqual(['combiner-density', ...ROWS.flatMap(rowBoxes)]);
    expect(sparse?.boxes).toHaveLength(31);
    expect(sparse?.required).toEqual(['combiner-density']);
    expect(COMBINER_SCHOOL_ROW_BOXES).toEqual(ROWS.flatMap(rowBoxes));
    for (const box of ROWS.flatMap(rowBoxes)) expect(COMBINER_STEP_SET.stepOfBox.get(box), box).toBe('sparse_small');
  });

  it('labels each row’s boxes with its number, and keeps row 1’s labels', () => {
    expect(COMBINER_MAPS.boxLabel['combiner-school']).toBe('Small school name');
    expect(COMBINER_MAPS.boxLabel['combiner-enrollment']).toBe('Small school enrollment');
    expect(COMBINER_MAPS.boxLabel['combiner-school-in']).toBe('District the small school is in');
    for (const n of ROWS.slice(1)) {
      const [name, enrollment, schoolIn] = rowBoxes(n) as [string, string, string];
      expect(COMBINER_MAPS.boxLabel[name]).toBe(`Small school ${n} name`);
      expect(COMBINER_MAPS.boxLabel[enrollment]).toBe(`Small school ${n} enrollment`);
      expect(COMBINER_MAPS.boxLabel[schoolIn]).toBe(`District small school ${n} is in`);
    }
  });

  it('leads school 2’s math to row 2’s box, and names a blank school 3’s enrollment box as blank', () => {
    const onPage = (m: CombinerMember, schools: SmallSchool[]): CombinerMember => ({
      ...m,
      membership: { ...m.membership, persons_per_square_mile: null, small_schools: schools },
    });
    const result = runCombiner(
      PARAMETERS,
      [
        onPage(A(), [{ name: 'Oak School', average_two_year_enrollment: 30, row: 2 }]),
        onPage(B(), [
          { name: 'Hilltop School', average_two_year_enrollment: 80 },
          { name: 'Pine School', average_two_year_enrollment: null, row: 3 },
        ]),
      ],
      { ...OPTIONS, pooled_persons_per_square_mile: 40 },
    );
    const rows = stepRows(
      result.ctx,
      [result.pooled.membership.total],
      'sparse_small',
      new Set(['combiner-enrollment-3']),
      COMBINER_STEP_SET,
      COMBINER_MAPS,
    );
    const boxes = rows.flatMap((row) => row.terms.flatMap((t) => (t.kind === 'input' && t.box?.startsWith('combiner-enrollment') ? [t.box] : [])));
    expect(boxes).toEqual(['combiner-enrollment-2', 'combiner-enrollment']);
    expect(rows.flatMap((row) => row.blankBoxes)).toContain('combiner-enrollment-3');
  });

  it('leads no slot to a row’s box while the rows are hidden', () => {
    const maps = withoutHiddenBoxes(COMBINER_MAPS, new Set(ROWS.flatMap(rowBoxes)));
    expect(Object.values(maps.boxForSlot).filter((box) => box.startsWith('combiner-enrollment'))).toEqual([]);
    expect(maps.boxForSlot['density']).toBe('combiner-density');
  });
});
