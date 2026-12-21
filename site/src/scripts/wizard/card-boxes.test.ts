/**
 * Which form boxes does the foundation card read?
 *
 * The Foundation Formula Best Guess page keeps every box of every step it shows, and this test is the reason: from a
 * filled start it changes one box at a time and compares what the card shows, over the example
 * set and the real FY2026 and FY2027 files, in a few starts (a named small
 * school, spending over the threshold, bonds). The card reads every box except
 * `prior-year-membership`; the two small-school boxes count only above the threshold, so a
 * start at ordinary spending would miss them.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { exampleFoundationParameters, FOUNDATION_YEARS, mergeParameterSets, type ParameterSet } from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import { cardModel } from '../foundation-card.ts';
import { buildScenario, treeMatrix, type Boxes, type FoundationSetup, type MatrixScenario } from './tree-matrix.ts';

const PARAMETERS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'model', 'parameters');

/** The small school's two boxes: they weigh in only above the excess-spending threshold, through today's rate. */
const SMALL_SCHOOL_BOXES = ['small-school-name', 'small-school-enrollment'] as const;

/**
 * The ids the card reads (the pinned union). `density-blank` is reported as `density`.
 * `prior-year-membership` is not here: the card does not read it. The Foundation Formula Best Guess page shows it
 * only when a small school is named, as `/model/` does.
 */
const READ_BOXES = [
  'prek-1',
  'k5-1',
  'g68-1',
  'g912-1',
  'prek-2',
  'k5-2',
  'g68-2',
  'g912-2',
  'state-placed',
  'econ',
  'el',
  'econ-prior',
  'el-prior',
  'density',
  'small-school-name',
  'small-school-enrollment',
  'spending',
  'cla',
  'statewide-avg',
  'capital-reserve',
  'bond-exclusion',
  'act84-decrease',
];

type Change = (boxes: Boxes) => Boxes;

const more = (v: number | null): number => (v ?? 0) * 2 + 3;

function gradeBox(slot: 'earlier' | 'later', key: 'prek' | 'k5' | 'g68' | 'g912'): Change {
  return (b) => ({ ...b, [slot]: { ...b[slot], [key]: more(b[slot][key]) } });
}

/** One entry per box id: how a reader typing in that box would change the figure. */
const PERTURBATIONS: ReadonlyArray<{ readonly id: string; readonly reported: string; readonly change: Change }> = [
  { id: 'prek-1', reported: 'prek-1', change: gradeBox('earlier', 'prek') },
  { id: 'k5-1', reported: 'k5-1', change: gradeBox('earlier', 'k5') },
  { id: 'g68-1', reported: 'g68-1', change: gradeBox('earlier', 'g68') },
  { id: 'g912-1', reported: 'g912-1', change: gradeBox('earlier', 'g912') },
  { id: 'prek-2', reported: 'prek-2', change: gradeBox('later', 'prek') },
  { id: 'k5-2', reported: 'k5-2', change: gradeBox('later', 'k5') },
  { id: 'g68-2', reported: 'g68-2', change: gradeBox('later', 'g68') },
  { id: 'g912-2', reported: 'g912-2', change: gradeBox('later', 'g912') },
  { id: 'state-placed', reported: 'state-placed', change: (b) => ({ ...b, statePlaced: (b.statePlaced ?? 0) + 7 }) },
  { id: 'econ', reported: 'econ', change: (b) => ({ ...b, poverty: more(b.poverty) }) },
  { id: 'el', reported: 'el', change: (b) => ({ ...b, english: more(b.english) }) },
  // Only where the start defines the older-year counts (FY2026): elsewhere, setting them switches the scenario
  // into adjusted mode, which is a change of mode and not of one box.
  { id: 'econ-prior', reported: 'econ-prior', change: (b) => ({ ...b, povertyEarlier: more(b.povertyEarlier ?? null) }) },
  { id: 'el-prior', reported: 'el-prior', change: (b) => ({ ...b, englishEarlier: more(b.englishEarlier ?? null) }) },
  { id: 'density', reported: 'density', change: (b) => ({ ...b, density: 150 }) },
  { id: 'density-blank', reported: 'density', change: (b) => ({ ...b, density: null }) },
  {
    id: 'small-school-name',
    reported: 'small-school-name',
    change: (b) => ({
      ...b,
      smallSchoolName: b.smallSchoolName === '' ? 'Hill School' : 'Other School',
      smallSchoolEnrollment: b.smallSchoolEnrollment ?? 80,
    }),
  },
  {
    id: 'small-school-enrollment',
    reported: 'small-school-enrollment',
    change: (b) => ({ ...b, smallSchoolName: 'Hill School', smallSchoolEnrollment: 150 }),
  },
  { id: 'prior-year-membership', reported: 'prior-year-membership', change: (b) => ({ ...b, priorYear: more(b.priorYear) }) },
  { id: 'spending', reported: 'spending', change: (b) => ({ ...b, spending: (b.spending ?? 0) * 1.1 + 1000 }) },
  { id: 'cla', reported: 'cla', change: (b) => ({ ...b, cla: 0.95 }) },
  { id: 'statewide-avg', reported: 'statewide-avg', change: (b) => ({ ...b, statewideAverage: (b.statewideAverage ?? 0) * 1.1 }) },
  { id: 'capital-reserve', reported: 'capital-reserve', change: (b) => ({ ...b, capitalReserve: 100_000 }) },
  { id: 'bond-exclusion', reported: 'bond-exclusion', change: (b) => ({ ...b, bondExclusion: 50_000 }) },
  { id: 'act84-decrease', reported: 'act84-decrease', change: (b) => ({ ...b, act84Decrease: 0.02 }) },
];

