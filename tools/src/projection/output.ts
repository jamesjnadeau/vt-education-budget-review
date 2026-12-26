/** The published projection: one row per unit, with its growth since FY2026. */

import { PREK_FROM, PREK_TO, SIZE_CLASSES, gate, prekTest, rangeTable, runBacktest, type GateResult, type Window } from './backtest.ts';
import type { GradeGroup, ProjectionInputs } from './inputs.ts';
import { SHIPPED_METHOD, project, type Method, type UnitProjection } from './method.ts';

export const ALGORITHM = 'projection/town-students';
/** Bump this whenever the output could change for the same inputs. */
export const ALGORITHM_VERSION = '1.0.0';

const START_YEAR = 2028;
/** The combiner's own counts are FY2026, so growth is measured from there. */
const COMPARED_WITH = 2026;
/** The newest school year in AOE's grade counts. */
const LAST_SCHOOL_YEAR = 2026;
const YEARS = [2029, 2030, 2031, 2032, 2033, 2034];
export const BIRTH_CASES = { low_births: 0.9, mid: 1, high_births: 1.1 } as const;

export interface Growth {
  /** Projected students over FY2026 students. */
  readonly mid: number;
  /** The same, if births not yet published come in 10% lower or higher. */
  readonly low_births: number;
  readonly high_births: number;
}

export interface TownProjections {
  readonly schema_version: '1.0';
  readonly algorithm: typeof ALGORITHM;
  readonly algorithm_version: string;
  readonly method: Method;
  readonly start: { readonly fiscal_year: number; readonly status: string; readonly data_as_of: string };
  readonly compared_with_fiscal_year: number;
  readonly years: readonly number[];
  readonly units: ReadonlyArray<{
    readonly unit: string;
    readonly towns: readonly string[];
    readonly county: string;
    readonly fy2026: number;
    readonly fy2028: number;
    readonly growth: Readonly<Record<number, Growth>>;
  }>;
  readonly ranges: ReadonlyArray<{ readonly label: string; readonly below: number | null; readonly by_years_ahead: readonly number[] }>;
  readonly backtest: readonly Window[];
  readonly prekindergarten_test: { readonly from: number; readonly to: number; readonly units: number; readonly none: number; readonly held_share: number };
  readonly gate: GateResult;
  readonly not_projected: ProjectionInputs['notProjected'];
}

const round = (n: number, places: number): number => Number(n.toFixed(places));
const countOf = (groups: readonly GradeGroup[]): number => groups.reduce((n, g) => n + g.count, 0);
const roundAll = <T extends object>(figures: T): T =>
  Object.fromEntries(Object.entries(figures).map(([k, n]) => [k, round(n as number, 2)])) as T;

export function buildTownProjections(inputs: ProjectionInputs): TownProjections {
  const start = inputs.calculators.get(START_YEAR) as ReadonlyMap<string, readonly GradeGroup[]>;
  const before = inputs.calculators.get(COMPARED_WITH) as ReadonlyMap<string, readonly GradeGroup[]>;
  const unmatched = [...start.keys()].filter((unit) => !before.has(unit));
  if (unmatched.length > 0) {
    throw new Error(`in the FY${START_YEAR} file with students but not in FY${COMPARED_WITH}, so growth cannot be worked out: ${unmatched.join(', ')}`);
  }

  const run = (birthCase: number): ReadonlyMap<number, ReadonlyMap<string, UnitProjection>> =>
    project(inputs, { start, startYear: START_YEAR, lastSchoolYear: LAST_SCHOOL_YEAR, targets: YEARS, birthCase, basis: 'fiscal' });
  const cases = { mid: run(BIRTH_CASES.mid), low_births: run(BIRTH_CASES.low_births), high_births: run(BIRTH_CASES.high_births) };

  const units = [...start.keys()].sort().map((unit) => {
    const fy2026 = countOf(before.get(unit) as readonly GradeGroup[]);
    const growth = (birthCase: keyof typeof cases, year: number): number =>
      round((cases[birthCase].get(year)?.get(unit) as UnitProjection)[SHIPPED_METHOD] / fy2026, 4);
    return {
      unit,
      towns: inputs.unitTowns.get(unit) as readonly string[],
      county: inputs.county.get(unit) as string,
      fy2026: round(fy2026, 2),
      fy2028: round(countOf(start.get(unit) as readonly GradeGroup[]), 2),
      growth: Object.fromEntries(
        YEARS.map((y) => [y, { mid: growth('mid', y), low_births: growth('low_births', y), high_births: growth('high_births', y) }]),
      ),
    };
  });

  const windows = runBacktest(inputs);
  const prek = prekTest(inputs);
  const ranges = rangeTable(inputs, SHIPPED_METHOD);
  return {
    schema_version: '1.0',
    algorithm: ALGORITHM,
    algorithm_version: ALGORITHM_VERSION,
    method: SHIPPED_METHOD,
    start: { fiscal_year: START_YEAR, ...inputs.startFile },
    compared_with_fiscal_year: COMPARED_WITH,
    years: YEARS,
    units,
    ranges: SIZE_CLASSES.map((c, i) => ({
      label: c.label,
      below: Number.isFinite(c.below) ? c.below : null,
      by_years_ahead: (ranges[i] as number[]).map((n) => round(n, 4)),
    })),
    backtest: windows.map((w) => ({ ...w, median: roundAll(w.median), total: roundAll(w.total) })),
    prekindergarten_test: { from: PREK_FROM, to: PREK_TO, units: prek.units, none: round(prek.none, 2), held_share: round(prek.heldShare, 2) },
    gate: gate(windows, SHIPPED_METHOD, prek),
    not_projected: inputs.notProjected,
  };
}
