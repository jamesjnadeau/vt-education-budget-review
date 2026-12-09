/**
 * The words and the layout rules for a group's compare page (compare.astro). Every sentence a
 * visitor reads on that page and that is not a district's own name lives here, so the tests can
 * read all of it. Public text: 5th-grade reading level (AGENT.md).
 *
 * Source rule: a cell's own source is `cell.source ?? row.source`. A row with a `source` gets one
 * "Source:" line. A row without one (education spending) lists where each figure comes from.
 */

import type {
  CellNote,
  CompareCell,
  CompareMember,
  CompareRow,
} from '../../../tools/src/compare/types.ts';

type Unit = CompareRow['unit'];

// ------------------------------------------------------------ words the page does not claim

/**
 * Words the page must never use as a claim about a district or a figure. The page-wide test scans
 * every string this file owns for them. The one allowed use is the fixed sentence in the
 * "What this page is not" box, which says the page does not rank districts.
 */
export const BANNED_CLAIM_WORDS = /\b(verified|rank(?:s|ed|ing)?|scores?|scored|best|worst|averages?|averaged|means?)\b/i;

// ------------------------------------------------------------ page text

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export const PAGE_WORDS = {
  lede: 'See the districts in this group side by side. Every number says where it comes from.',
  notBox: {
    heading: 'What this page is not',
    text: 'This page is not from the Agency of Education or the State Board of Education. It is not a state tool. It does not say if these districts should merge. It does not rank them. It puts the numbers side by side so you can look for yourself.',
  },
  print: 'Print',
  download: 'Download table (CSV)',
  firstColumn: 'What is counted',
  wholeGroup: 'Whole group',
  schools: 'Schools',
  /** Under the "What this page is not" box: a pointer to the state's own numbers. The page links `link` to `href`. */
  stateNumbers: {
    before: "Want the state's own numbers? See the ",
    link: 'Agency of Education dashboard',
    href: 'https://education.vermont.gov/accountability-data/vermont-education-dashboard/ved-enrollment',
    after: '.',
  },
  sourceListTitle: 'Where each figure comes from',
  oneDistrict: 'This group has one district, so there is no group total.',
  /** Under the first table. The page links `link` to the glossary. */
  pupilsLiveHere: {
    before: '“Pupils who live here” is the count printed on the committee list (its ',
    link: 'ADM',
    after:
      '). It counts pupils by where they live. “Pupils in its own schools” counts pupils by the school they go to. The two will not match.',
  },
  stateTerm: (term: string): string => `The state calls this: ${term}`,
  techCenter: (names: readonly string[]): string => {
    const many = names.length > 1;
    const who = joinNames(names);
    return many
      ? `${who} are career and technical centers. They are part of this group, but they are not districts. They have no pupils who live in them, so they have no column here.`
      : `${who} is a career and technical center. It is part of this group, but it is not a district. It has no pupils who live in it, so it has no column here.`;
  },
} as const;

const NOTE_WORDS: Readonly<Record<CellNote, string>> = {
  may_leave_out_closed_schools: 'May leave out closed schools',
  shared_school: 'Shared school, counted once',
  varies_by_town: 'Varies by town',
  includes_school_without_district: 'Includes a school with no district yet',
  whole_union: 'Whole supervisory union',
  union_in_other_groups: 'Also has districts in another group',
};

export function noteText(note: CellNote): string {
  return NOTE_WORDS[note];
}

// ------------------------------------------------------------ row labels

export function rowLabel(row: CompareRow): string {
  if (row.id === 'enrollment_latest' && row.fall_year !== null) {
    return `${row.label} (count on Oct. 1, ${row.fall_year})`;
  }
  if (row.id === 'enrollment_earlier' && row.fall_year !== null) {
    const when =
      row.earlier_basis === 'after_pandemic'
        ? ' (after the pandemic)'
        : row.earlier_basis === 'pandemic_year'
          ? ' (a pandemic year)'
          : row.earlier_basis === 'anchor' || row.earlier_basis === 'earlier'
            ? ' (before the pandemic)'
            : '';
    return `${row.label}, fall ${row.fall_year}${when}`;
  }
  return row.label;
}

/** A small line under a row label that says what the figure is a rate of. Null when there is nothing to add. */
export function rowNote(row: CompareRow): string | null {
  return row.id === 'homestead_rate' ? 'Per $100 of property value' : null;
}

