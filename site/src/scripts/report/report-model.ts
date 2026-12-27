/**
 * The report model: one list of lines that both exports draw from.
 *
 * The CSV download (one long file, one line per figure, Q2) and the printable
 * report page are both drawn from a `ReportModel`. A page builds the model
 * from its own objects (the combiner's `CombinerResult`, the foundation page's
 * `ModelResult`), so both exports show what the page shows.
 *
 * The rules kept here, all pinned by report-model.test.ts:
 *   - A number reaches an export only when the page's own text shows a number
 *     for that figure (`nodeLine`, Q9). A figure the page shows as "not worked
 *     out" or a dash has an empty value and says why (`whyBlank`); a blank with
 *     no reason throws, so it cannot ship by accident.
 *   - Status words are the export's own (Q8), never the math box's
 *     `STATUS_LABEL`: everyday words, and a figure built on a lower limit says
 *     "lower limit estimate" (Q12).
 *   - Every text field of the CSV goes through `csvText` (Q10).
 */
import { collectParameters, formatValue, type CalcNode, type NodeStatus, type Parameter, type Unit } from '@vt-budget/model';

import { csvDocument, csvNumber, csvText } from '../../lib/csv.ts';
import type { RawParameterSet } from '../foundation-params.ts';

export type ReportPage = 'combiner' | 'foundation_best_guess';

/** The report's sections, in the order the report draws them and the CSV writes them (Q19). */
export const REPORT_SECTIONS = ['about', 'headline', 'town', 'new_formula', 'typed', 'state', 'law', 'leaves_out', 'source'] as const;
export type ReportSection = (typeof REPORT_SECTIONS)[number];

/** Where a box's number came from. */
export type InputOrigin = 'typed' | 'state' | 'estimate' | 'lower_limit' | 'start' | 'federal_lower';

export interface ReportLine {
  section: ReportSection;
  item: string;
  district: string;
  town: string;
  year: number | null;
  /** The figure's digits, no `$` or commas; empty when the page shows no number for it. */
  value: string;
  unit: string;
  status: string;
  from: string;
  whyBlank: string;
  note: string;
  source: string;
  /** The page's own text for the figure (not a CSV column). */
  shown: string;
  /** A town line the printed report shows (not a CSV column). */
  ticked: boolean;
}

export interface ReportModel {
  page: ReportPage;
  title: string;
  /** The day the report was made, `YYYY-MM-DD` on the reader's calendar. */
  madeOn: string;
  fiscalYear: number | null;
  /** The tax year's status in words (`yearStatusWords`). */
  yearStatus: string;
  /** The new formula's rules in words; null when the page did not use them. */
  foundationStatus: string | null;
  /** The data build's date, `YYYY-MM-DD`. */
  dataBuilt: string;
  /** Said when the year's status changed since the link was made (Q23); null otherwise. */
  statusNote: string | null;
  /** The districts combined (the combiner) or the district loaded (the foundation page), by name. */
  picked: string[];
  /** "Showing N of M towns" when the report leaves some towns out; null when it shows all. */
  shownTowns: string | null;
  /** The link that reopens the page with these choices. */
  link: string;
  lines: ReportLine[];
}

/** The CSV's 12 columns, in order (Q2). */
export const REPORT_CSV_COLUMNS = ['section', 'item', 'district', 'town', 'year', 'value', 'unit', 'status', 'from', 'why_blank', 'note', 'source'] as const;

export const UNIT_WORDS: Record<Unit, string> = {
  usd: 'dollars',
  usd_per_pupil: 'dollars per student',
  rate_per_100: 'dollars for each $100 of home value',
  pupils: 'students',
  fte: 'full-time students',
  persons_per_square_mile: 'people per square mile',
  ratio: 'ratio',
  multiplier: 'multiplier',
  count: 'count',
  years: 'years',
  miles: 'miles',
  minutes: 'minutes',
  none: '',
};

