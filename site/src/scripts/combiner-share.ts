/**
 * Combiner choices <-> URL, for the combiner page's shareable links.
 *
 * Same design rules as share-link.ts (Funding & Taxes' links), all enforced by
 * combiner-share.test.ts:
 *   - Only non-empty values are encoded. A blank field is left out of the URL, so
 *     a shared link never asserts a value the sharer did not enter.
 *   - Unknown params are ignored on decode (tracking params, hand edits, params
 *     from a later version).
 *   - Nothing here throws on a bad link. A district slug the build does not know
 *     comes back in `unknown`, and a year the page cannot run comes back in
 *     `ignoredYear`, so the page can say so in plain words.
 *
 * It touches no DOM; combiner-tool.ts reads the form into a CombinerShareState
 * and writes a decoded one back.
 */

import { COPY } from './combiner-lower-limit.ts';
import { rowNumbers, rowParam } from './small-school-rows.ts';
import { openingStep } from './wizard/state.ts';
import { initialTicks, type PickerTown } from './wizard/town-picker.ts';

/** Everything a combiner link can carry. Every value but the year is the form's raw text. */
export interface CombinerShareState {
  year: number;
  /** District slugs (ud/... or town/...), in the order the visitor added them. */
  districts: string[];
  factor: string;
  act84: string;
  density: string;
  statePlaced: string;
  poverty: string;
  el: string;
  school: string;
  enrollment: string;
  /** The slug of the member district the small school belongs to. */
  schoolIn: string;
  /**
   * Small-school rows 2..10 (row 1 is `school`, `enrollment`, `schoolIn`), each the form's raw text, in
   * row order, only rows with some text. Optional and set only when the link carries one, so a link from
   * before the rows decodes to exactly the object it always did.
   */
  extraSchools?: ReadonlyArray<CombinerExtraSchool>;
  /**
   * The small-school rows (1..10) whose enrollment came from a ticked suggestion: the State's October 1
   * counts, an estimate. Linked as row numbers (`school_est=1,3`) beside the numbers themselves. Optional
   * and set only when the link carries one, so an older link decodes to exactly the object it always did.
   */
  schoolEstimates?: number[];
  avg: string;
  /**
   * The poverty / English-learner box held the page's own estimate from the
   * State's town-level counts. Linked as a flag, not a number: an opened link
   * refills from current data and never asserts a figure the sharer typed.
   */
  povertyEstimate: boolean;
  elEstimate: boolean;
  /**
   * The new formula step's three boxes (statewide rate, yield, FY2025 spending). Optional: a link
   * from before them decodes exactly as it always did, without these keys, and they read as blank.
   */
  frate?: string;
  fyield?: string;
  fy2025?: string;
  /**
   * The Start switch: use the lowest count the State’s published numbers allow. Optional and set
   * only when on, so a link from before it decodes to exactly the object it always did.
   */
  lowerLimits?: boolean;
  /**
   * The new formula step runs on our projection of students, not today's counts. Optional and set only
   * when on, for the same reason.
   */
  projected?: true;
  /**
   * The ticked towns on the Result step (full slugs, `town/…`), in result order. Optional and set
   * only when the link carries `t`, so a link from before it decodes to exactly the object it always
   * did, and shows every town.
   */
  towns?: string[];
}

/** One small-school row after row 1: its number (2..10) and its three boxes' raw text. */
export interface CombinerExtraSchool {
  row: number;
  school: string;
  enrollment: string;
  schoolIn: string;
}

/** The shape the brief names, plus the optional pooled inputs. */
export type CombinerShareInput = Pick<CombinerShareState, 'year' | 'districts' | 'factor' | 'act84' | 'density'> &
  Partial<Omit<CombinerShareState, 'year' | 'districts' | 'factor' | 'act84' | 'density'>>;

export interface DecodedCombiner {
  state: CombinerShareState;
  /** Slugs the link named that the build does not know, in link order. */
  unknown: string[];
  /** The link's year, when the page cannot run it; null when it was fine or absent. */
  ignoredYear: string | null;
}

/** The new formula step's boxes: optional in the state, so an old link decodes without them. */
type CompareField = 'frate' | 'fyield' | 'fy2025';

type TextField = Exclude<
  keyof CombinerShareState,
  'year' | 'districts' | 'povertyEstimate' | 'elEstimate' | 'lowerLimits' | 'projected' | 'towns' | 'extraSchools' | 'schoolEstimates' | CompareField
