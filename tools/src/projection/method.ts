/**
 * The projection itself. Pure: everything it reads comes in as `ProjectionInputs`.
 *
 * It ages each town's students forward a year at a time. Children enter from
 * the town's births, and each grade moves up at the statewide rate. That gives
 * the `aged` figure. The county's aged towns are then added up and divided by
 * each town's share of today's students, which gives the `share` figure: every
 * town in a county changes at one rate. `average` is halfway between them.
 *
 * Aged figures follow a town's own births but are noisy in a small place;
 * shares are steady but miss a town that differs from its county. See
 * docs/town-projections/README.md for how each did on past years.
 */

import type { Grade, GradeGroup, ProjectionInputs } from './inputs.ts';

export type Method = 'share' | 'average';

/**
 * Owner decision, 2026-12-26. The approved rule was that the average must do no
 * worse than the share in any test of four years or more. It fails one of four
 * (2019-20 to 2025-26, 5.89% against 5.67%). James Nadeau was shown that and
 * chose the average. `backtest.ts` still publishes the failure.
 */
export const SHIPPED_METHOD: Method = 'average';

export interface UnitProjection {
  readonly aged: number;
  readonly share: number;
  readonly average: number;
}

/** Years of grade-to-grade change to average. */
const RATIO_WINDOW = 5;
/** Years of kindergarten-to-births to average. */
const KINDERGARTEN_WINDOW = 3;
/**
 * How strongly a town's own draw of families is pulled toward its county's,
 * counted in expected children: a town expecting 30 is pulled halfway.
 */
const PULL = 30;
/** A little of the statewide age mix, so one year with no births does not empty a grade. */
const AGE_MIX_SHARE = 0.15;
/** Grades the births lead to directly, as `GRADES_FROM_BIRTHS` of them: prekindergarten to grade 6. */
const GRADES_FROM_BIRTHS = 9;
/** Entered from births each year; every other grade moves up from the one below. */
const ENTRY: readonly Grade[] = [-2, -1, 0];

const total = (xs: Iterable<number>): number => {
  let n = 0;
  for (const x of xs) n += x;
  return n;
};
const countOf = (groups: readonly GradeGroup[]): number => total(groups.map((g) => g.count));
/** Prekindergarten to grade 5 or 6 follow births; older groups follow the statewide grade mix. */
const followsBirths = (g: GradeGroup): boolean => (g.grades[0] as Grade) < 6;
const at = <K>(m: ReadonlyMap<K, number>, k: K): number => m.get(k) as number;

/** Each grade's count over the grade below it a year before, statewide. */
export function gradeRatios(inputs: ProjectionInputs, lastSchoolYear: number, window = RATIO_WINDOW): ReadonlyMap<number, number> {
  const ratios = new Map<number, number>();
  for (let grade = 1; grade <= 12; grade++) {
    let now = 0;
    let before = 0;
    for (let year = lastSchoolYear - window + 1; year <= lastSchoolYear; year++) {
      // Both sides of a pair must hold the same schools.
      const doubled = year === 2018 || year - 1 === 2018;
      const source = doubled ? inputs.stateGradesClean : inputs.stateGrades;
      now += (source.get(year) as readonly number[])[grade] as number;
      before += (source.get(year - 1) as readonly number[])[grade - 1] as number;
    }
    ratios.set(grade, now / before);
  }
  // Students who go on to an academy leave the public school file but still count where they live.
  ratios.set(9, 1);
  return ratios;
}

/**
 * Births behind a grade in a school year. A kindergartner in school year 2026
 * (fall 2025) turned 5 by about September 1, so was born from September 2019 to
 * August 2020: two thirds in 2020, one third in 2019.
 */
function cohort(inputs: ProjectionInputs, unit: string | null, schoolYear: number, grade: Grade, birthCase: number): number {
  const year = schoolYear - 6 - grade;
  return (inputs.births(unit, year, birthCase) * 2) / 3 + inputs.births(unit, year - 1, birthCase) / 3;
}

export interface ProjectOptions {
  readonly start: ReadonlyMap<string, readonly GradeGroup[]>;
  readonly startYear: number;
  /** The newest school year the ratios may use. A backtest must not see past its own start. */
  readonly lastSchoolYear: number;
  readonly targets: readonly number[];
  /** Births not yet published, times this. */
  readonly birthCase?: number;
  /** `fiscal`: a year is the average of the two school years before it. `school`: a year is itself. */
  readonly basis: 'fiscal' | 'school';
}

