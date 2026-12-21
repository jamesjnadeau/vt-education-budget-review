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
import type { SchoolRef } from '../../../tools/src/compare/rollup.ts';
import { githubFileUrl } from './repo-files.ts';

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
  sharedDistricts: 'Districts that share this',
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
  /** Under the "What this page is not" box. */
  whyWithheld: {
    heading: 'Why some numbers are withheld',
    text: "The state hides some numbers to protect students' privacy. Its files do not say what rule it uses. So we do not guess at a hidden number, and we do not try to work it out.",
  },
  /** Under the "Why some numbers are withheld" paragraph. */
  testNote:
    'A note on test results: Vermont began a new state test in 2023. Results from before then cannot be set beside these, so the earlier year here is 2023-24.',
  /**
   * Under the test-result note. Why a district row and its union row differ: in the 2025-26 file a
   * union's own "Number of Students Tested" is never below the sum over its schools' rows and is
   * above it for 217 of 476 (union, test) pairs with no hidden school; the extra pupils are on no
   * school row (handoff.md, stage 3 section).
   */
  testUnionNote:
    "The state's figure for a supervisory union counts some pupils who are not listed under any of the union's schools, so a district and its union can show different test results.",
  stateTerm: (term: string): string => `The state calls this: ${term}`,
  techCenter: (names: readonly string[]): string => {
    const many = names.length > 1;
    const who = joinNames(names);
    return many
      ? `${who} are career and technical centers. They are part of this group, but they are not districts. They have no pupils who live in them, so they have no column here.`
      : `${who} is a career and technical center. It is part of this group, but it is not a district. It has no pupils who live in it, so it has no column here.`;
  },
} as const;

const NOTE_WORDS: Readonly<Record<Exclude<CellNote, 'whole_union' | 'union_in_other_groups'>, string>> = {
  may_leave_out_closed_schools: 'May leave out closed schools',
  shared_school: 'Shared school, counted once',
  varies_by_town: 'Varies by town',
  includes_school_without_district: 'Includes a school with no district yet',
  rounded_in_source: "The state's file for that year gives percents to only two decimal places, like 0.43 for 43%, so we show the lowest and highest they could be",
};

/** What the two supervisory-union notes need to know about the cell they sit in. */
export interface NoteContext {
  /** The union's name. */
  readonly label: string;
  /** How many of this group's columns the cell spans. */
  readonly span: number;
  readonly other_groups: readonly number[];
}

/**
 * The words for a cell note. The two supervisory-union notes need the cell (`ctx`); they stop
 * without one rather than print a note that names no union.
 */
export function noteText(note: CellNote, ctx?: NoteContext): string {
  if (note === 'whole_union') {
    if (!ctx) throw new Error('compare: a whole supervisory union note with no cell to name');
    return ctx.span === 1 && ctx.other_groups.length === 0
      ? 'This district is its whole supervisory union'
      : `Whole supervisory union: ${ctx.label}`;
  }
  if (note === 'union_in_other_groups') {
    const groups = ctx?.other_groups ?? [];
    if (groups.length === 0) throw new Error('compare: an "also in another group" note that names no other group');
    // The CSV (tools/src/compare/csv.ts) says the same words for one or two groups.
    return `Also has districts in ${groups.length === 1 ? 'group' : 'groups'} ${joinNames(groups.map(String))}`;
  }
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
  // Stage 2 rows name their school year.
  if (row.year === 'latest' && row.school_year !== null) return `${row.label} (${row.school_year})`;
  if (row.year === 'earlier' && row.school_year !== null) {
    return `${row.label}, ${row.school_year}${pandemicWords(row.earlier_basis)}`;
  }
  return row.label;
}

function pandemicWords(basis: CompareRow['earlier_basis']): string {
  if (basis === 'after_pandemic') return ' (after the pandemic)';
  if (basis === 'pandemic_year') return ' (a pandemic year)';
  if (basis === 'anchor' || basis === 'earlier') return ' (before the pandemic)';
  return '';
}

/** A row whose members' figures are drawn in their supervisory unions' cells. */
const isUnionRow = (row: CompareRow): boolean => Object.values(row.cells).some((c) => c.state === 'shown_in_union');

/** The state test rows (reading and writing, math). Their wording is chosen by the row's dataset. */
const isTestRow = (row: CompareRow): boolean => row.dataset === 'Assessment';

const TEST_ROW_NOTES = {
  // A district's figure covers only the grades its schools teach.
  district: 'Grades 3 to 9, for the grades this district\'s schools teach. The state calls this "proficient".',
  union: 'Grades 3 to 9. The state calls this "proficient".',
  unionEarlier: 'Grades 3 to 9. A supervisory union may have had different schools then.',
} as const;