const NEEDS_OLDER_YEAR_COUNTS = new Set(['econ-prior', 'el-prior']);

interface Start {
  readonly name: string;
  readonly change: Change;
}

const STARTS: readonly Start[] = [
  { name: 'filled', change: (b) => b },
  { name: 'small school named', change: (b) => ({ ...b, smallSchoolName: 'Hill School', smallSchoolEnrollment: 60 }) },
  { name: 'over threshold', change: (b) => ({ ...b, spending: 20_000_000 }) },
  {
    name: 'over threshold with bonds',
    change: (b) => ({ ...b, spending: 20_000_000, capitalReserve: 100_000, bondExclusion: 50_000 }),
  },
];

interface ParameterChoice {
  readonly name: string;
  readonly parameters: ParameterSet;
  /** The older-year counts this set starts with; `undefined` leaves the adjusted boxes out. */
  readonly earlier: { readonly povertyEarlier?: number; readonly englishEarlier?: number };
}

const filled: MatrixScenario = treeMatrix().find((s) => s.name === 'foundation card, filled') as MatrixScenario;
const foundation = filled.foundation as FoundationSetup;

function realFile(year: number): ParameterSet {
  return mergeParameterSets(loadParameterFile(join(PARAMETERS_DIR, `fy${year}.yaml`)), exampleFoundationParameters());
}

const SETS: readonly ParameterChoice[] = [
  { name: 'example', parameters: filled.parameters, earlier: {} },
  { name: 'fy2026', parameters: realFile(2026), earlier: { povertyEarlier: 25, englishEarlier: 4 } },
  { name: 'fy2027', parameters: realFile(2027), earlier: {} },
];

/** What a reader sees on the card, for every year, as one string. */
function signature(parameters: ParameterSet, boxes: Boxes): string {
  const scenario = buildScenario('card boxes', parameters, boxes, foundation);
  const compare = scenario.compare;
  if (compare === null) throw new Error('the scenario built no foundation card');
  return JSON.stringify(
    FOUNDATION_YEARS.map((year) => {
      const model = cardModel(compare, year, new Set(), { example: true });
      return [model.lines.map((l) => l.text), model.todayText, model.foundationText];
    }),
  );
}

function startBoxes(set: ParameterChoice, start: Start): Boxes {
  return start.change({ ...filled.boxes, ...set.earlier });
}

interface Cell {
  readonly set: string;
  readonly start: string;
  readonly changed: ReadonlySet<string>;
}

/** For each (set, start), the reported ids whose perturbation changes the card. */
const CELLS: readonly Cell[] = SETS.flatMap((set) =>
  STARTS.map((start): Cell => {
    const from = startBoxes(set, start);
    const base = signature(set.parameters, from);
    const changed = new Set<string>();
    for (const p of PERTURBATIONS) {
      if (NEEDS_OLDER_YEAR_COUNTS.has(p.id) && set.earlier.povertyEarlier === undefined) continue;
      if (signature(set.parameters, p.change(from)) !== base) changed.add(p.reported);
    }
    return { set: set.name, start: start.name, changed };
  }),
);

const changedIn = (cell: Cell, id: string): boolean => cell.changed.has(id);

