/**
 * The combiner's formula strips, town tabs and town picker, without a DOM.
 *
 * Steps 3 to 5 and 7 are district-wide: one strip from the pooled membership totals and the first
 * town's rate tree. Steps 6 and 8 show one town at a time: the open tab's own tree. A plan that did
 * not run draws its own lines instead of rows.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  runCombiner,
  walk,
  type CalcNode,
  type CombinerMember,
  type CombinerOptions,
  type CombinerResult,
  type MembershipInput,
} from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import type { CombinerShareState } from './combiner-share.ts';
import { COMBINER_MAPS } from './combiner-steps.ts';
import {
  STRIP_STEPS,
  TAB_STEPS,
  carryTicks,
  noTownText,
  pickerMarkup,
  pickerTowns,
  planLines,
  stripFor,
  stripRoots,
  stripRowsFor,
  tabHolderMarkup,
  tabsMarkup,
  tabsView,
  type CombinerPickerTown,
  type StripStep,
  type TownWhy,
} from './combiner-strips.ts';
import { MIN_DISTRICTS_MESSAGE, planCombiner, type CombinerData, type CombinerPlan } from './combiner-view.ts';
import { loadLowerLimitFixture } from './fixtures/combiner-lower-limit-fixture.ts';
import type { FormulaRow } from './wizard/formula.ts';
import { mathNoteMarkup } from './wizard/math-view.ts';
import { initialTicks, setAll } from './wizard/town-picker.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
/** The FY2026 parameter file: it has the Act 84 transition, so the Act 84 box is in the tree. */
const PARAMETERS = loadParameterFile(join(HERE, '..', '..', '..', 'model', 'parameters', 'fy2026.yaml'));
const NOTHING_BLANK: ReadonlySet<string> = new Set();

// ---------------------------------------------------------------------------
// The scenarios of `model/src/combine.fixtures.ts`, written out (a site test cannot import the model's source: TS2878)
// ---------------------------------------------------------------------------

const DISTRICT: MembershipInput = {
  entity: 'ud/test-district',
  adm_years: [
    { fiscal_year: 2025, prekindergarten: 10, kindergarten_through_5: 100, grades_6_through_8: 60, grades_9_through_12: 40 },
    { fiscal_year: 2026, prekindergarten: 20, kindergarten_through_5: 200, grades_6_through_8: 100, grades_9_through_12: 80 },
  ],
  state_placed_fte: 5,
  poverty_185_fpl: 40,
  english_learners: 8,
  persons_per_square_mile: 120,
  small_schools: [],
  source: 'test fixture',
};

function k5Only(entity: string, pupils: number | null): MembershipInput {
  return {
    entity,
    adm_years: [{ fiscal_year: 2026, prekindergarten: 0, kindergarten_through_5: pupils, grades_6_through_8: 0, grades_9_through_12: 0 }],
    state_placed_fte: 0,
    poverty_185_fpl: 0,
    english_learners: 0,
    persons_per_square_mile: 120,
    small_schools: [],
    source: 'test fixture',
  };
}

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

const fullDistrict = (entity: string, scale: number): MembershipInput => ({
  ...DISTRICT,
  entity,
  adm_years: DISTRICT.adm_years.map((y) => ({
    fiscal_year: y.fiscal_year,
    prekindergarten: (y.prekindergarten ?? 0) * scale,
    kindergarten_through_5: (y.kindergarten_through_5 ?? 0) * scale,
    grades_6_through_8: (y.grades_6_through_8 ?? 0) * scale,
    grades_9_through_12: (y.grades_9_through_12 ?? 0) * scale,
  })),
});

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

interface Scenario {
  readonly members: readonly CombinerMember[];
  readonly opts: CombinerOptions;
}

/** town/shared served by a third district outside every scenario's pool, so it keeps no tree (Q30). */
const OUTSIDE_C = { 'town/shared': ['ud/a', 'ud/b', 'ud/c'] } as const;