/** What the state hides, for the sentence "The state hides ___ for ...". Test results are a result; chronic absence is a count. */
const hiddenThing = (dataset: string | null | undefined): string => (dataset === 'Assessment' ? 'a result' : 'the count');

/** A small line under a row label that says what the figure is a rate of. Null when there is nothing to add. */
export function rowNote(row: CompareRow): string | null {
  if (row.id === 'homestead_rate') return 'Per $100 of property value';
  // Unions are listed as they are today; an older figure may have covered other schools.
  if (isTestRow(row)) {
    if (!row.id.includes('_union')) return TEST_ROW_NOTES.district;
    return row.year === 'earlier' ? TEST_ROW_NOTES.unionEarlier : TEST_ROW_NOTES.union;
  }
  if (row.year === 'earlier' && isUnionRow(row)) return 'A supervisory union may have had different schools then.';
  return null;
}

/** `text` split around the first use of `term` (any case), for a glossary link. Null when it is not there. */
export function splitTerm(text: string, term: string): [string, string, string] | null {
  const at = text.toLowerCase().indexOf(term.toLowerCase());
  if (at < 0) return null;
  return [text.slice(0, at), text.slice(at, at + term.length), text.slice(at + term.length)];
}

// ------------------------------------------------------------ cell text

function figure(n: number | null, unit: Unit): string {
  if (n === null || !Number.isFinite(n)) throw new Error('compare: a cell that shows a figure has no number');
  if (unit === 'dollars') return `$${Math.round(n).toLocaleString('en-US')}`;
  if (unit === 'rate') return `$${n.toFixed(4)}`;
  if (unit === 'percent') return `${(n * 100).toFixed(1)}%`;
  return n.toLocaleString('en-US');
}

/** A union's cell. Its schools carry percents only; it never holds a count of its own. */
const isUnionCell = (c: CompareCell): boolean => c.notes.includes('whole_union');

/**
 * A school in a district or group cell with rate_state 'not_published' is one whose row in the
 * chronic absence file says 0 absent and 0 not absent (measure-rows.ts): a gap in the file. The
 * page says what the file shows rather than "not published", since the row is there.
 */
const isZeroSchool = (s: SchoolRef, c: CompareCell): boolean => s.rate_state === 'not_published' && !isUnionCell(c);

/** `k of its n schools`, `all of its schools`, `its school` (or `this school` for a shared school). */
function ofItsSchools(k: number, cell: CompareCell): string {
  const n = cell.schools.length;
  if (n === 1 && k === 1) return cell.notes.includes('shared_school') ? 'this school' : 'its school';
  if (k === n) return 'all of its schools';
  return `${k} of its ${n} schools`;
}

/** One line in a cell's list of schools. */
export function schoolLine(s: SchoolRef, cell: CompareCell): string {
  switch (s.rate_state) {
    case undefined:
      return `${s.name}: ${s.count.toLocaleString('en-US')}`;
    case 'withheld':
      return `${s.name}: withheld`;
    case 'not_published':
      return isZeroSchool(s, cell) ? `${s.name}: no figure (the state's file counts 0 pupils)` : `${s.name}: not published`;
    case 'value':
      return `${s.name}: ${figure(s.rate ?? null, 'percent')}`;
    default:
      throw new Error(`compare: school ${s.name} has an unknown figure state`);
  }
}

/** What a row with no current public file says. The state's posted dashboard files for these measures are from 2021, or are missing. */
export const NO_CURRENT_FILE = 'No current figure. The state has not posted a current public file for this.';