describe('the boxes the foundation card reads', () => {
  it('builds twelve cells, each with a card that is not blocked', () => {
    expect(CELLS).toHaveLength(SETS.length * STARTS.length);
    for (const set of SETS) {
      for (const start of STARTS) {
        const scenario = buildScenario('card boxes', set.parameters, startBoxes(set, start), foundation);
        expect(scenario.compare, `${set.name}, ${start.name}`).not.toBeNull();
      }
    }
  });

  it('reads exactly the pinned boxes: the union of changed ids over every set and start', () => {
    const union = new Set<string>();
    for (const cell of CELLS) for (const id of cell.changed) union.add(id);
    expect([...union].sort()).toEqual([...READ_BOXES].sort());
  });

  it('never changes with prior-year-membership, in any set or start', () => {
    for (const cell of CELLS) {
      expect(changedIn(cell, 'prior-year-membership'), `prior-year-membership changed the card on ${cell.set}, ${cell.start}`).toBe(false);
    }
  });

  it('the small school boxes change the card only in the two over threshold starts', () => {
    for (const cell of CELLS) {
      for (const id of SMALL_SCHOOL_BOXES) {
        expect(changedIn(cell, id), `${id} on ${cell.set}, ${cell.start}`).toBe(cell.start.startsWith('over threshold'));
      }
    }
  });

  it('the perturbation table has an entry for every box id the card reads, and for prior-year-membership', () => {
    const ids = new Set(PERTURBATIONS.map((p) => p.reported));
    for (const id of [...READ_BOXES, 'prior-year-membership']) expect(ids.has(id), id).toBe(true);
  });

  it('statewide-avg, capital-reserve and bond-exclusion change the card only in an over threshold start', () => {
    for (const cell of CELLS) {
      for (const id of ['statewide-avg', 'capital-reserve', 'bond-exclusion']) {
        if (!cell.start.startsWith('over threshold')) {
          expect(changedIn(cell, id), `${id} on ${cell.set}, ${cell.start}`).toBe(false);
        }
      }
    }
    for (const id of ['statewide-avg', 'capital-reserve', 'bond-exclusion']) {
      const somewhere = CELLS.some((c) => c.start.startsWith('over threshold') && changedIn(c, id));
      expect(somewhere, `${id} changes the card in some over threshold start`).toBe(true);
    }
  });

  it('act84-decrease changes the card in FY2026 from the filled start', () => {
    const cell = CELLS.find((c) => c.set === 'fy2026' && c.start === 'filled') as Cell;
    expect(changedIn(cell, 'act84-decrease')).toBe(true);
  });

  it('econ-prior and el-prior change the card in FY2026 (the only set that starts with older-year counts)', () => {
    const cell = CELLS.find((c) => c.set === 'fy2026' && c.start === 'filled') as Cell;
    expect(changedIn(cell, 'econ-prior')).toBe(true);
    expect(changedIn(cell, 'el-prior')).toBe(true);
  });

  it('a school named Hill School with 80 pupils moves the example card above the threshold and not below it', () => {
    const example = SETS[0]!;
    const withSchool: Change = (b) => ({ ...b, smallSchoolName: 'Hill School', smallSchoolEnrollment: 80 });
    const measure = (spending: number, change: Change) => {
      const boxes = change({ ...filled.boxes, spending });
      const scenario = buildScenario('card boxes', example.parameters, boxes, foundation);
      const model = cardModel(scenario.compare as NonNullable<MatrixScenario['compare']>, 2030, new Set(), { example: true });
      return { membership: scenario.result.membership.total.value, today: model.todayText, newFormula: model.foundationText };
    };

    // "today" is the 4-place equalized rate the State uses ($7.4932 and $7.1523 before it was rounded).
    expect(measure(20_000_000, (b) => b)).toEqual({ membership: 476.5, today: '$7.4931', newFormula: '$6.3820' });
    expect(measure(20_000_000, withSchool)).toEqual({ membership: 492.5, today: '$7.1522', newFormula: '$6.1093' });

    // Under the threshold the school adds weight, but nothing on the card moves.
    const without = measure(4_000_000, (b) => b);
    const school = measure(4_000_000, withSchool);
    expect(school.membership).toBeGreaterThan(without.membership as number);
    expect({ today: school.today, newFormula: school.newFormula }).toEqual({ today: without.today, newFormula: without.newFormula });
  });

  it('prior-year-membership blank equals filled in every set and start, and the card is worked out in all five years', () => {
    const blankPrior: Change = (b) => ({ ...b, priorYear: null });
    const filledPrior: Change = (b) => ({ ...b, priorYear: 300 });
    const namedSchool: Change = (b) => ({ ...b, smallSchoolName: 'Hill School', smallSchoolEnrollment: 80 });
    for (const set of SETS) {
      for (const start of STARTS) {
        const from = startBoxes(set, start);
        // The page shows prior-year-membership only with a small school named, so check that case too.
        for (const [label, base] of [['as started', from], ['with a school named', namedSchool(from)]] as const) {
          const where = `${set.name}, ${start.name}, ${label}`;
          expect(signature(set.parameters, blankPrior(base)), where).toBe(signature(set.parameters, filledPrior(base)));

          const compare = buildScenario('card boxes', set.parameters, blankPrior(base), foundation).compare;
          expect(compare, where).not.toBeNull();
          for (const year of FOUNDATION_YEARS) {
            expect(cardModel(compare!, year, new Set(), { example: true }).blocked, `${where}, ${year}`).toBe('none');
          }
        }
      }
    }
  });
});