// ------------------------------------------------------------ cell text

function figure(n: number | null, unit: Unit): string {
  if (n === null || !Number.isFinite(n)) throw new Error('compare: a cell that shows a figure has no number');
  if (unit === 'dollars') return `$${Math.round(n).toLocaleString('en-US')}`;
  if (unit === 'rate') return `$${n.toFixed(4)}`;
  return n.toLocaleString('en-US');
}

export function cellText(cell: CompareCell, unit: Unit): string {
  switch (cell.state) {
    case 'value':
      return figure(cell.value, unit);
    case 'range':
      return `${figure(cell.low, unit)} to ${figure(cell.high, unit)}`;
    case 'no_school':
      return 'No school of its own that year, so there is nothing to count here';
    case 'state_does_not_publish':
      return 'The state does not publish this';
    case 'not_published':
      return cell.reason === 'town_without_rate' ? "We could not match every town here to the state's table." : 'Not published';
    case 'not_loaded':
      if (cell.reason === 'no_town_list') return "Not loaded yet. We do not have this district's list of towns.";
      if (cell.reason === 'two_records_one_figure') {
        return "Not loaded yet. We have only part of this district's figure.";
      }
      return 'Not loaded yet';
    case 'withheld':
      return 'Withheld to protect students';
    case 'not_totaled':
      if (cell.reason === 'part_missing') return 'Not totaled. One or more districts have no figure.';
      if (cell.reason === 'mixed_years') return 'Not totaled. The figures are from different years.';
      // Not in the brief's table: a plain line for a total with no reason attached.
      return 'Not totaled. We could not add these figures up.';
    case 'cannot_be_totaled':
      // Not in the brief's table: the spec's "a part is withheld and has no range".
      return 'Cannot be totaled. A part of it is hidden, so we cannot add it up.';
    case 'hidden':
      return '';
    case 'shown_in_union':
      // Stage 2, Task 7 gives this its final wording; rowCells draws the figure through the shared cell.
      return '';
  }
}

const hasFigure = (c: CompareCell): boolean => c.state === 'value' || c.state === 'range';

// ------------------------------------------------------------ column order

/**
 * Roster order, except that the members of a shared cell sit next to the first of them.
 * Shared cells can nest (a school run by two members, inside the supervisory union of both),
 * so each member finishes its smallest shared cell before a bigger one: both stay side by side.
 */
export function orderColumns(members: readonly CompareMember[], rows: readonly CompareRow[]): CompareMember[] {
  const byKey = new Map(members.map((m) => [m.key, m]));
  const seen = new Set<string>();
  const sharedSets: string[][] = [];
  for (const r of rows) {
    for (const s of r.shared) {
      const set = s.members.filter((k) => byKey.has(k));
      const id = [...set].sort().join('\n');
      if (set.length < 2 || seen.has(id)) continue;
      seen.add(id);
      sharedSets.push(set);
    }
  }
  const placed = new Set<string>();
  const out: CompareMember[] = [];

  // Walk through every shared cell this member is in, smallest first, so a chain stays together.
  const place = (key: string): void => {
    if (placed.has(key)) return;
    placed.add(key);
    out.push(byKey.get(key)!);
    const mine = sharedSets.filter((set) => set.includes(key)).sort((a, b) => a.length - b.length);
    for (const set of mine) for (const k of set) place(k);
  };
  for (const m of members) place(m.key);
  return out;
}

// ------------------------------------------------------------ one row, cell by cell

export type RowCell =
  | { readonly kind: 'member'; readonly member: CompareMember; readonly cell: CompareCell; readonly span: 1 }
  | {
      readonly kind: 'shared';
      readonly members: readonly CompareMember[];
      readonly label: string;
      readonly cell: CompareCell;
      readonly span: number;
    };

/**
 * The cells to draw for one row, left to right. A shared cell is drawn once, over its members.
 * Stops (so the build stops) rather than draw a table that lies: members of a shared cell that are
 * not side by side, a member with a figure of its own under a shared cell, or a member with no cell.
 */