export function cellText(cell: CompareCell, unit: Unit, dataset: string | null = null): string {
  const hides = hiddenThing(dataset);
  switch (cell.state) {
    case 'value':
      return figure(cell.value, unit);
    case 'range':
      return `${figure(cell.low, unit)} to ${figure(cell.high, unit)}`;
    case 'no_school':
      return 'No school of its own that year, so there is nothing to count here';
    case 'state_does_not_publish':
      return 'The state does not publish this';
    case 'not_published': {
      if (cell.reason === 'union_values_disagree') return "Not published. The state's file gives this union more than one figure.";
      if (cell.reason === 'town_without_rate') return "We could not match every town here to the state's table.";
      const zero = cell.schools.filter((s) => isZeroSchool(s, cell)).length;
      return zero > 0 ? `No figure. The state's file counts 0 pupils at ${ofItsSchools(zero, cell)} that year.` : 'Not published';
    }
    case 'not_loaded':
      if (cell.reason === 'no_town_list') return "Not loaded yet. We do not have this district's list of towns.";
      if (cell.reason === 'two_records_one_figure') {
        return "Not loaded yet. We have only part of this district's figure.";
      }
      // The four dashboard rows with no current public file (Course Enrollment, Exclusionary Discipline,
      // Student Characteristics, Staff Information): the state's downloads are from 2021, or missing.
      if (cell.reason === undefined || cell.reason === null) return NO_CURRENT_FILE;
      return 'Not loaded yet';
    case 'withheld': {
      // A union cell has no count of schools hidden: the state hides the union's own figure.
      const k = cell.withheld_schools;
      if (k === undefined || k === 0 || cell.schools.length === 0) return 'Withheld to protect students';
      return `Withheld to protect students. The state hides ${hides} for ${ofItsSchools(k, cell)}.`;
    }
    case 'not_totaled':
      if (cell.reason === 'part_missing') return 'Not totaled. One or more districts have no figure.';
      if (cell.reason === 'mixed_years') return 'Not totaled. The figures are from different years.';
      if (cell.reason === 'rate_only') {
        return 'Not totaled. The state gives a percent here, not counts, so the parts cannot be added up.';
      }
      if (cell.reason === 'union_outside_group') return 'Not totaled. A supervisory union here also has districts in another group.';
      // Not in the brief's table: a plain line for a total with no reason attached.
      return 'Not totaled. We could not add these figures up.';
    case 'cannot_be_totaled': {
      if (cell.reason === 'part_withheld') {
        const k = cell.withheld_schools;
        const n = cell.schools.length;
        // A group of schools says how many are hidden; the union row's group cell lists no schools.
        if (k !== undefined && k > 0 && n > 0) {
          return k === n
            ? `Cannot be totaled. The state hides ${hides} for all of the schools in this group.`
            : `Cannot be totaled. The state hides ${hides} for ${k} of the ${n} schools in this group.`;
        }
        return 'Cannot be totaled. The state hides the figure for one or more supervisory unions.';
      }
      // Not in the brief's table: the spec's "a part is withheld and has no range".
      return 'Cannot be totaled. A part of it is hidden, so we cannot add it up.';
    }
    case 'hidden':
      return '';
    case 'shown_in_union':
      // rowCells never draws this cell: its figure is in its supervisory union's shared cell.
      return 'See its supervisory union';
  }
}

/** The words for a cell of `row`. The page and its tests both call this, so the row's dataset picks the wording in one place. */
export function rowCellText(row: CompareRow, cell: CompareCell): string {
  return cellText(cell, row.unit, row.dataset);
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
      if (cell.state === 'shown_in_union') {
        throw new Error(`compare: row ${row.id}: ${m.name} has its figure in a supervisory union cell that is not on the row`);
      }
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

/** The context the two supervisory-union notes need, for a drawn cell. */
export function unionNoteContext(c: RowCell): NoteContext {
  return {
    label: c.kind === 'shared' ? c.label : c.member.name,
    span: c.span,
    other_groups: c.cell.other_groups ?? [],
  };
}

// ------------------------------------------------------------ sources

/** The years the cells of a row name, sorted, each once. */
function rowYears(row: CompareRow): string[] {
  const all = [...Object.values(row.cells), ...row.shared.map((s) => s.cell), row.group];
  return [...new Set(all.map((c) => c.year).filter((y): y is string => y !== null))].sort();
}

/**
 * The source line in three parts, so the page can link the label to the file it names:
 * `before + link + after` is `rowSourceLine(row)`. `href` is the file in the repository, or
 * null for a marker that is not a file. Null for a row whose cells carry their own sources.
 * A source with an `extract_sha256` (the state test rows) prints its label as text and links
 * "the part we use" to the extract, with the extract's own fingerprint after it.
 */
export function rowSourceParts(
  row: CompareRow,
  repoUrl: string | null = null,
): { before: string; link: string; href: string | null; after: string } | null {
  if (row.source === null) return null;
  const years = rowYears(row).filter((y) => !row.source!.label.includes(y));
  const isFile = !row.source.file.startsWith('(') && row.source.file.length > 0;
  const end = years.length === 0 ? '.' : `, ${joinNames(years)}.`;
  const extract = row.source.extract_sha256;
  if (extract !== undefined) {
    // The file is our extract of the state's full file: the label names the full file and its
    // fingerprint; the link goes to the extract, with its own fingerprint.
    return {
      before: `Source: ${row.source.label}; `,
      link: 'the part we use',
      href: isFile ? githubFileUrl(row.source.file, repoUrl) : null,
      after: `, file fingerprint (sha256) ${extract.slice(0, 12)}…${end}`,
    };
  }
  return {
    before: 'Source: ',
    link: row.source.label,
    href: isFile ? githubFileUrl(row.source.file, repoUrl) : null,
    after: end,
  };
}

/** `Source: <label>, <year>.` for a row that has a source. Null for a row whose cells carry their own. */
export function rowSourceLine(row: CompareRow): string | null {
  const p = rowSourceParts(row);
  return p === null ? null : `${p.before}${p.link}${p.after}`;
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