>;

const ESTIMATE_PARAMS = [
  { key: 'povertyEstimate', text: 'poverty', param: 'poverty_est' },
  { key: 'elEstimate', text: 'el', param: 'el_est' },
] as const;

// The order here is the order params appear in the URL, after y and d.
const TEXT_FIELDS: readonly { key: TextField; param: string }[] = [
  { key: 'factor', param: 'factor' },
  { key: 'act84', param: 'act84' },
  { key: 'density', param: 'density' },
  { key: 'statePlaced', param: 'state_placed' },
  { key: 'poverty', param: 'poverty' },
  { key: 'el', param: 'el' },
  { key: 'school', param: 'school' },
  { key: 'enrollment', param: 'enrollment' },
  { key: 'schoolIn', param: 'school_in' },
  { key: 'avg', param: 'avg' },
];

/** A row's three boxes and their params (`school_n`, `enrollment_n`, `school_in_n`; row 1 is TEXT_FIELDS'). */
const ROW_FIELDS = [
  { key: 'school', param: 'school' },
  { key: 'enrollment', param: 'enrollment' },
  { key: 'schoolIn', param: 'school_in' },
] as const;

/** Rows 2..10: in the URL right after row 1's `school_in`, row by row. */
const EXTRA_ROWS: readonly number[] = rowNumbers().slice(1);

const EXTRA_SCHOOL_PARAMS: readonly string[] = EXTRA_ROWS.flatMap((row) => ROW_FIELDS.map((f) => rowParam(f.param, row)));

/** Writes rows 2..10, in row order: the first entry for each row, its non-blank boxes trimmed. Other row numbers are skipped. */
function writeExtraSchools(params: URLSearchParams, rows: ReadonlyArray<CombinerExtraSchool>): void {
  for (const row of EXTRA_ROWS) {
    const entry = rows.find((r) => r.row === row);
    if (entry === undefined) continue;
    for (const { key, param } of ROW_FIELDS) {
      const value = entry[key].trim();
      if (value !== '') params.set(rowParam(param, row), value);
    }
  }
}

/** Rows 2..10 a link carries: each row with a non-blank box, in row order. */
function readExtraSchools(params: URLSearchParams): CombinerExtraSchool[] {
  const rows: CombinerExtraSchool[] = [];
  for (const row of EXTRA_ROWS) {
    const [school, enrollment, schoolIn] = ROW_FIELDS.map(({ param }) => (params.get(rowParam(param, row)) ?? '').trim()) as [
      string,
      string,
      string,
    ];
    if (school !== '' || enrollment !== '' || schoolIn !== '') rows.push({ row, school, enrollment, schoolIn });
  }
  return rows;
}

/** The new formula step's boxes, after the estimate flags in the URL. Each key is its own param. */
const COMPARE_FIELDS: readonly CompareField[] = ['frate', 'fyield', 'fy2025'];

/** The small-school rows whose enrollment came from a ticked suggestion: `school_est=1,3`, right after the other estimate flags. */
const SCHOOL_ESTIMATES_PARAM = 'school_est';

/** The rows to write: each marked row (1..10) whose enrollment box holds a number, once, in row order. */
function schoolEstimateRowsToWrite(s: CombinerShareInput): number[] {
  const rows = new Set(s.schoolEstimates ?? []);
  const enrollmentOf = (row: number): string => (row === 1 ? (s.enrollment ?? '') : ((s.extraSchools ?? []).find((r) => r.row === row)?.enrollment ?? ''));
  return rowNumbers().filter((row) => rows.has(row) && enrollmentOf(row).trim() !== '');
}

/** The rows a link's `school_est` names: whole rows 1..10, once each, in row order. */
function readSchoolEstimates(params: URLSearchParams): number[] {
  const named = new Set((params.get(SCHOOL_ESTIMATES_PARAM) ?? '').split(',').map((part) => part.trim()));
  return rowNumbers().filter((row) => named.has(String(row)));
}

const YEAR_PARAM = 'y';
const DISTRICTS_PARAM = 'd';
/** The ticked towns: slugs without `town/`, comma-joined, in result order. Right after `d`. */
export const TOWNS_PARAM = 't';
const TOWN_PREFIX = 'town/';
/** The lower-limit switch: `lower=1` when on, absent otherwise. After the estimate flags, before the compare fields. */
const LOWER_PARAM = 'lower';
/** Our projection of students: `proj=1` when on, absent otherwise. Before the compare fields, whose step it is on. */
export const PROJECTED_PARAM = 'proj';

