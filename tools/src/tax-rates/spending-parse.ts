/**
 * Reads education spending per equalized pupil from the Agency of Education's
 * historical workbooks, one town school district per row.
 *
 *   FY2007-FY2010  edu-data-cost-effectiveness-comparison-fy<YYYY>.xlsx, sheet "Fin Data".
 *                  Header over three rows: "FY2010 / Ed Spnding / per EqPup".
 *   FY2012-FY2019  edu-data-per-pupil-spending-fy<YYYY>.xlsx (FY2019: "FY19 Cohort School
 *                  Spending by School Type v2 Web.xlsx"), the data sheet "...SpendData...".
 *                  Header "FY 2012 Education Spanding Per Equalized Pupil" (sic).
 *
 * Columns are found by heading, never by position (FY2018 dropped one). The fiscal year is
 * NOT read from the heading: the FY2019 workbook still says "FY 2018" in every heading while
 * its values differ from the FY2018 workbook's, and FY2015's budget column says "FY 2014".
 * The caller takes the year from the file it fetched.
 *
 * This is the only thing the AOE workbooks feed. Their tax-rate and CLA columns are never
 * read: the Tax Department's reports are the source for those (user decision, 2026-12-05).
 */

import type { Cell } from '../aoe/adm/xlsx.ts';

export interface SpendingRow {
  /** AOE's id for the district: "T156" for Plymouth's town district, "U076A" for a union. */
  readonly lea: string;
  readonly district: string;
  /** Null where the workbook prints 0 (a gore or unorganized town with no pupils) or no figure. */
  readonly spending_per_equalized_pupil: number | null;
  /** Equalized pupils for the year; not printed in the FY2007-FY2010 workbooks. */
  readonly equalized_pupils: number | null;
}

const text = (c: Cell | undefined): string => (typeof c === 'string' ? c.replace(/\s+/g, ' ').trim() : '');

const LEA_ID = /^[A-Z]\d{3}[A-Z]?$/;

export function parseSpending(rows: Cell[][]): SpendingRow[] {
  const headerAt = rows.findIndex((r) => r.some((c) => /^(?:LEA ID|LEA)$/i.test(text(c))));
  if (headerAt < 0) throw new Error('Spending sheet has no LEA column heading');
  const header = rows[headerAt] as Cell[];

  // A heading can run over up to three rows above the "LEA ID" row (FY2007-FY2010: "FY2010",
  // "Ed Spnding", "per EqPup"). A heading that is already a full phrase is not joined to the
  // captions above it (FY2018 has a footnote about gores over the equalized-pupils column).
  const width = Math.max(...rows.slice(Math.max(0, headerAt - 3), headerAt + 1).map((r) => r.length));
  const headingOf = (col: number): string => {
    const own = text(header[col]);
    if (own.split(' ').length >= 3) return own;
    return rows
      .slice(Math.max(0, headerAt - 3), headerAt + 1)
      .map((r) => text(r[col]))
      .filter((t) => t !== '')
      .join(' ');
  };

  const columns = Array.from({ length: width }, (_, i) => i);
  const lea = columns.find((i) => /^(?:LEA ID|LEA)$/i.test(text(header[i])));
  const name = columns.find((i) => /^(?:School District|District Name)$/i.test(text(header[i])));
  const spending = columns.find(
    (i) => /Ed(?:ucation)?\s+Sp\w*ding\s+per\s+Eq\w*\s*Pup/i.test(headingOf(i)) && !/rank/i.test(headingOf(i)),
  );
  if (lea === undefined || name === undefined) throw new Error('Spending sheet has no LEA and district name columns');
  if (spending === undefined) {
    throw new Error(
      `Spending sheet has no "Education Spending per Equalized Pupil" column (headings: ${columns
        .map(headingOf)
        .filter(Boolean)
        .join(' | ')})`,
    );
  }
  const pupils = columns.find(
    (i) => /Equalized Pupils/i.test(headingOf(i)) && !/Entire|Budgets?|Rank|Education Sp/i.test(headingOf(i)),
  );

  const out: SpendingRow[] = [];
  for (const row of rows.slice(headerAt + 1)) {
    const id = text(row[lea]);
    if (!LEA_ID.test(id)) continue;
    const value = row[spending];
    const eq = pupils === undefined ? null : row[pupils];
    out.push({
      lea: id,
      district: text(row[name]),
      spending_per_equalized_pupil: typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null,
      equalized_pupils: typeof eq === 'number' && Number.isFinite(eq) ? eq : null,
    });
  }
  return out;
}