const SCENARIOS: Record<string, Scenario> = {
  twoDistrictPool: { members: [A(), B()], opts: { ...OPTIONS, consolidation_factor: 0.95, pooled_inputs: POOLED_INPUTS } },
  nullGradeCount: {
    members: [
      A(),
      member('ud/b', { ...k5Only('ud/b', 200), adm_years: [{ ...k5Only('ud/b', 200).adm_years[0]!, kindergarten_through_5: null }] }, 2_400_000, [
        ['town/b', 1],
      ]),
    ],
    opts: OPTIONS,
  },
  sharedTown: {
    members: [
      member('ud/a', k5Only('ud/a', 100), 1_000_000, [['town/a', 1], ['town/shared', 0.9]]),
      member('ud/b', k5Only('ud/b', 200), 2_400_000, [['town/b', 1], ['town/shared', 0.9]]),
    ],
    opts: { ...OPTIONS, pooled_inputs: POOLED_INPUTS },
  },
  act84Decrease: {
    members: [
      member('ud/a', fullDistrict('ud/a', 1), 5_000_000, [['town/a', 0.8], ['town/a2', 1.05]], 0.03),
      member('ud/b', fullDistrict('ud/b', 2), 11_000_000, [['town/b', 1.1]], 0.05),
    ],
    opts: { ...OPTIONS, pooled_act84_decrease: 0.04, pooled_inputs: POOLED_INPUTS },
  },
  unpublishedCounts: {
    members: [
      member('ud/a', fullDistrict('ud/a', 1), 5_000_000, [['town/a', 0.8]], 0.03),
      member('ud/b', { ...fullDistrict('ud/b', 2), state_placed_fte: null, poverty_185_fpl: null, english_learners: null }, 11_000_000, [['town/b', 1.1]], 0.05),
    ],
    opts: { ...OPTIONS, pooled_act84_decrease: 0.04, pooled_inputs: POOLED_INPUTS },
  },
};

const run = (s: Scenario, opts: Partial<CombinerOptions> = {}): CombinerResult => runCombiner(PARAMETERS, s.members, { ...s.opts, ...opts });

function nodesUnder(roots: readonly CalcNode[]): Map<string, CalcNode> {
  const byId = new Map<string, CalcNode>();
  for (const root of roots) walk(root, (n) => void byId.set(n.id, n));
  return byId;
}

/** A row without the counter-made node ids, so rows from two trees can be compared. */
function shape(row: FormulaRow): unknown {
  const { nodeId: _row, ...rest } = row;
  return { ...rest, terms: row.terms.map(({ nodeId: _term, ...t }) => t) };
}

const rowNamed = (rows: readonly FormulaRow[], key: string): FormulaRow | undefined => rows.find((r) => r.key === key);

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

describe('stripRowsFor: district-wide steps', () => {
  it('students: the pooled long-term membership row, with the State-placed term tied to its box', () => {
    for (const name of ['twoDistrictPool', 'unpublishedCounts']) {
      const result = run(SCENARIOS[name]!);
      const rows = stripRowsFor(result, null, 'students', NOTHING_BLANK, COMBINER_MAPS);
      const row = rows.find((r) => r.nodeId === result.pooled.membership.longTermMembership.id);
      expect(row, name).toBeDefined();
      expect(row?.resultValue, name).toBe(result.pooled.membership.longTermMembership.value);
      const placed = row?.terms.filter((t) => t.kind === 'input' && t.box === 'combiner-state-placed') ?? [];
      expect(placed, name).toHaveLength(1);
    }
  });

  it('students: ignores the town (one strip for the whole group)', () => {
    const result = run(SCENARIOS.act84Decrease!);
    for (const step of ['students', 'extra_weight', 'sparse_small', 'state_figure'] as const) {
      expect(stripRowsFor(result, 'town/b', step, NOTHING_BLANK, COMBINER_MAPS), step).toEqual(
        stripRowsFor(result, null, step, NOTHING_BLANK, COMBINER_MAPS),
      );
    }
  });

  it('state_figure: the rows are the same, number for number, whichever town tree they are read from', () => {
    const result = run(SCENARIOS.act84Decrease!);
    expect(result.townTrees.length).toBeGreaterThanOrEqual(2);
    const first = stripRowsFor(result, null, 'state_figure', NOTHING_BLANK, COMBINER_MAPS);
    expect(first.length).toBeGreaterThan(5);
    expect(first.some((r) => r.key === 'state.equalized')).toBe(true);
    // The premise of drawing it from the first town: each town's own tree gives the same rows.
    for (const tree of result.townTrees) {
      const own = stripRowsFor({ ...result, townTrees: [tree] }, null, 'state_figure', NOTHING_BLANK, COMBINER_MAPS);
      expect(own.map(shape), tree.town).toEqual(first.map(shape));
    }
  });

  it('the district-wide roots are the pooled membership totals, the spending, and the first town tree', () => {
    const result = run(SCENARIOS.act84Decrease!);
    const m = result.pooled.membership;
    expect(stripRoots(result, 'town/b', 'students')).toEqual([
      m.total,
      m.enteredHeadcountBothYears,
      m.gradeWeightTotal,
      m.demographicWeightTotal,
      m.allWeightsTotal,
      m.beforeHoldHarmless,
      result.pooled.spending,
      result.pooled.perPupil,
      result.townTrees[0]!.pooled.billedRate,
    ]);
  });
});