/** The exports' own status words (Q8). The math box's STATUS_LABEL is not used here. */
export const REPORT_STATUS_WORDS: Record<NodeStatus, string> = {
  ok: 'worked out',
  estimated: 'estimate',
  contingent: 'not law yet',
  unverified: 'blocked: not checked yet',
  missing_input: 'blocked: not published',
  undetermined: 'blocked: the State has not decided',
  not_computable: 'blocked: cannot be worked out from public data',
};

/** A figure built on a lower limit (Q12). */
export const LOWER_LIMIT_WORDS = 'lower limit estimate';

/** The new formula card's two blocked states. */
export const CARD_BLOCKED_WORDS = {
  unverified: 'blocked: not checked yet',
  no_series: 'blocked: price data missing',
} as const;

export const FROM_WORDS: Record<InputOrigin, string> = {
  typed: 'typed in (by you, or in the link)',
  state: 'State figure',
  estimate: "estimate from the State's counts",
  lower_limit: "lower limit estimate from the State's counts",
  start: 'where the page starts',
  federal_lower: 'at least, from the federal count of students with disabilities (hidden small counts taken as 1)',
};

/** A node's status in the exports' words: "lower limit estimate" when it rests on a lower limit. */
export function reportStatusWord(node: CalcNode): string {
  if (node.status === 'estimated' && node.blockers.some((b) => b.kind === 'lower_limit_input')) return LOWER_LIMIT_WORDS;
  return REPORT_STATUS_WORDS[node.status];
}

/** True when the page's text for a figure shows a number: it holds a digit, or says "no change". */
export function showsNumber(shown: string): boolean {
  return /\d/.test(shown) || shown.trim() === 'no change';
}

type LinePlace = Pick<ReportLine, 'section' | 'item' | 'district' | 'town' | 'year' | 'source'>;

/**
 * A figure's line. Its value is written only when the page shows a number for
 * it (Q9); a blank value must say why, or this throws.
 */
export function nodeLine(at: LinePlace, node: CalcNode, shown: string, whyBlank: string, note = ''): ReportLine {
  const value = showsNumber(shown) ? csvNumber(node.value, node.unit) : '';
  if (value === '' && whyBlank.trim() === '') {
    throw new Error(`Report line "${at.item}" is blank with no reason`);
  }
  return {
    ...at,
    value,
    unit: UNIT_WORDS[node.unit],
    status: reportStatusWord(node),
    from: '',
    whyBlank: value === '' ? whyBlank : '',
    note,
    shown,
    ticked: false,
  };
}

/** A line of words with no figure: the words go in `note`. */
export function textLine(at: LinePlace, words: string): ReportLine {
  return { ...at, value: '', unit: '', status: '', from: '', whyBlank: '', note: words, shown: words, ticked: false };
}

/** A box's line: its text as the page holds it, where it came from, and why it is blank when it is. */
export function boxLine(at: LinePlace, text: string, unit: Unit | null, origin: InputOrigin | null, whyBlank: string): ReportLine {
  const trimmed = text.trim();
  const numeric = trimmed !== '' && Number.isFinite(Number(trimmed));
  return {
    ...at,
    value: numeric ? trimmed : '',
    unit: numeric && unit !== null ? UNIT_WORDS[unit] : '',
    status: '',
    from: origin === null ? '' : FROM_WORDS[origin],
    whyBlank: trimmed === '' ? whyBlank : '',
    note: numeric ? '' : trimmed,
    shown: numeric && unit !== null ? formatValue(Number(trimmed), unit) : trimmed,
    ticked: false,
  };
}

