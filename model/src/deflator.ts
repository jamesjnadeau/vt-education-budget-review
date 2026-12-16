/**
 * The BEA state and local price series, as the warehouse record holds it.
 *
 * Source: U.S. Bureau of Economic Analysis, NIPA Table 1.1.9, line 26
 * ("State and local", A829RD), index 2017=100, quarterly. This file holds only
 * the record's type for now; the fiscal-year functions that read it come next.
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