/** Every param a combiner link can carry, in URL order. Any other param is not the combiner's. */
const COMBINER_PARAMS: readonly string[] = [
  YEAR_PARAM,
  DISTRICTS_PARAM,
  TOWNS_PARAM,
  ...TEXT_FIELDS.flatMap((f) => (f.param === 'school_in' ? [f.param, ...EXTRA_SCHOOL_PARAMS] : [f.param])),
  ...ESTIMATE_PARAMS.map((e) => e.param),
  SCHOOL_ESTIMATES_PARAM,
  LOWER_PARAM,
  PROJECTED_PARAM,
  ...COMPARE_FIELDS,
];

/** The years the combiner can run. FY2026 is the only year with per-town CLA in the build. */
export const SUPPORTED_YEARS: ReadonlySet<number> = new Set([2026]);

/** Encode the combiner's choices as a query string (no leading '?'). */
export function encodeCombiner(s: CombinerShareInput): string {
  const params = new URLSearchParams();
  params.set(YEAR_PARAM, String(s.year));
  const districts = s.districts.map((d) => d.trim()).filter((d) => d !== '');
  if (districts.length > 0) params.set(DISTRICTS_PARAM, districts.join(','));
  const towns = (s.towns ?? []).map((t) => t.trim().replace(/^town\//, '')).filter((t) => t !== '');
  if (towns.length > 0) params.set(TOWNS_PARAM, towns.join(','));
  for (const { key, param } of TEXT_FIELDS) {
    const value = s[key];
    const write = value !== undefined && value.trim() !== '' && !ESTIMATE_PARAMS.some((e) => e.text === key && s[e.key] === true);
    if (write) params.set(param, value.trim());
    // Rows 2..10 follow row 1's boxes.
    if (key === 'schoolIn') writeExtraSchools(params, s.extraSchools ?? []);
  }
  for (const { key, param } of ESTIMATE_PARAMS) {
    if (s[key] === true) params.set(param, '1');
  }
  const schoolEstimates = schoolEstimateRowsToWrite(s);
  if (schoolEstimates.length > 0) params.set(SCHOOL_ESTIMATES_PARAM, schoolEstimates.join(','));
  if (s.lowerLimits === true) params.set(LOWER_PARAM, '1');
  if (s.projected === true) params.set(PROJECTED_PARAM, '1');
  for (const key of COMPARE_FIELDS) {
    const value = (s[key] ?? '').trim();
    if (value !== '') params.set(key, value);
  }
  return params.toString();
}

/**
 * Decode a query string (with or without '?'). `known` is every district slug in
 * the build; `years` is the set the page can run, and the first is the default.
 */
export function decodeCombiner(
  query: string,
  known: ReadonlySet<string>,
  years: ReadonlySet<number> = SUPPORTED_YEARS,
): DecodedCombiner {
  const params = new URLSearchParams(query);
  const defaultYear = [...years][0] ?? 2026;

  let year = defaultYear;
  let ignoredYear: string | null = null;
  const rawYear = (params.get(YEAR_PARAM) ?? '').trim();
  if (rawYear !== '') {
    const parsed = Number(rawYear);
    if (Number.isInteger(parsed) && years.has(parsed)) year = parsed;
    else ignoredYear = rawYear;
  }

  const districts: string[] = [];
  const unknown: string[] = [];
  for (const raw of (params.get(DISTRICTS_PARAM) ?? '').split(',')) {
    const slug = raw.trim();
    if (slug === '' || districts.includes(slug) || unknown.includes(slug)) continue;
    if (known.has(slug)) districts.push(slug);
    else unknown.push(slug);
  }

  const state: CombinerShareState = {
    year,
    districts,
    factor: '',
    act84: '',
    density: '',
    statePlaced: '',
    poverty: '',
    el: '',
    school: '',
    enrollment: '',
    schoolIn: '',
    avg: '',
    povertyEstimate: params.get('poverty_est')?.trim() === '1',
    elEstimate: params.get('el_est')?.trim() === '1',
  };
  for (const { key, param } of TEXT_FIELDS) {
    const value = (params.get(param) ?? '').trim();
    if (value !== '') state[key] = value;
  }
  // Set only when the link carries a row after row 1: any other link decodes to the same state as before.
  const extraSchools = readExtraSchools(params);
  if (extraSchools.length > 0) state.extraSchools = extraSchools;
  // Set only when the link marks a row's enrollment as the State's estimate: any other link decodes as before.
  const schoolEstimates = readSchoolEstimates(params);
  if (schoolEstimates.length > 0) state.schoolEstimates = schoolEstimates;
  // Set only when the link says lower=1: any other link decodes to the same state as before.
  if (params.get(LOWER_PARAM)?.trim() === '1') state.lowerLimits = true;
  if (params.get(PROJECTED_PARAM)?.trim() === '1') state.projected = true;
  for (const key of COMPARE_FIELDS) {
    const value = (params.get(key) ?? '').trim();
    if (value !== '') state[key] = value;
  }
  // Set only when the link names at least one town: any other link decodes to the same state as before.
  const towns: string[] = [];
  for (const raw of (params.get(TOWNS_PARAM) ?? '').split(',')) {
    const slug = `${TOWN_PREFIX}${raw.trim()}`;
    if (raw.trim() !== '' && !towns.includes(slug)) towns.push(slug);
  }
  if (towns.length > 0) state.towns = towns;
  return { state, unknown, ignoredYear };
}

/**
 * The ticked towns a link carries: undefined while every town that can be shown is ticked (the
 * page's default view, so that link is the same as before), else the ticked ones in list order.
 */
export function linkTowns(ticks: ReadonlySet<string>, towns: readonly PickerTown[]): string[] | undefined {
  const all = initialTicks(towns);
  const ticked = towns.filter((t) => all.has(t.slug) && ticks.has(t.slug)).map((t) => t.slug);
  return ticked.length === all.size ? undefined : ticked;
}

/**
 * The ticks a link opens with: every town that can be shown when it carries none (an old link),
 * else the linked towns that can be ticked; every town again when none of them can.
 */
export function linkTicks(linked: readonly string[] | undefined, towns: readonly PickerTown[]): Set<string> {
  const all = initialTicks(towns);
  if (linked === undefined) return all;
  const ticks = new Set(linked.filter((slug) => all.has(slug)));
  return ticks.size > 0 ? ticks : all;
}

/** A notice the page shows about a link: a title, a lead sentence, and a list. */
export interface LinkNote {
  title: string;
  lead: string;
  items: string[];
}

/** Each figure a link can fill, how to say it, and the value the page starts from (the Act 84 start depends on the picks, so it is passed in). */
const LINK_FIGURES: readonly { key: TextField; name: string; unit?: string; start?: number }[] = [
  { key: 'factor', name: 'Spending factor', start: 1 },
  { key: 'act84', name: 'Pooled Act 84 decrease', unit: 'dollars per $100' },
  { key: 'density', name: 'Population density', unit: 'people per square mile' },
  { key: 'statePlaced', name: 'State-placed students' },
  { key: 'poverty', name: 'Students from lower-income homes' },
  { key: 'el', name: 'English learners' },
  { key: 'enrollment', name: 'A small school’s average enrollment' },
];

/**
 * A note naming every figure a link filled in that the page would not have
 * filled on its own, so the visitor knows those numbers came from whoever made
 * the link (a line says when one was filled from the State's counts, as an
 * estimate; the lead points at those lines). A spending factor of 1 and an Act 84
 * decrease equal to `act84Start` (the picks' largest decrease, Act 84 Sec.
 * 3(g)(1); 0 when not given) are where the page starts, so they are not listed.
 * A statewide average equal to the published one is not listed; one that
 * differs is, and says so. Null when the link filled nothing of the kind.
 */
export function linkFigureNote(state: CombinerShareState, publishedAverage: number | null, act84Start = 0): LinkNote | null {
  const items: string[] = [];
  /** A marked school's enrollment: the State's October 1 counts, ticked on the page; said as an estimate. */
  const estimated = new Set(state.schoolEstimates ?? []);
  const fromState = (row: number): string => (estimated.has(row) ? ', filled from the State’s October 1 counts as an estimate' : '');
  for (const { key, name, unit, start } of LINK_FIGURES) {
    const value = state[key].trim();
    if (value === '') continue;
    if (key === 'poverty' && state.povertyEstimate) continue;
    if (key === 'el' && state.elEstimate) continue;
    const startHere = key === 'act84' ? act84Start : start;
    if (startHere !== undefined && Number(value) === startHere) continue;
    items.push(`${name}: ${clip(value)}${unit ? ` ${unit}` : ''}${key === 'enrollment' ? fromState(1) : ''}.`);
  }
  if (state.povertyEstimate) {
    items.push('Students from lower-income homes: filled from the State’s town-level counts as an estimate.');
  }
  if (state.elEstimate) {
    items.push('English learners: filled from the State’s town-level counts as an estimate.');
  }
  const school = state.school.trim();
  if (school !== '') items.push(`A small school: ${clip(school)}.`);
  for (const row of [...(state.extraSchools ?? [])].sort((a, b) => a.row - b.row)) {
    const name = row.school.trim();
    const enrollment = row.enrollment.trim();
    if (name !== '') items.push(`Small school ${row.row}: ${clip(name)}.`);
    if (enrollment !== '') items.push(`Small school ${row.row}’s average enrollment: ${clip(enrollment)}${fromState(row.row)}.`);
  }
  const avg = state.avg.trim();
  if (avg !== '') {
    const said = Number.isFinite(Number(avg)) ? dollars(Number(avg)) : clip(avg);
    if (publishedAverage === null) {
      items.push(`Statewide average spending per weighted student: ${said}.`);
    } else if (Number(avg) !== publishedAverage) {
      items.push(
        `Statewide average spending per weighted student: ${said}. This is not the State’s ` +
          `published figure, which is ${dollars(publishedAverage)}.`,
      );
    }
  }
  if (state.lowerLimits === true) items.push(COPY.linkNote);
  if (items.length === 0) return null;
  return {
    title: 'This link filled in some figures',
    lead:
      'Whoever made the link chose these. Each one came from that person, unless its line says it was filled from the State’s counts. ' +
      'All of them are estimates, and the result depends heavily on them. Check them, or change them, before you rely on the result.',
    items,
  };
}

const MAX_NAMED = 3;
const MAX_NAME_LENGTH = 40;

function clip(text: string): string {
  return text.length <= MAX_NAME_LENGTH ? text : `${text.slice(0, MAX_NAME_LENGTH - 1)}…`;
}

function dollars(n: number): string {
  return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

/**
 * A note for the district slugs a link named that this page does not know: a
 * count, then at most three of them, each cut short, so a long or hand-made
 * link cannot fill the page. Null when there are none.
 */
export function unknownDistrictNote(unknown: readonly string[]): LinkNote | null {
  if (unknown.length === 0) return null;
  const n = unknown.length;
  const named = unknown.slice(0, MAX_NAMED).map(clip);
  const more = n - named.length;
  return {
    title:
      n === 1
        ? 'This link names a district this page does not know. It was left out.'
        : `This link names ${n} districts this page does not know. They were left out.`,
    lead: more > 0 ? `The first ${named.length} are below, and ${more} more ${more === 1 ? 'is' : 'are'} not shown.` : '',
    items: named,
  };
}

/** A full shareable URL from a base (origin + pathname). */
export function shareCombinerUrl(base: string, s: CombinerShareInput): string {
  const query = encodeCombiner(s);
  return query === '' ? base : `${base}?${query}`;
}

/**
 * The combiner's own params that a query string fills (a non-blank value), in link order: what
 * `openingStep` counts as the fields a link carries. A tracking param (`utm_source`) or a blank
 * one (`d=`) is not counted, so such a link opens at Start.
 */
export function combinerLinkFields(search: string): string[] {
  const params = new URLSearchParams(search);
  return COMBINER_PARAMS.filter((param) => (params.get(param) ?? '').trim() !== '');
}

/**
 * The 0-based step a combiner link opens at, before the two-district check (`clampOpeningStep`):
 * `openingStep` with the combiner's params. The year (`y`) alone opens at Start; only the new
 * formula step's boxes open at that step; any other field opens at Result; `#step-N` wins.
 */
export function combinerOpeningStep(search: string, hash: string, stepIds: readonly string[]): number {
  return openingStep(search, hash, stepIds, {
    fieldsOf: combinerLinkFields,
    modeField: YEAR_PARAM,
    resultId: 'result',
    compareId: 'compare',
    compareBoxes: [PROJECTED_PARAM, ...COMPARE_FIELDS],
  });
}
