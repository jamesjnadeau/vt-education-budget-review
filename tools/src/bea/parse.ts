/**
 * Reads the BEA state and local price series out of the NIPA workbook.
 *
 * BEA's Section 1 workbook has one sheet per table. Table 1.1.9 ("Implicit
 * Price Deflators for Gross Domestic Product"), quarterly, is sheet `T10109-Q`.
 * Line 26 of that table, "State and local" (series A829RD), is the series
 * 16 V.S.A. § 4001(16) names. The layout is: title rows, a blank row, a header
 * row whose first cell is "Line" and whose quarter columns are headed `1947Q1`
 * and so on, then one row per line.
 *
 * Anything that is not exactly that throws, naming the sheet. A line that moved
 * would otherwise hand back another series with plausible numbers.
 */

import type { Cell } from '../aoe/adm/xlsx.ts';

export const SHEET_NAME = 'T10109-Q';
export const SERIES_ID = 'A829RD';
export const LINE_NUMBER = '26';
export const LINE_LABEL = 'State and local';

const QUARTER = /^\d{4}Q[1-4]$/;

export interface ParsedDeflator {
  readonly quarters: Record<string, number>;
  readonly seriesId: string;
  readonly lineLabel: string;
}

function fail(message: string): never {
  throw new Error(`BEA sheet ${SHEET_NAME}: ${message}`);
}

export function parseDeflatorSheet(rows: readonly (readonly Cell[])[]): ParsedDeflator {
  const headerAt = rows.findIndex((r) => r[0] === 'Line');
  if (headerAt < 0) fail('no header row (a row whose first cell is "Line")');
  const header = rows[headerAt] as readonly Cell[];

  const lineAt = rows.findIndex((r, i) => i > headerAt && r[0] === LINE_NUMBER);
  if (lineAt < 0) fail(`no line ${LINE_NUMBER} below the header`);
  const row = rows[lineAt] as readonly Cell[];

  const lineLabel = typeof row[1] === 'string' ? row[1] : '';
  const seriesId = typeof row[2] === 'string' ? row[2] : '';
  if (lineLabel.trim() !== LINE_LABEL) {
    fail(`line ${LINE_NUMBER} reads "${lineLabel.trim()}", expected "${LINE_LABEL}". The table's lines moved.`);
  }
  if (seriesId !== SERIES_ID) {
    fail(`line ${LINE_NUMBER} has series code "${seriesId}", expected ${SERIES_ID}.`);
  }

  const quarters: Record<string, number> = {};
  header.forEach((cell, col) => {
    if (typeof cell !== 'string' || !QUARTER.test(cell)) return;
    const value = row[col];
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      fail(`line ${LINE_NUMBER} has no positive number for ${cell} (found ${JSON.stringify(value ?? null)}).`);
    }
    quarters[cell] = value;
  });
  if (Object.keys(quarters).length === 0) fail('the header has no quarter columns like 1947Q1');

  return { quarters, seriesId, lineLabel };
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** The sheet's "Data published November 25, 2026" line, as `2026-11-25`. */
export function parseReleased(rows: readonly (readonly Cell[])[]): string {
  for (const row of rows.slice(0, 12)) {
    const text = row[0];
    if (typeof text !== 'string') continue;
    const m = /^Data published ([A-Za-z]+) (\d{1,2}), (\d{4})$/.exec(text.trim());
    if (!m) continue;
    const month = MONTHS.indexOf(m[1] as string);
    const day = Number(m[2]);
    const year = Number(m[3]);
    const date = new Date(Date.UTC(year, month, day));
    if (month < 0 || date.getUTCMonth() !== month || date.getUTCDate() !== day) {
      fail(`"${text.trim()}" is not a date`);
    }
    return date.toISOString().slice(0, 10);
  }
  return fail('no "Data published <month> <day>, <year>" line in the first rows');
}