export function project(inputs: ProjectionInputs, options: ProjectOptions): ReadonlyMap<number, ReadonlyMap<string, UnitProjection>> {
  const { start, startYear, lastSchoolYear, targets, basis } = options;
  const birthCase = options.birthCase ?? 1;
  const countyOf = (unit: string): string => {
    const c = inputs.county.get(unit);
    if (c === undefined) throw new Error(`"${unit}" has no county`);
    return c;
  };
  const born = (unit: string | null, year: number, grade: Grade, scale: number): number =>
    basis === 'school'
      ? cohort(inputs, unit, year, grade, scale)
      : (cohort(inputs, unit, year - 2, grade, scale) + cohort(inputs, unit, year - 1, grade, scale)) / 2;

  // --- statewide rates --------------------------------------------------------
  const ratios = gradeRatios(inputs, lastSchoolYear);
  let kindergartners = 0;
  let kindergartenBirths = 0;
  for (let y = lastSchoolYear - KINDERGARTEN_WINDOW + 1; y <= lastSchoolYear; y++) {
    kindergartners += (inputs.stateGrades.get(y) as readonly number[])[0] as number;
    kindergartenBirths += cohort(inputs, null, y, 0, 1);
  }
  // Students per birth, by grade. Ages 3 and 4 share one rate, from the FY2026 statewide count: no
  // public file splits them. (A backtest from before FY2026 uses it too; totals barely depend on it.)
  const fy2026 = inputs.calculators.get(2026) as ReadonlyMap<string, readonly GradeGroup[]>;
  const prek = total([...fy2026.values()].map((groups) => (groups.find((g) => g.grades[0] === -2) as GradeGroup).count));
  const fiscalBorn = (grade: Grade): number => (cohort(inputs, null, 2024, grade, 1) + cohort(inputs, null, 2025, grade, 1)) / 2;
  const prekRate = prek / (fiscalBorn(-2) + fiscalBorn(-1));
  const perBirth = new Map<number, number>([[-2, prekRate], [-1, prekRate], [0, kindergartners / kindergartenBirths]]);
  for (let grade = 1; grade <= 6; grade++) perBirth.set(grade, at(perBirth, grade - 1) * at(ratios, grade));

  // --- how each town draws families, against what its births alone would give ---
  const young = new Map<string, number>();
  const expected = new Map<string, number>();
  const countyYoung = new Map<string, number>();
  const countyExpected = new Map<string, number>();
  const expect = (unit: string, grade: Grade): number => born(unit, startYear, grade, birthCase) * at(perBirth, grade);
  for (const [unit, groups] of start) {
    const mine = groups.filter(followsBirths);
    young.set(unit, countOf(mine));
    expected.set(unit, total(mine.flatMap((g) => g.grades.map((grade) => expect(unit, grade)))));
    const c = countyOf(unit);
    countyYoung.set(c, (countyYoung.get(c) ?? 0) + at(young, unit));
    countyExpected.set(c, (countyExpected.get(c) ?? 0) + at(expected, unit));
  }
  const draw = (unit: string): number => {
    const c = countyOf(unit);
    return (at(young, unit) + (PULL * at(countyYoung, c)) / at(countyExpected, c)) / (at(expected, unit) + PULL);
  };

  // --- spread each group over its grades ----------------------------------------
  const mix = inputs.stateGrades.get(lastSchoolYear) as readonly number[];
  let students = new Map<string, Map<number, number>>();
  for (const [unit, groups] of start) {
    const byGrade = new Map<number, number>();
    for (const g of groups) {
      const weight = (grade: Grade): number =>
        followsBirths(g)
          ? expect(unit, grade) + (AGE_MIX_SHARE * PULL * at(perBirth, grade)) / GRADES_FROM_BIRTHS
          : (mix[grade] as number);
      const all = total(g.grades.map(weight));
      for (const grade of g.grades) byGrade.set(grade, (g.count * weight(grade)) / all);
    }
    students.set(unit, byGrade);
  }

  // --- a year at a time ---------------------------------------------------------
  const out = new Map<number, Map<string, UnitProjection>>();
  for (let year = startYear + 1; year <= Math.max(...targets); year++) {
    const next = new Map<string, Map<number, number>>();
    for (const [unit, now] of students) {
      const byGrade = new Map<number, number>();
      for (const grade of ENTRY) byGrade.set(grade, born(unit, year, grade, birthCase) * at(perBirth, grade) * draw(unit));
      for (let grade = 1; grade <= 12; grade++) byGrade.set(grade, at(now, grade - 1) * at(ratios, grade));
      next.set(unit, byGrade);
    }
    students = next;
    if (!targets.includes(year)) continue;

    const countyAged = new Map<string, number>();
    const countyStart = new Map<string, number>();
    const aged = new Map([...students].map(([unit, byGrade]) => [unit, total(byGrade.values())] as const));
    for (const [unit, groups] of start) {
      const c = countyOf(unit);
      countyAged.set(c, (countyAged.get(c) ?? 0) + at(aged, unit));
      countyStart.set(c, (countyStart.get(c) ?? 0) + countOf(groups));
    }
    out.set(
      year,
      new Map(
        [...start].map(([unit, groups]) => {
          const c = countyOf(unit);
          const mine = at(aged, unit);
          const share = (at(countyAged, c) * countOf(groups)) / at(countyStart, c);
          return [unit, { aged: mine, share, average: (mine + share) / 2 }] as const;
        }),
      ),
    );
  }
  return out;
}