describe('stripRowsFor: the town steps', () => {
  const result = run(SCENARIOS.act84Decrease!);

  it('spending_town: two towns differ only in the appraisal-ratio row, and each shows its own CLA', () => {
    const a = stripRowsFor(result, 'town/a', 'spending_town', NOTHING_BLANK, COMBINER_MAPS);
    const b = stripRowsFor(result, 'town/b', 'spending_town', NOTHING_BLANK, COMBINER_MAPS);
    expect(a.map((r) => r.key)).toEqual(b.map((r) => r.key));
    const differ = a.filter((r, i) => JSON.stringify(shape(r)) !== JSON.stringify(shape(b[i]!))).map((r) => r.key);
    expect(differ).toEqual(['spend.cla_ratio']);
    const claOf = (rows: FormulaRow[]) => rowNamed(rows, 'spend.cla_ratio')?.terms.find((t) => t.kind === 'input')?.value;
    expect(claOf(a)).toBe(0.8);
    expect(claOf(b)).toBe(1.1);
  });

  it('result: the open town’s billed rate, from its own tree', () => {
    for (const tree of result.townTrees) {
      const rows = stripRowsFor(result, tree.town, 'result', NOTHING_BLANK, COMBINER_MAPS);
      expect(rows.map((r) => r.key), tree.town).toEqual(['result.billed']);
      expect(rows[0]?.nodeId, tree.town).toBe(tree.pooled.billedRate.id);
    }
  });

  it('with no town (or one the engine has no tree for): spending rows without a town, and no result rows', () => {
    // Q30: with both its districts in the pool town/shared has a pooled tree, so a third district
    // outside the pool (ud/c) brings back the town with no tree that this test is about.
    const shared = run(SCENARIOS.sharedTown!, { town_districts: OUTSIDE_C });
    for (const town of [null, 'town/shared', 'town/ghost']) {
      const spending = stripRowsFor(shared, town, 'spending_town', NOTHING_BLANK, COMBINER_MAPS);
      expect(spending.map((r) => r.key), String(town)).toEqual(['spend.pooled_base', 'spend.pooled', 'spend.per_pupil']);
      expect(stripRowsFor(shared, town, 'result', NOTHING_BLANK, COMBINER_MAPS), String(town)).toEqual([]);
    }
  });

  it('rows come from the result given, not an earlier one', () => {
    const before = run(SCENARIOS.twoDistrictPool!);
    const after = run(SCENARIOS.twoDistrictPool!, { consolidation_factor: 0.8 });
    const pooled = (r: CombinerResult) => rowNamed(stripRowsFor(r, 'town/a', 'spending_town', NOTHING_BLANK, COMBINER_MAPS), 'spend.pooled');
    expect(pooled(before)?.resultValue).toBe(3_230_000);
    expect(pooled(after)?.resultValue).toBe(2_720_000);
    expect(rowNamed(stripRowsFor(after, 'town/a', 'result', NOTHING_BLANK, COMBINER_MAPS), 'result.billed')?.resultValue).toBe(
      after.townTrees[0]!.pooled.billedRate.value,
    );
  });
});

