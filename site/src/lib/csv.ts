/**
 * CSV helpers shared by the site's downloads.
 *
 *   - `csvField` quotes a field that holds a comma, a quote or a line break
 *     (moved here from ltwadm-csv.ts word for word; that file re-exports it).
 *   - `csvText` guards typed text a spreadsheet would run as a formula: a field
 *     that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets an
 *     apostrophe in front, so Excel and Google Sheets show it as text.
 *   - `csvNumber` writes the digits `formatValue` shows for a unit, with no `$`
 *     and no thousands commas, so a spreadsheet reads it as a number.
 *   - `csvDocument` writes a whole file with a UTF-8 byte order mark, so Excel
 *     reads the curly quotes and dashes right. Only the report CSVs use it: the
 *     LTWADM and group compare downloads keep their own bytes.
 */
import type { Unit } from '@vt-budget/model';

/** The UTF-8 byte order mark at the start of a report CSV. */
export const BOM = '\uFEFF';

/** One CSV field: quoted when it holds a comma, a quote or a line break; null is empty. */
export function csvField(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Text that starts like a spreadsheet formula, with an apostrophe in front; other text as it is. */
export function csvText(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/**
 * The digit options `formatValue` uses for each unit (model/src/node.ts, the
 * `usd`, `usdCents`, `decimal1`, `decimal4` and `plain` formats). The test
 * `csvNumber writes the digits formatValue shows` keeps the two in step.
 */
const DIGITS: Record<Unit, Intl.NumberFormatOptions> = {
  usd: { maximumFractionDigits: 0 },
  usd_per_pupil: { maximumFractionDigits: 0 },
  rate_per_100: { minimumFractionDigits: 4, maximumFractionDigits: 4 },
  pupils: { minimumFractionDigits: 1, maximumFractionDigits: 2 },
  fte: { minimumFractionDigits: 1, maximumFractionDigits: 2 },
  persons_per_square_mile: { minimumFractionDigits: 1, maximumFractionDigits: 2 },
  miles: { minimumFractionDigits: 1, maximumFractionDigits: 2 },
  minutes: { minimumFractionDigits: 1, maximumFractionDigits: 2 },
  ratio: { maximumFractionDigits: 4 },
  multiplier: { maximumFractionDigits: 4 },
  none: { maximumFractionDigits: 4 },
  count: {},
  years: {},
};

const formats = new Map<Unit, Intl.NumberFormat>();

/** A figure as the digits the page shows for its unit, no `$` or commas; empty when there is no number. */
export function csvNumber(value: number | null, unit: Unit): string {
  if (value === null || !Number.isFinite(value)) return '';
  let format = formats.get(unit);
  if (format === undefined) {
    format = new Intl.NumberFormat('en-US', { ...DIGITS[unit], useGrouping: false });
    formats.set(unit, format);
  }
  const text = format.format(value);
  // A value that rounds to zero is written without a minus sign.
  return /^-[0.]*$/.test(text) ? text.slice(1) : text;
}

/** A whole CSV file: the byte order mark, the header, one line per row, a newline after each. */
export function csvDocument(columns: readonly string[], rows: ReadonlyArray<ReadonlyArray<string>>): string {
  const lines = [columns, ...rows].map((row) => row.map(csvField).join(','));
  return BOM + lines.join('\n') + '\n';
}