/** One line per law number the figures rest on, by key, with the statute it comes from. */
export function lawLines(roots: readonly CalcNode[]): ReportLine[] {
  const byKey = new Map<string, Parameter>();
  for (const root of roots) for (const p of collectParameters(root)) byKey.set(p.key, p);
  return [...byKey.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((p) => {
      const checked = p.citation.verified ? `checked by a person${p.citation.verified_date ? ` on ${p.citation.verified_date}` : ''}` : 'not checked yet';
      const status = p.contingent ? `${checked}; not law yet` : checked;
      const at = { section: 'law' as const, item: p.description, district: '', town: '', year: null, source: p.citation.statute };
      if (typeof p.value === 'number' && Number.isFinite(p.value)) {
        const unit = (p.unit in UNIT_WORDS ? p.unit : 'none') as Unit;
        return { ...at, value: csvNumber(p.value, unit), unit: UNIT_WORDS[unit], status, from: '', whyBlank: '', note: '', shown: formatValue(p.value, unit), ticked: false };
      }
      const words = typeof p.value === 'boolean' ? (p.value ? 'yes' : 'no') : typeof p.value === 'string' ? p.value : '';
      return { ...at, value: '', unit: '', status, from: '', whyBlank: words === '' ? 'the law has no number for this yet' : '', note: words, shown: words, ticked: false };
    });
}

/** The year's status in words: how many numbers are not checked, checked, or estimates. */
export function yearStatusWords(set: Pick<RawParameterSet, 'status' | 'unverified_count'>): string {
  const n = set.unverified_count ?? 0;
  if (n > 0) return `${n} number${n === 1 ? '' : 's'} not checked yet`;
  return set.status === 'verified' ? 'checked against the law by a person' : 'estimates, not law yet';
}

/** A short token for the year's status, carried in a report link: `u<N>`, `v` or `d`. */
export function statusToken(set: Pick<RawParameterSet, 'status' | 'unverified_count'>): string {
  const n = set.unverified_count ?? 0;
  if (n > 0) return `u${n}`;
  return set.status === 'verified' ? 'v' : 'd';
}

/** A token's status in words; null for a token this page does not know. */
function tokenWords(token: string): string | null {
  if (token === 'v') return yearStatusWords({ status: 'verified', unverified_count: 0 });
  if (token === 'd') return yearStatusWords({ status: 'draft', unverified_count: 0 });
  const m = /^u([1-9]\d{0,3})$/.exec(token);
  return m === null ? null : yearStatusWords({ status: 'draft', unverified_count: Number(m[1]) });
}

/**
 * The sentence for a link made under another status of the year (Q23); null
 * when the link carries no token, an unknown one, or the same status.
 */
export function statusChange(
  linkToken: string | null,
  set: Pick<RawParameterSet, 'status' | 'unverified_count' | 'fiscal_year'>,
): string | null {
  if (linkToken === null || linkToken === statusToken(set)) return null;
  const old = tokenWords(linkToken);
  if (old === null) return null;
  return (
    `This link was made when the FY${set.fiscal_year} numbers were “${old}”. ` +
    `They are now “${yearStatusWords(set)}”. These numbers were worked out on today's data.`
  );
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** The day on the reader's own calendar, `YYYY-MM-DD`. */
export function localDate(now: Date): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The day in words: "December 19, 2026". */
export function madeOnText(now: Date): string {
  return `${MONTHS[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}`;
}

/** A `YYYY-MM-DD` day in words; the text as it is when it is not such a day. */
export function dayWords(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m === null ? iso : madeOnText(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** The CSV's file name: `combiner-fy2026-2026-12-19.csv`, `foundation-best-guess-example-2026-12-19.csv`. */
export function reportFilename(page: ReportPage, fiscalYear: number | null, madeOn: string): string {
  const name = page === 'combiner' ? 'combiner' : 'foundation-best-guess';
  return `${name}-${fiscalYear === null ? 'example' : `fy${fiscalYear}`}-${madeOn}.csv`;
}

/** The CSV file: the lines in section order (stable), every text field guarded, with a byte order mark. */
export function reportCsv(model: ReportModel): string {
  const order = (s: ReportSection): number => REPORT_SECTIONS.indexOf(s);
  const lines = model.lines.map((line, i) => ({ line, i })).sort((a, b) => order(a.line.section) - order(b.line.section) || a.i - b.i);
  const rows = lines.map(({ line }) => [
    csvText(line.section),
    csvText(line.item),
    csvText(line.district),
    csvText(line.town),
    line.year === null ? '' : String(line.year),
    line.value,
    csvText(line.unit),
    csvText(line.status),
    csvText(line.from),
    csvText(line.whyBlank),
    csvText(line.note),
    csvText(line.source),
  ]);
  return csvDocument(REPORT_CSV_COLUMNS, rows);
}