describe('stripRowsFor: every row is its node', () => {
  it("each row's value is the value of the node it names, under that step's roots, in every scenario, step and town", () => {
    let checked = 0;
    for (const [name, scenario] of Object.entries(SCENARIOS)) {
      const result = run(scenario);
      for (const town of [null, ...result.towns.map((t) => t.town)]) {
        for (const step of STRIP_STEPS) {
          const nodes = nodesUnder(stripRoots(result, town, step));
          for (const row of stripRowsFor(result, town, step, NOTHING_BLANK, COMBINER_MAPS)) {
            const node = nodes.get(row.nodeId);
            expect(node, `${name} ${town} ${step} ${row.key}`).toBeDefined();
            expect(row.resultValue, `${name} ${town} ${step} ${row.key}`).toBe(node?.value);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('a count the State left null gives rows with a Needs line, not an exception', () => {
    const result = run(SCENARIOS.nullGradeCount!);
    const rows = stripRowsFor(result, null, 'students', NOTHING_BLANK, COMBINER_MAPS);
    const blank = rows.filter((r) => r.resultValue === null);
    expect(blank.length).toBeGreaterThan(0);
    for (const r of blank) expect(r.needs, r.key).toMatch(/\S/);
  });

  it('a blank State-placed box: the students row says that box is blank', () => {
    const result = run(SCENARIOS.unpublishedCounts!, { pooled_inputs: { ...POOLED_INPUTS, state_placed_fte: null } });
    const rows = stripRowsFor(result, null, 'students', new Set(['combiner-state-placed']), COMBINER_MAPS);
    const row = rows.find((r) => r.nodeId === result.pooled.membership.longTermMembership.id);
    expect(row?.resultValue).toBeNull();
    expect(row?.needs).toBe('State-placed students is blank');
    expect(row?.blankBoxes).toEqual(['combiner-state-placed']);
  });
});

// ---------------------------------------------------------------------------
// What a strip draws
// ---------------------------------------------------------------------------

describe('stripFor', () => {
  const result = run(SCENARIOS.act84Decrease!);

  it('a plan that ran: the rows, for the open town', () => {
    for (const step of STRIP_STEPS) {
      expect(stripFor({ kind: 'ran', result, noTown: '' }, 'town/b', step, NOTHING_BLANK, COMBINER_MAPS), step).toEqual({
        kind: 'rows',
        rows: stripRowsFor(result, 'town/b', step, NOTHING_BLANK, COMBINER_MAPS),
      });
    }
  });

  it('no town open: the result strip draws nothing (its tab holder says why), the spending strip keeps its town-free rows', () => {
    const noTown = 'One town is <taxed>.';
    expect(stripFor({ kind: 'ran', result, noTown }, null, 'result', NOTHING_BLANK, COMBINER_MAPS)).toEqual({ kind: 'none' });
    const spending = stripFor({ kind: 'ran', result, noTown }, null, 'spending_town', NOTHING_BLANK, COMBINER_MAPS);
    expect(spending.kind).toBe('rows');
    // Town trees exist, so the district-wide strips still have their rows.
    expect(stripFor({ kind: 'ran', result, noTown }, null, 'state_figure', NOTHING_BLANK, COMBINER_MAPS).kind).toBe('rows');
  });

  it('no town tree at all: a strip with no rows says why instead of “Nothing to work out”', () => {
    const allShared = run(SCENARIOS.twoDistrictPool!, { town_districts: { 'town/a': ['ud/a', 'ud/x'], 'town/b': ['ud/b', 'ud/x'] } });
    expect(allShared.townTrees).toEqual([]);
    const noTown = 'Two towns are each <taxed>.';
    const source = { kind: 'ran', result: allShared, noTown } as const;
    expect(stripFor(source, null, 'state_figure', NOTHING_BLANK, COMBINER_MAPS)).toEqual({ kind: 'lines', lines: ['Two towns are each &lt;taxed&gt;.'] });
    expect(stripFor(source, null, 'result', NOTHING_BLANK, COMBINER_MAPS)).toEqual({ kind: 'none' });
    for (const step of ['students', 'extra_weight', 'sparse_small', 'spending_town'] as const) {
      expect(stripFor(source, null, step, NOTHING_BLANK, COMBINER_MAPS).kind, step).toBe('rows');
    }
  });

  it('a plan that did not run: the plan’s own lines on every strip, never rows', () => {
    const tooFew: CombinerPlan = { kind: 'too_few', message: MIN_DISTRICTS_MESSAGE, leftOut: [] };
    for (const step of STRIP_STEPS) {
      expect(stripFor({ kind: 'plan', plan: tooFew }, 'town/a', step, NOTHING_BLANK, COMBINER_MAPS), step).toEqual({
        kind: 'lines',
        lines: [MIN_DISTRICTS_MESSAGE],
      });
      const missing = stripFor({ kind: 'missing', message: 'No numbers for FY2099 <here>.' }, null, step, NOTHING_BLANK, COMBINER_MAPS);
      expect(missing, step).toEqual({ kind: 'lines', lines: ['No numbers for FY2099 &lt;here&gt;.'] });
    }
  });
});

describe('planLines', () => {
  const plan: CombinerPlan = {
    kind: 'input',
    message: 'Fix these boxes first:',
    items: [
      { box: 'combiner-factor', text: 'The spending factor is blank. Put 1 in it to keep spending the same.' },
      { box: 'combiner-avg', text: 'The statewide average must be a dollar amount above 0.' },
      { box: null, text: 'A line with no box & no link.' },
    ],
  };

  it('a box on another step gets a “Go to step N” button; a box on this step, or no box, gets none', () => {
    const lines = planLines(plan, 'spending_town', COMBINER_MAPS);
    expect(lines[0]).toBe('Fix these boxes first:');
    expect(lines[1]).toBe('The spending factor is blank. Put 1 in it to keep spending the same.');
    expect(lines[2]).toBe(
      'The statewide average must be a dollar amount above 0. <button type="button" class="wizard-goto" data-goto-box="combiner-avg" ' +
        'aria-label="Go to step 7, the box “Statewide average spending per weighted student”">Go to step 7</button>',
    );
    expect(lines[3]).toBe('A line with no box &amp; no link.');
    expect(planLines(plan, 'students', COMBINER_MAPS)[1]).toContain('data-goto-box="combiner-factor"');
  });

  it('too few districts: the plan’s message', () => {
    expect(planLines({ kind: 'too_few', message: MIN_DISTRICTS_MESSAGE, leftOut: [] }, 'students', COMBINER_MAPS)).toEqual([MIN_DISTRICTS_MESSAGE]);
  });

  it('draws as the math box’s title and one Needs line each (mathNoteMarkup)', () => {
    expect(mathNoteMarkup(['One.', 'Two &amp; <button>x</button>'])).toBe(
      '<h3 class="wizard-math-title">The math, with your numbers plugged in</h3>' +
        '<p class="wizard-need">One.</p><p class="wizard-need">Two &amp; <button>x</button></p>',
    );
  });
});

// ---------------------------------------------------------------------------
// The town picker and the tabs
// ---------------------------------------------------------------------------

const DATA: CombinerData = {
  fiscal_year: 2026,
  districts: {
    'ud/a': { entity: 'ud/a', label: 'ALPHA', su: null, towns: [], adm_years: null, spending: null, state_placed_fte: null, poverty_185_fpl: null, english_learners: null, act84_decrease: null, blockers: [] },
    'ud/b': { entity: 'ud/b', label: 'Beta', su: null, towns: [], adm_years: null, spending: null, state_placed_fte: null, poverty_185_fpl: null, english_learners: null, act84_decrease: null, blockers: [] },
    'ud/c': { entity: 'ud/c', label: 'Gamma', su: null, towns: [], adm_years: null, spending: null, state_placed_fte: null, poverty_185_fpl: null, english_learners: null, act84_decrease: null, blockers: [] },
  },
  towns: Object.fromEntries(
    ['a', 'a2', 'b', 'shared', 'nocla'].map((t) => [`town/${t}`, { label: `Town ${t.toUpperCase()}`, cla: 1, cla_source: null, published_homestead_rate: null, districts: [] }]),
  ),
  sus: {},
  groupings: [],
};

describe('pickerTowns', () => {
  it('lists every town in the result’s order; a town taxed by two districts has the engine’s reason, in names', () => {
    // Q30: a third district outside the pool (Gamma) keeps town/shared refused; it used to be refused
    // with only Alpha and Beta, both in the pool, and named "(Alpha, Beta)".
    const towns = pickerTowns(run(SCENARIOS.sharedTown!, { town_districts: OUTSIDE_C }), DATA);
    expect(towns.map((t) => t.slug)).toEqual(['town/a', 'town/shared', 'town/b']);
    expect(towns.map((t) => t.label)).toEqual(['Town A', 'Town SHARED', 'Town B']);
    expect(towns.map((t) => t.cla)).toEqual([1, 0.9, 1]);
    expect(towns[0]?.reason).toBeNull();
    expect(towns[1]?.reason).toBe('rate blends more than one district (Alpha, Beta, Gamma)');
    expect(towns[2]?.reason).toBeNull();
    expect(towns.map((t) => t.why)).toEqual([null, 'blend', null]);
  });

  it('a town every serving district joins can be ticked and shown, like any town (Q30)', () => {
    const result = run(SCENARIOS.sharedTown!);
    const towns = pickerTowns(result, DATA);
    expect(towns.map((t) => [t.slug, t.reason, t.why, t.cla])).toEqual([
      ['town/a', null, null, 1],
      ['town/shared', null, null, 0.9],
      ['town/b', null, null, 1],
    ]);
    expect([...initialTicks(towns)]).toEqual(['town/a', 'town/shared', 'town/b']);
    const rows = stripRowsFor(result, 'town/shared', 'result', NOTHING_BLANK, COMBINER_MAPS);
    expect(rowNamed(rows, 'result.billed')?.resultValue).toBe(result.towns[1]?.pooled?.billedRate.value);
  });

  it('a town with no common level of appraisal is listed with that reason and cannot be ticked', () => {
    const scenario: Scenario = { members: [A(), member('ud/b', k5Only('ud/b', 200), 2_400_000, [['town/nocla', null]])], opts: OPTIONS };
    const towns = pickerTowns(run(scenario), DATA);
    expect(towns.map((t) => [t.slug, t.reason, t.why])).toEqual([
      ['town/a', null, null],
      ['town/nocla', 'the common level of appraisal is not on file', 'no_cla'],
    ]);
    expect([...initialTicks(towns)]).toEqual(['town/a']);
  });
});

/** A picker town; a town with a reason is a multi-district town unless `why` says otherwise. */
const town = (slug: string, reason: string | null = null, why: TownWhy = reason === null ? null : 'blend'): CombinerPickerTown => ({
  slug,
  label: slug.replace('town/', 'T-'),
  cla: reason === null ? 1 : null,
  reason,
  why,
});
const NO_CLA_REASON = 'the common level of appraisal is not on file';
const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

describe('carryTicks', () => {
  const towns = [town('town/a'), town('town/b'), town('town/two', 'two districts'), town('town/c')];

  it('keeps the visitor’s ticks for towns still listed, and ticks towns new to the list', () => {
    const next = carryTicks(new Set(['town/a']), new Set(['town/a', 'town/b']), towns);
    expect([...next]).toEqual(['town/a', 'town/c']);
  });

  it('drops towns no longer listed, and never ticks a town with a reason', () => {
    const next = carryTicks(new Set(['town/gone', 'town/b', 'town/two']), new Set(['town/gone', 'town/a', 'town/b', 'town/c']), towns);
    expect([...next]).toEqual(['town/b']);
  });

  it('never leaves nothing ticked while a town can be', () => {
    expect([...carryTicks(new Set(['town/gone']), new Set(['town/gone', 'town/a', 'town/b', 'town/c']), towns)]).toEqual(['town/a']);
    expect(carryTicks(new Set(), new Set(), [town('town/two', 'two districts')]).size).toBe(0);
  });
});

describe('tabsView and tabsMarkup', () => {
  const towns = [town('town/a'), town('town/two', 'two districts'), town('town/b'), town('town/c')];

  it('one tab per ticked town that can be shown, never one for a town with a reason', () => {
    const view = tabsView(towns, new Set(['town/a', 'town/two', 'town/c']), null);
    expect(view).toEqual({
      style: 'tabs',
      active: 'town/a',
      towns: [
        { slug: 'town/a', label: 'T-a' },
        { slug: 'town/c', label: 'T-c' },
      ],
    });
    expect(tabsView(towns, new Set(['town/a', 'town/c']), 'town/c')?.active).toBe('town/c');
  });

  it('no tab strip when no town can be shown', () => {
    expect(tabsView([town('town/two', 'two districts')], new Set(), null)).toBeNull();
  });

  it('a select above five ticked towns', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((t) => town(`town/${t}`));
    expect(tabsView(many, initialTicks(many), null)?.style).toBe('select');
    expect(tabsView(many.slice(0, 5), initialTicks(many), null)?.style).toBe('tabs');
  });

  it('tabs: role="tab", one selected and in the tab order, each tied to the strip it shows', () => {
    const view = tabsView(towns, new Set(['town/a', 'town/b']), 'town/b');
    expect(view).not.toBeNull();
    expect(tabsMarkup('result', view!, 'combiner-math-result')).toBe(
      '<button type="button" role="tab" class="wizard-tab" id="combiner-tab-result-0" data-town="town/a" aria-selected="false" tabindex="-1" aria-controls="combiner-math-result">T-a</button>' +
        '<button type="button" role="tab" class="wizard-tab" id="combiner-tab-result-1" data-town="town/b" aria-selected="true" tabindex="0" aria-controls="combiner-math-result">T-b</button>',
    );
  });

  it('a select: a labelled select with the open town selected', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((t) => town(`town/${t}`));
    const html = tabsMarkup('spending_town', tabsView(many, initialTicks(many), 'town/c')!, 'combiner-math-spending_town');
    expect(html).toContain('<label for="combiner-town-spending_town">Town to show</label>');
    expect(html).toContain('<select id="combiner-town-spending_town" data-town-select aria-controls="combiner-math-spending_town">');
    expect(html.match(/<option /g)).toHaveLength(6);
    expect(html).toContain('<option value="town/c" selected>T-c</option>');
    expect(html.match(/ selected/g)).toHaveLength(1);
  });

  it('tabs are on the spending, result and new formula steps', () => {
    expect(TAB_STEPS).toEqual(['spending_town', 'result', 'compare']);
    const strips: readonly StripStep[] = STRIP_STEPS;
    expect(strips).toEqual(['students', 'extra_weight', 'sparse_small', 'spending_town', 'state_figure', 'result']);
  });

  it('tabHolderMarkup: the tabs; else the no-town reason once, escaped; else nothing', () => {
    const view = tabsView(towns, new Set(['town/a', 'town/b']), 'town/b')!;
    expect(tabHolderMarkup('result', view, null, 'combiner-math-result')).toBe(tabsMarkup('result', view, 'combiner-math-result'));
    expect(tabHolderMarkup('result', null, 'One town is <taxed>.', 'combiner-math-result')).toBe('<p class="field-help">One town is &lt;taxed&gt;.</p>');
    expect(tabHolderMarkup('result', null, null, 'combiner-math-result')).toBe('');
  });
});

describe('pickerMarkup and noTownText', () => {
  const towns = [town('town/a'), town('town/two', 'rate blends more than one district (X, Y)'), town('town/b')];

  it('one checkbox per town: ticked as the ticks say; a town with a reason is off, with its reason', () => {
    const html = pickerMarkup(towns, new Set(['town/b']));
    expect(html).toContain('<button type="button" data-towns-all="on">Select all</button>');
    expect(html).toContain('<button type="button" data-towns-all="off">Select none</button>');
    expect(html).toContain('<input type="checkbox" data-town="town/a">');
    expect(html).toContain('<input type="checkbox" data-town="town/b" checked>');
    expect(html).toContain('<input type="checkbox" data-town="town/two" disabled aria-describedby="combiner-town-why-1">');
    expect(html).toContain('<small id="combiner-town-why-1">Can’t be shown: rate blends more than one district (X, Y).</small>');
    expect(html).toContain('At least one town stays ticked.');
    expect(html.match(/type="checkbox"/g)).toHaveLength(3);
  });

  it('“Select none” keeps the first town that can be shown (setAll)', () => {
    expect([...setAll(towns, false)]).toEqual(['town/a']);
  });

  it('no town can be shown: one short sentence per kind of reason, with a count and no names; null while one can', () => {
    const mix = [
      town('town/b1', 'rate blends more than one district (X, Y)'),
      town('town/n1', NO_CLA_REASON, 'no_cla'),
      town('town/b2', 'rate blends more than one district (X, Z)'),
      town('town/b3', 'rate blends more than one district (Y, Z, W)'),
    ];
    expect(noTownText(mix)).toBe(
      'Three towns are each taxed by more than one district, so their rates cannot be shown as one number. ' +
        'One town has no common level of appraisal (how its listed values compare to sale prices), so its rate cannot be worked out.',
    );
    expect(noTownText([town('town/b1', 'rate blends more than one district (X, Y)')])).toBe(
      'One town is taxed by more than one district, so its rate cannot be shown as one number.',
    );
    const noCla = ['a', 'b'].map((t) => town(`town/${t}`, NO_CLA_REASON, 'no_cla'));
    expect(noTownText(noCla)).toBe(
      'Two towns have no common level of appraisal (how their listed values compare to sale prices), so their rates cannot be worked out.',
    );
    const many = Array.from({ length: 13 }, (_, i) => town(`town/m${i}`, 'rate blends more than one district (X, Y)'));
    expect(noTownText(many)).toMatch(/^13 towns are each taxed/);
    expect(noTownText(towns)).toBeNull();
    expect(noTownText([])).toBe('The districts you picked list no towns.');
    for (const text of [noTownText(mix), noTownText(noCla)]) {
      for (const sentence of (text ?? '').split(/(?<=\.) /)) expect(words(sentence), sentence).toBeLessThanOrEqual(25);
      expect(text).not.toMatch(/X|Y|Z|T-/);
    }
  });
});

// ---------------------------------------------------------------------------
// Real data: group 17
// ---------------------------------------------------------------------------

const COMBINER_JSON = join(HERE, '..', 'generated', 'combiner.json');

describe.skipIf(!existsSync(COMBINER_JSON))('group 17 and Windham Northeast on the real files', () => {
  const REAL = JSON.parse(readFileSync(COMBINER_JSON, 'utf8')) as CombinerData;
  const group = REAL.groupings.find((g) => g.number === 17)!;
  const avg = PARAMETERS.inputs.get('statewide_average_per_pupil')?.value ?? null;

  function result17(statePlaced: string, districts: readonly string[] = group.members, data: CombinerData = REAL): CombinerResult {
    const state: CombinerShareState = {
      year: 2026,
      districts: [...districts],
      factor: '1',
      act84: '0',
      density: '80',
      statePlaced,
      poverty: '2000',
      el: '150',
      school: '',
      enrollment: '',
      schoolIn: '',
      avg: avg === null ? '' : String(avg),
      povertyEstimate: false,
      elEstimate: false,
    };
    const plan = planCombiner(state, data);
    if (plan.kind !== 'ready') throw new Error(`group 17 is not ready: ${plan.kind}`);
    return runCombiner(PARAMETERS, plan.members, plan.options);
  }

  it('draws rows on every strip; the pooled spending is the members’ published spending added up', () => {
    const result = result17('10');
    const towns = pickerTowns(result, REAL);
    const open = towns.find((t) => t.reason === null)?.slug ?? null;
    expect(open).not.toBeNull();
    const counts = Object.fromEntries(STRIP_STEPS.map((s) => [s, stripRowsFor(result, open, s, NOTHING_BLANK, COMBINER_MAPS).length]));
    expect(counts).toEqual(REAL_ROW_COUNTS);
    const base = rowNamed(stripRowsFor(result, open, 'spending_town', NOTHING_BLANK, COMBINER_MAPS), 'spend.pooled_base');
    const sum = group.members.reduce((total, slug) => total + (REAL.districts[slug]?.spending ?? Number.NaN), 0);
    expect(base?.resultValue).toBeCloseTo(sum, 6);
    expect(base?.terms).toHaveLength(group.members.length);
  });

  it('with the State-placed box blank (no member publishes it): the students row names that box', () => {
    // AOE's long-term counts already hold State-placed students, so on the real data the box is not
    // needed (Q39). The yearly-count path, which a year without AOE counts falls back to, runs on the
    // frozen FY2026 inputs (fixtures/combiner-lower-limit-fixture.ts), where group 17 has no AOE counts.
    const FROZEN = loadLowerLimitFixture();
    const result = result17('', group.members, FROZEN);
    const rows = stripRowsFor(result, null, 'students', new Set(['combiner-state-placed']), COMBINER_MAPS);
    const row = rows.find((r) => r.nodeId === result.pooled.membership.longTermMembership.id);
    expect(row?.needs).toBe('State-placed students is blank');
    // Every strip still draws (no exception), and the rate rows say what they need.
    const open = pickerTowns(result, FROZEN).find((t) => t.reason === null)?.slug ?? null;
    const billed = stripRowsFor(result, open, 'result', new Set(['combiner-state-placed']), COMBINER_MAPS)[0];
    expect(billed?.resultValue).toBeNull();
    expect(billed?.needs).toBe('State-placed students is blank');
  });

  describe('Windham Northeast without Bellows Falls Union High: no town can be shown', () => {
    // Q30: each Windham Northeast town is served by its own district and Bellows Falls Union High,
    // all in the union, so the whole union now gives every town a pooled rate (next test). Without
    // Bellows Falls every town is still served by a district outside the pool: no town can be shown.
    const result = result17('5', REAL.sus['su/windham-northeast']!.districts.filter((s) => s !== 'ud/bellows-falls-union-high-27'));
    const towns = pickerTowns(result, REAL);
    const noTown = noTownText(towns);
    const source = { kind: 'ran', result, noTown: noTown ?? '' } as const;

    it('every town is taxed by more than one district, so there is no town tree', () => {
      // All four districts run on AOE's long-term counts now (P1), so Rockingham comes first.
      expect(towns.map((t) => [t.label, t.why])).toEqual([
        ['Rockingham', 'blend'],
        ['Westminster', 'blend'],
        ['Athens', 'blend'],
        ['Grafton', 'blend'],
      ]);
      expect(result.townTrees).toEqual([]);
    });

    it('says why in one short sentence: a count, the reason once, no district names', () => {
      expect(noTown).toBe('Four towns are each taxed by more than one district, so their rates cannot be shown as one number.');
      expect(words(noTown!)).toBeLessThanOrEqual(40);
      expect(noTown).not.toMatch(/Bellows|Westminster|Athens|Grafton|Rockingham/);
      expect(noTown!.match(/more than one district/g)).toHaveLength(1);
    });

    it('each step says it once (tab holder or strip), and no strip says “Nothing to work out”', () => {
      const view = tabsView(towns, carryTicks(new Set(), new Set(), towns), null);
      expect(view).toBeNull();
      const escaped = noTown!; // plain text: nothing to escape
      for (const step of STRIP_STEPS) {
        const strip = stripFor(source, null, step, NOTHING_BLANK, COMBINER_MAPS);
        expect(strip.kind === 'rows' && strip.rows.length === 0, `${step} would say "Nothing to work out"`).toBe(false);
        const holder = (TAB_STEPS as readonly string[]).includes(step) ? tabHolderMarkup(step as 'spending_town' | 'result', view, noTown, 'x') : '';
        const said = (strip.kind === 'lines' ? strip.lines.join(' ') : '') + holder;
        const times = said.split(escaped).length - 1;
        // The membership and spending strips keep their rows; the rest say why exactly once.
        expect(times, step).toBe(['students', 'extra_weight', 'sparse_small'].includes(step) ? 0 : 1);
      }
      expect(stripFor(source, null, 'state_figure', NOTHING_BLANK, COMBINER_MAPS)).toEqual({ kind: 'lines', lines: [noTown] });
    });
  });

  it('Windham Northeast whole: every town has a pooled tree and a tab (Q30)', () => {
    const result = result17('5', REAL.sus['su/windham-northeast']!.districts);
    const towns = pickerTowns(result, REAL);
    expect(towns.map((t) => [t.label, t.why])).toEqual([
      ['Rockingham', null],
      ['Westminster', null],
      ['Athens', null],
      ['Grafton', null],
    ]);
    expect(result.townTrees.map((t) => [t.town, t.today])).toEqual(towns.map((t) => [t.slug, null]));
    expect(noTownText(towns)).toBeNull();
    expect(tabsView(towns, carryTicks(new Set(), new Set(), towns), null)?.towns).toHaveLength(4);
  });
});

/** Rows per strip for group 17 with every box filled (pinned from the real build; see task-14a-report.md). */
const REAL_ROW_COUNTS: Record<StripStep, number> = {
  // 4 band averages and the students counted. AOE's long-term counts have no count per year, so
  // there is no "students entered" row (P1, Q33; it was 6 on the town sums).
  students: 5,
  // 4 grade weights, poverty, English learners, the grade total.
  extra_weight: 7,
  sparse_small: 4,
  // added up, times the factor, per weighted student, the town's appraisal ratio.
  spending_town: 4,
  state_figure: 10,
  result: 1,
};