export function rowCells(ordered: readonly CompareMember[], row: CompareRow): RowCell[] {
  const out: RowCell[] = [];
  const drawn = new Set<string>();
  for (let i = 0; i < ordered.length; i++) {
    const m = ordered[i]!;
    if (drawn.has(m.key)) continue;
    const shared = row.shared.find((s) => s.members.includes(m.key));
    if (!shared) {
      const cell = row.cells[m.key];
      if (!cell) throw new Error(`compare: row ${row.id} has no cell for ${m.name}`);
      out.push({ kind: 'member', member: m, cell, span: 1 });
      continue;
    }
    const keys = new Set(shared.members.filter((k) => ordered.some((o) => o.key === k)));
    const run = ordered.slice(i, i + keys.size);
    if (run.length !== keys.size || !run.every((o) => keys.has(o.key))) {
      throw new Error(`compare: row ${row.id}: the members of "${shared.label}" are not side by side`);
    }
    for (const o of run) {
      const own = row.cells[o.key];
      if (own && hasFigure(own)) {
        throw new Error(`compare: row ${row.id}: ${o.name} has its own figure and shares "${shared.label}"`);
      }
      drawn.add(o.key);
    }
    out.push({ kind: 'shared', members: run, label: shared.label, cell: shared.cell, span: run.length });
  }
  return out;
}

// ------------------------------------------------------------ sources

/** The years the cells of a row name, sorted, each once. */
function rowYears(row: CompareRow): string[] {
  const all = [...Object.values(row.cells), ...row.shared.map((s) => s.cell), row.group];
  return [...new Set(all.map((c) => c.year).filter((y): y is string => y !== null))].sort();
}

/** `Source: <label>, <year>.` for a row that has a source. Null for a row whose cells carry their own. */
export function rowSourceLine(row: CompareRow): string | null {
  if (row.source === null) return null;
  const years = rowYears(row).filter((y) => !row.source!.label.includes(y));
  return years.length === 0
    ? `Source: ${row.source.label}.`
    : `Source: ${row.source.label}, ${joinNames(years)}.`;
}

/**
 * For a row with no source of its own: where each figure comes from, in column order, then the
 * group total's. Text only, never a link (a group total's "file" is a marker, not a path).
 * A label that already starts with the member's name is printed alone. When two or more figures
 * share one label, that label is printed once. Null for a row that has a source.
 */
export function sourceList(ordered: readonly CompareMember[], row: CompareRow): string[] | null {
  if (row.source !== null) return null;
  const figures: { name: string; label: string }[] = [];
  for (const m of ordered) {
    const c = row.cells[m.key];
    if (c && hasFigure(c) && c.source) figures.push({ name: m.name, label: c.source.label });
  }
  const lines: string[] = [];
  const labels = new Set(figures.map((f) => f.label));
  if (figures.length >= 2 && labels.size === 1) {
    const who = figures.length === ordered.length ? 'All districts' : 'Districts with a figure';
    lines.push(`${who}: ${figures[0]!.label}`);
  } else {
    for (const f of figures) lines.push(f.label.startsWith(f.name) ? f.label : `${f.name}: ${f.label}`);
  }
  if (hasFigure(row.group) && row.group.source) lines.push(`${PAGE_WORDS.wholeGroup}: ${row.group.source.label}`);
  return lines;
}

/** Figures that would be drawn with no source: the build stops on these. Empty is good. */
export function figuresWithoutSource(ordered: readonly CompareMember[], row: CompareRow): string[] {
  const missing = (c: CompareCell): boolean => hasFigure(c) && !(c.source ?? row.source);
  const out: string[] = [];
  for (const m of ordered) {
    const c = row.cells[m.key];
    if (c && missing(c)) out.push(`${row.id}: ${m.name}`);
  }
  for (const s of row.shared) if (missing(s.cell)) out.push(`${row.id}: ${s.label}`);
  if (missing(row.group)) out.push(`${row.id}: whole group`);
  return out;
}

/** The year to print under a figure, for rows whose "Source:" line cannot name one year for all. */
export function cellYear(cell: CompareCell, row: CompareRow): string | null {
  return row.source === null && hasFigure(cell) ? cell.year : null;
}

/** The title of the school list in a cell: the group total's list of schools with no district says so. */
export function schoolsTitle(cell: CompareCell): string {
  if (!cell.notes.includes('includes_school_without_district')) return PAGE_WORDS.schools;
  return cell.schools.length === 1 ? 'School with no district yet' : 'Schools with no district yet';
}
