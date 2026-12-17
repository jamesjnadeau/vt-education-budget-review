/**
 * The BEA state and local price series, as the warehouse record holds it.
 *
 * Source: U.S. Bureau of Economic Analysis, NIPA Table 1.1.9, line 26
 * ("State and local", A829RD), index 2017=100, quarterly. This file holds only
 * the record's type and the pure fiscal-year functions that read it. No I/O.
 * A Vermont fiscal year runs July to June, so FY2026 is 2025Q3 to 2026Q2.
 */

export interface DeflatorRecord {
  readonly series: {
    readonly id: string;
    readonly table: string;
    readonly name: string;
    readonly base: string;
  };
  /** The date BEA published this release (YYYY-MM-DD). */
  readonly released: string;
  /** The credit line to show wherever the series is shown. */
  readonly credit: string;
  /** The intake file this record was read from. */
  readonly source: string;
  /** Index value by calendar quarter, keyed like `2026Q3`. */
  readonly quarters: Readonly<Record<string, number>>;
}

/** `2025Q3` style key. */
const QUARTER_KEY = /^(\d{4})Q([1-4])$/;

/**
 * The four calendar quarters of a Vermont fiscal year (July to June).
 * FY2026 runs 2025Q3, 2025Q4, 2026Q1, 2026Q2.
 */
export function fiscalYearQuarters(fy: number): readonly [string, string, string, string] {
  return [`${fy - 1}Q3`, `${fy - 1}Q4`, `${fy}Q1`, `${fy}Q2`];
}

/** The mean of the fiscal year's four quarters; null if any quarter is missing. */
export function fiscalYearIndex(series: DeflatorRecord, fy: number): number | null {
  let sum = 0;
  for (const key of fiscalYearQuarters(fy)) {
    const value = series.quarters[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    sum += value;
  }
  return sum / 4;
}

/** The latest quarter in the record, like `2026Q3`; '' if the record is empty. */
export function lastQuarter(series: DeflatorRecord): string {
  let best = '';
  for (const key of Object.keys(series.quarters)) {
    if (QUARTER_KEY.test(key) && key > best) best = key;
  }
  return best;
}

/** The latest fiscal year whose four quarters are all present; null if none. */
export function latestFullFiscalYear(series: DeflatorRecord): number | null {
  const last = lastQuarter(series);
  const m = QUARTER_KEY.exec(last);
  if (!m) return null;
  const year = Number(m[1]);
  const quarter = Number(m[2]);
  // Q3 and Q4 belong to the fiscal year that ends next calendar year. Start at
  // that year and walk back; the first year with all four quarters wins.
  const top = quarter >= 3 ? year + 1 : year;
  for (let fy = top; fy >= top - 2; fy--) {
    if (fiscalYearIndex(series, fy) !== null) return fy;
  }
  return null;
}

/**
 * Restate dollars from one fiscal year's prices to another's:
 * `amount × index(toFY) ÷ index(fromFY)`. Null if either year is incomplete.
 * With `roundUp`, rounds up to a whole number, ignoring float noise below 1e-9.
 */
export function restate(
  amount: number,
  fromFY: number,
  toFY: number,
  series: DeflatorRecord,
  opts?: { roundUp?: boolean },
): number | null {
  const from = fiscalYearIndex(series, fromFY);
  const to = fiscalYearIndex(series, toFY);
  if (from === null || to === null || from === 0) return null;
  const out = (amount * to) / from;
  // `+ 0` turns -0 into 0 (ceil of a tiny negative number is -0, which prints as "-0").
  return opts?.roundUp ? Math.ceil(out - 1e-9) + 0 : out;
}
