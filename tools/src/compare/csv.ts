/**
 * One long-format CSV per group: a line for every member cell, every shared cell
 * and every group cell. Design: docs/superpowers/specs/2026-12-08-group-comparison-page-design.md.
 *
 * A figure's source is `cell.source ?? row.source`. A null hash is an empty field; a
 * marker such as '(sum of the districts shown)' is written as it is. The note column
 * carries the cell's note words only; reason codes stay out of it. A range's
 * `varies_by_town` note is not repeated there: the range_reason column says it.
 */

import type { CellNote, CompareCell, CompareRow, GroupCompare } from './types.ts';

export const COMPARE_CSV_HEADER = [
  'measure',
  'member',
  'value',
  'value_low',
  'value_high',
  'range_reason',
  'cell_state',
  'school_year',
  'source_file',
  'file_sha256',
  'note',
] as const;

const NOTE_WORDS: Partial<Record<CellNote, string>> = {
  may_leave_out_closed_schools: 'may leave out closed schools',
  shared_school: 'shared school',
};

/** Quote a field that holds a comma, a quote, a newline or a carriage return; double its quotes. */
function field(text: string): string {
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const num = (n: number | null): string => (n === null ? '' : String(n));

function line(row: CompareRow, member: string, cell: CompareCell): string {
  const source = cell.source ?? row.source;
  const isRange = cell.state === 'range';
  const note = cell.notes
    .map((n) => NOTE_WORDS[n])
    .filter((w): w is string => w !== undefined)
    .join('; ');
  return [
    row.label,
    member,
    cell.state === 'value' ? num(cell.value) : '',
    isRange ? num(cell.low) : '',
    isRange ? num(cell.high) : '',
    isRange ? 'varies by town' : '',
    cell.state,
    cell.year ?? '',
    source?.file ?? '',
    source?.sha256 ?? '',
    note,
  ]
    .map(field)
    .join(',');
}

export function compareCsv(group: GroupCompare): string {
  const names = new Map(group.members.map((m) => [m.key, m.name]));
  const nameOf = (key: string): string => names.get(key) ?? key;
  const out: string[] = [COMPARE_CSV_HEADER.join(',')];
  for (const row of group.rows) {
    // Member order is the page's column order; cells are keyed by member key.
    for (const m of group.members) {
      const cell = row.cells[m.key];
      if (cell) out.push(line(row, m.name, cell));
    }
    for (const s of row.shared) out.push(line(row, s.members.map(nameOf).join(' + '), s.cell));
    out.push(line(row, 'Whole group', row.group));
  }
  return out.join('\n') + '\n';
}
