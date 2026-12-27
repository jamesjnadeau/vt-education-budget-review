/**
 * How far off the projection was on years that have already happened.
 *
 * Each test starts from an old year, projects forward with only the grade
 * ratios known by then, and compares with what AOE later counted. (Births are
 * the published ones, so a test does not carry the extra doubt of a year whose
 * births are not known yet. The published range adds that separately.)
 */

import type { GradeGroup, ProjectionInputs } from './inputs.ts';
import { project, type Method } from './method.ts';

interface Figures {
  readonly none: number;
  readonly share: number;
  readonly aged: number;
  readonly average: number;
}

export interface Window {
  /** `school`: single school years. `fiscal`: two-year averages, as the funding formula counts. */
  readonly basis: 'school' | 'fiscal';
  readonly from: number;
  readonly to: number;
  /** Places with every count published at both ends. */
  readonly units: number;
  /** The typical (median) miss, in percent. `none` is assuming no change. */
  readonly median: Figures;
  /** All the places added up: percent above (+) or below (-) the real count. */
  readonly total: Figures;
}

export interface GateResult {
  readonly pass: boolean;
  readonly failures: readonly string[];
}

/** Typical (median) miss for prekindergarten, in percent. */
export interface PrekTest {
  readonly units: number;
  readonly none: number;
  /** If each town keeps its share of students in prekindergarten. */
  readonly heldShare: number;
}

/** The only two years AOE gives prekindergarten by town, two years apart. */
export const PREK_FROM = 2024;
export const PREK_TO = 2026;

export const SIZE_CLASSES = [
  { label: 'under 100', below: 100 },
  { label: '100 to 299', below: 300 },
  { label: '300 to 999', below: 1000 },
  { label: '1,000 or more', below: Infinity },
] as const;

const METHODS = ['none', 'share', 'aged', 'average'] as const;
/** The approved gate's tests. */
const SCHOOL_WINDOWS = [[2021, 2023], [2023, 2026], [2019, 2023], [2021, 2026], [2020, 2026], [2019, 2026]] as const;
const FISCAL_STARTS = [2021, 2022, 2023, 2024, 2025, 2026];
/** The newest fiscal year whose two school years are both counted by town. */
const LAST_FISCAL_YEAR = 2027;
const HORIZONS = 6;
/** The share must be matched or beaten in a test this long. */
const LONG_TEST = 4;
/** Fewer past cases than this and a range is not steady enough to use alone. */
const ENOUGH_CASES = 30;

const total = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const countOf = (groups: readonly GradeGroup[]): number => total(groups.map((g) => g.count));

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

/** Four fifths of the values are below this one. */
export function percentile80(xs: readonly number[]): number {
  return [...xs].sort((a, b) => a - b)[Math.floor(0.8 * xs.length)] as number;
}

/** Counts for a unit in a year on either basis, or null when any part is not published. */
function counts(inputs: ProjectionInputs, unit: string, year: number, basis: Window['basis']): readonly GradeGroup[] | null {
  const years = inputs.townYears.get(unit);
  if (basis === 'school') return years?.get(year) ?? null;
  const [a, b] = [years?.get(year - 2), years?.get(year - 1)];
  if (!a || !b) return null;
  // The older files have two groups and the newer four. Their totals average; their groups do not.
  if (a.length !== b.length) return [{ grades: [], count: (countOf(a) + countOf(b)) / 2 }];
  return a.map((g, i) => ({ grades: g.grades, count: (g.count + (b[i] as GradeGroup).count) / 2 }));
}

interface Case {
  readonly unit: string;
  readonly actual: number;
  readonly figures: Figures;
}

/** One test: every unit that has students and whole counts at both ends. */
function runWindows(inputs: ProjectionInputs, from: number, tos: readonly number[], basis: Window['basis']): Map<number, Case[]> {
  const start = new Map<string, readonly GradeGroup[]>();
  for (const unit of inputs.townYears.keys()) {
    const groups = counts(inputs, unit, from, basis);
    if (groups && groups.length > 1 && countOf(groups) > 0) start.set(unit, groups);
  }
  const out = new Map<number, Case[]>();
  if (start.size === 0) return out;
  const projected = project(inputs, { start, startYear: from, lastSchoolYear: basis === 'school' ? from : from - 1, targets: tos, basis });
  for (const to of tos) {
    const cases: Case[] = [];
    for (const [unit, groups] of start) {
      const later = counts(inputs, unit, to, basis);
      const actual = later === null ? 0 : countOf(later);
      const p = projected.get(to)?.get(unit);
      if (actual > 0 && p) cases.push({ unit, actual, figures: { none: countOf(groups), ...p } });
    }
    out.set(to, cases);
  }
  return out;
}

function eachWindow(inputs: ProjectionInputs, basis: Window['basis']): Array<{ from: number; to: number; cases: Case[] }> {
  if (basis === 'school') {
    return SCHOOL_WINDOWS.map(([from, to]) => ({ from, to, cases: runWindows(inputs, from, [to], basis).get(to) as Case[] }));
  }
  return FISCAL_STARTS.flatMap((from) => {
    const tos = Array.from({ length: LAST_FISCAL_YEAR - from }, (_, i) => from + 1 + i);
    return [...runWindows(inputs, from, tos, basis)].map(([to, cases]) => ({ from, to, cases }));
  });
}

