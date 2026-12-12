/**
 * One long-format CSV per group: a line for every member cell, every shared cell
 * and every group cell. Design: docs/superpowers/specs/2026-12-08-group-comparison-page-design.md.
 *
 * A figure's source is `cell.source ?? row.source`. A null hash is an empty field; a
 * marker such as '(sum of the districts shown)' is written as it is. When source_file is our
 * extract of a larger state file, file_sha256 is the full download's hash and extract_sha256 the
 * extract's own; extract_sha256 is empty on every other line. The note column
 * carries the cell's note words, then (for a cell with no figure) the reason in plain words. A range's
 * `varies_by_town` note is not repeated there: the range_reason column says it. A state test range
 * (`rounded_in_source`) says "two decimal places in the state's file" in range_reason and its note in words. A member whose
 * figure is on its supervisory union's line (`shown_in_union`) says so and has an empty value.
 */

import type { CellNote, CompareCell, CompareRow, GroupCompare, ReasonCode } from './types.ts';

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
  /** Only for a source_file that is our extract of a larger state file: the extract's own hash (file_sha256 is then the full download's). */
  'extract_sha256',
] as const;

const NOTE_WORDS: Partial<Record<CellNote, string>> = {
  may_leave_out_closed_schools: 'may leave out closed schools',
  shared_school: 'shared school',
  includes_school_without_district: 'includes a school with no district yet',
  whole_union: 'whole supervisory union',
  rounded_in_source: "the state's file gives percents to two decimal places (like 0.43 for 43%)",
};

/** The range_reason column: a state test range comes from the file's two decimal places; the tax range from its towns. */
const rangeReason = (cell: CompareCell): string =>
  cell.notes.includes('rounded_in_source') ? "two decimal places in the state's file" : 'varies by town';

/** A member line whose figure is on its supervisory union's line. */
const SHOWN_IN_UNION_WORDS = 'see the supervisory union line';

function noteWords(note: CellNote, cell: CompareCell): string | undefined {
  if (note !== 'union_in_other_groups') return NOTE_WORDS[note];
  const groups = cell.other_groups ?? [];
  if (groups.length === 0) throw new Error('compare CSV: a union_in_other_groups note with no other groups to name');
  return `also has districts in ${groups.length === 1 ? 'group' : 'groups'} ${groups.join(' and ')}`;
}

/**
 * Plain words for why a cell has no figure ("no blank without a reason"). One entry for every
 * ReasonCode: the Record type makes the compiler name any code added without one.
 */
export const REASON_WORDS: Record<NonNullable<ReasonCode>, string> = {
  part_missing: 'one or more parts have no figure',
  mixed_years: 'the parts are from different years',
  no_town_list: 'we do not have a list of towns for this district yet',
  town_without_rate: "we could not match every town here to the state's table",
  one_member: 'this group has only one district',
  two_records_one_figure: 'this district has two records and only one has a figure',
  part_withheld: 'the state hides the count for one or more schools',
  rate_only: 'the state gives a percent, not counts, so the parts cannot be added up',
  union_outside_group: 'a supervisory union here also has districts in another group',
  union_values_disagree: "schools in this supervisory union carry different union figures in the state's file",
};

/** Quote a field that holds a comma, a quote, a newline or a carriage return; double its quotes. */
function field(text: string): string {
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const num = (n: number | null): string => (n === null ? '' : String(n));

/**
 * The measure column. A stage 2 "Same measure" row is labelled for the page by where it sits under
 * the row above it; a CSV line has no such neighbour, so it says the measure and the year itself:
 * the label of its latest-year row (`<id>_earlier` -> `<id>`), a comma, and its school year.
 */
function measureName(row: CompareRow, rows: readonly CompareRow[]): string {
  if (row.year !== 'earlier' || row.school_year === null || !row.id.endsWith('_earlier')) return row.label;
  const latest = rows.find((r) => r.id === row.id.slice(0, -'_earlier'.length));
  if (!latest) throw new Error(`compare CSV: row "${row.id}" has no latest-year row to take its name from`);
  return `${latest.label}, ${row.school_year}`;
}

function line(row: CompareRow, measure: string, member: string, cell: CompareCell, sharing: readonly string[] = []): string {
  const source = cell.source ?? row.source;
  const isRange = cell.state === 'range';
  const words = cell.notes.map((n) => noteWords(n, cell)).filter((w): w is string => w !== undefined);
  // A cell with no figure says why, after any other notes. A figure or range needs no reason.
  if (!isRange && cell.state !== 'value' && cell.reason !== null) words.push(REASON_WORDS[cell.reason]);
  // A member under a shared cell has no school of its own on this line: the school is on the combined line.
  words.push(...sharing);
  const note = words.join('; ');
  return [
    measure,
    member,
    cell.state === 'value' ? num(cell.value) : '',
    isRange ? num(cell.low) : '',
    isRange ? num(cell.high) : '',
    isRange ? rangeReason(cell) : '',
    cell.state,
    cell.year ?? '',
    source?.file ?? '',
    source?.sha256 ?? '',
    note,
    source?.extract_sha256 ?? '',
  ]
    .map(field)
    .join(',');
}

export function compareCsv(group: GroupCompare): string {
  const names = new Map(group.members.map((m) => [m.key, m.name]));
  const nameOf = (key: string): string => names.get(key) ?? key;
  const out: string[] = [COMPARE_CSV_HEADER.join(',')];
  for (const row of group.rows) {
    const measure = measureName(row, group.rows);
    // Member order is the page's column order; cells are keyed by member key.
    for (const m of group.members) {
      const cell = row.cells[m.key];
      if (!cell) throw new Error(`compare CSV: group ${group.number}, measure "${row.label}": ${m.name} has no cell`);
      // A member under a union's line has no figure of its own; one under a shared school has none for that school.
      const sharing =
        cell.state === 'shown_in_union'
          ? [SHOWN_IN_UNION_WORDS]
          : row.shared
              .filter((s) => s.members.includes(m.key))
              .map((s) => `shares a school with ${s.members.filter((k) => k !== m.key).map(nameOf).join(' + ')}; see the combined line`);
      out.push(line(row, measure, m.name, cell, sharing));
    }
    for (const s of row.shared) out.push(line(row, measure, s.members.map(nameOf).join(' + '), s.cell));
    out.push(line(row, measure, 'Whole group', row.group));
  }
  return out.join('\n') + '\n';
}
