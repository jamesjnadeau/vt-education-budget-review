/**
 * The numbers on "How we projected student counts" (/model/foundation/projections/), all read from the
 * projection's own result file at build time, so a rerun changes the page.
 */
import { parse as parseYaml } from 'yaml';

import resultText from '../../../derived/town-projections/vt-town-projections.yaml?raw';

export interface ProjectionTest {
  readonly basis: 'school' | 'fiscal';
  readonly from: number;
  readonly to: number;
  readonly units: number;
  /** The typical (median) miss for a place, in percent. */
  readonly median: { readonly none: number; readonly average: number };
  /** The statewide miss, in percent; below zero is too low. */
  readonly total: { readonly none: number; readonly average: number };
}

export interface ProjectionResult {
  readonly method: string;
  readonly start: { readonly fiscal_year: number; readonly status: string; readonly data_as_of: string };
  readonly compared_with_fiscal_year: number;
  readonly years: readonly number[];
  readonly units: ReadonlyArray<{
    readonly fy2026: number;
    readonly growth: Readonly<Record<string, { readonly mid: number; readonly low_births: number; readonly high_births: number }>>;
  }>;
  readonly ranges: ReadonlyArray<{ readonly label: string; readonly by_years_ahead: readonly number[] }>;
  readonly backtest: readonly ProjectionTest[];
}

export const projectionResult = (): ProjectionResult => parseYaml(resultText) as ProjectionResult;

export interface ProjectionPageNumbers {
  readonly today: number;
  readonly lastYear: number;
  readonly last: { readonly mid: number; readonly low: number; readonly high: number };
  /** Statewide, by year. `low` and `high` are births running 10% lower or higher. */
  readonly state: ReadonlyArray<{ readonly year: number; readonly mid: number; readonly low: number; readonly high: number }>;
  /** Percent fewer students in the last year than in FY2026. */
  readonly drop: number;
  readonly places: number;
  readonly fewer: number;
  /** The longest run of tests from one starting year, one to six years ahead. */
  readonly run: ReadonlyArray<{ readonly ahead: number; readonly test: ProjectionTest }>;
  readonly tests: number;
  /** The largest statewide miss in any test, in percent, whichever way it went. */
  readonly worstTotal: number;
  readonly worstNoChangeTotal: number;
}

export function projectionPageNumbers(r: ProjectionResult): ProjectionPageNumbers {
  if (r.method !== 'average') throw new Error(`The projections page explains the average method, not "${r.method}". Rewrite its steps.`);
  const lastYear = Math.max(...r.years);
  const total = (which: 'mid' | 'low_births' | 'high_births', year = lastYear): number =>
    r.units.reduce((n, u) => n + u.fy2026 * (u.growth[year] as { mid: number; low_births: number; high_births: number })[which], 0);
  const today = r.units.reduce((n, u) => n + u.fy2026, 0);
  const fiscal = r.backtest.filter((t) => t.basis === 'fiscal');
  const from = Math.min(...fiscal.map((t) => t.from));
  return {
    today,
    lastYear,
    last: { mid: total('mid'), low: total('low_births'), high: total('high_births') },
    state: r.years.map((year) => ({ year, mid: total('mid', year), low: total('low_births', year), high: total('high_births', year) })),
    drop: (1 - total('mid') / today) * 100,
    places: r.units.length,
    fewer: r.units.filter((u) => (u.growth[lastYear]?.mid ?? 1) < 1).length,
    run: fiscal.filter((t) => t.from === from).map((test) => ({ ahead: test.to - test.from, test })),
    tests: r.backtest.length,
    worstTotal: Math.max(...r.backtest.map((t) => Math.abs(t.total.average))),
    worstNoChangeTotal: Math.max(...r.backtest.map((t) => t.total.none)),
  };
}

/** A student count to the nearest 10. */
export const about = (n: number): string => (Math.round(n / 10) * 10).toLocaleString('en-US');
export const percent = (n: number): string => `${n.toFixed(1)}%`;
export const wholePercent = (share: number): string => `${Math.round(share * 100)}%`;