const figures = (f: (m: (typeof METHODS)[number]) => number): Figures => ({ none: f('none'), share: f('share'), aged: f('aged'), average: f('average') });

export function runBacktest(inputs: ProjectionInputs): Window[] {
  return (['school', 'fiscal'] as const).flatMap((basis) =>
    eachWindow(inputs, basis).map(({ from, to, cases }) => ({
      basis,
      from,
      to,
      units: cases.length,
      median: figures((m) => 100 * median(cases.map((c) => Math.abs(c.figures[m] - c.actual) / c.actual))),
      total: figures((m) => 100 * (total(cases.map((c) => c.figures[m])) / total(cases.map((c) => c.actual)) - 1)),
    })),
  );
}

/**
 * The rule approved with the design. On the school-year tests: beat "no change"
 * in every one, and do no worse than the share method in every one of four
 * years or more. Prekindergarten must beat "no change" in its one test.
 */
export function gate(windows: readonly Window[], method: Method, prek: PrekTest): GateResult {
  const failures: string[] = [];
  for (const w of windows.filter((x) => x.basis === 'school')) {
    const name = `SY${w.from} to SY${w.to}`;
    const mine = w.median[method];
    if (mine >= w.median.none) failures.push(`${name}: ${method} ${mine.toFixed(2)} is not below no change ${w.median.none.toFixed(2)}`);
    if (w.to - w.from >= LONG_TEST && mine > w.median.share) {
      failures.push(`${name}: ${method} ${mine.toFixed(2)} is above share ${w.median.share.toFixed(2)}`);
    }
  }
  if (prek.heldShare >= prek.none) {
    failures.push(`prekindergarten, SY${PREK_FROM} to SY${PREK_TO}: ${prek.heldShare.toFixed(2)} is not below no change ${prek.none.toFixed(2)}`);
  }
  return { pass: failures.length === 0, failures };
}

/** The prekindergarten count two years on, if each town keeps its share of students in prekindergarten. */
export function prekTest(inputs: ProjectionInputs): PrekTest {
  const [from, to] = [PREK_FROM, PREK_TO];
  const prek = (unit: string, year: number): number => (counts(inputs, unit, year, 'school') as readonly GradeGroup[])[0]?.count as number;
  const cases = (runWindows(inputs, from, [to], 'school').get(to) as Case[])
    .map((c) => ({ before: prek(c.unit, from), actual: prek(c.unit, to), held: (c.figures.average * prek(c.unit, from)) / c.figures.none }))
    .filter((c) => c.actual > 0);
  return {
    units: cases.length,
    none: 100 * median(cases.map((c) => Math.abs(c.before - c.actual) / c.actual)),
    heldShare: 100 * median(cases.map((c) => Math.abs(c.held - c.actual) / c.actual)),
  };
}

/**
 * How wide a range to show: `[size class][years ahead - 1]`, as a fraction of
 * the projection. Four fifths of past misses were smaller. Towns and
 * supervisory unions of a size are pooled, on two-year averages.
 *
 * Small towns have few cases four or more years out, because their counts are
 * withheld from 2024 on. Such a cell takes the largest of its own figure, the
 * year before it, and its last steady year grown as the next class grows.
 */
export function rangeTable(inputs: ProjectionInputs, method: Method): number[][] {
  const cells = SIZE_CLASSES.map(() => Array.from({ length: HORIZONS }, (): number[] => []));
  const add = (ahead: number, today: number, projected: number, actual: number): void => {
    const size = SIZE_CLASSES.findIndex((c) => today < c.below);
    cells[size]?.[ahead - 1]?.push(Math.abs(actual - projected) / projected);
  };
  for (const { from, to, cases } of eachWindow(inputs, 'fiscal')) {
    const unions = new Map<string, { today: number; projected: number; actual: number }>();
    for (const c of cases) {
      add(to - from, c.figures.none, c.figures[method], c.actual);
      const su = inputs.supervisoryUnion.get(c.unit);
      if (su === undefined) continue;
      const u = unions.get(su) ?? { today: 0, projected: 0, actual: 0 };
      unions.set(su, { today: u.today + c.figures.none, projected: u.projected + c.figures[method], actual: u.actual + c.actual });
    }
    for (const u of unions.values()) add(to - from, u.today, u.projected, u.actual);
  }

  const raw = cells.map((row) => row.map((xs) => (xs.length === 0 ? 0 : percentile80(xs))));
  return raw.map((row, size) => {
    const steady = (cells[size] as number[][]).filter((xs) => xs.length >= ENOUGH_CASES).length;
    const next = raw[size + 1];
    const out: number[] = [];
    row.forEach((own, i) => {
      const before = out[i - 1] ?? 0;
      const grown = i >= steady && next ? ((row[steady - 1] as number) * (next[i] as number)) / (next[steady - 1] as number) : 0;
      out.push(Math.max(own, before, grown));
    });
    return out;
  });
}
