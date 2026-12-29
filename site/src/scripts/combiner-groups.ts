/**
 * The first three wizard steps' pure view logic (Start, Your districts, Check
 * your group): which study groups can run and in what order, the supervisory
 * unions and districts the pickers list, and the summary of a picked group.
 * No DOM. Readiness, names, reasons and student counts come from
 * combiner-view.ts; nothing here recomputes them.
 */

import { AOE_COUNT_SOURCE, admScale, blockedReason, isListed, isUsable, leftOutOf, nameOf, readyPicks } from './combiner-view.ts';
import type { CombinerData, CountMode, LeftOutDistrict } from './combiner-view.ts';
import { COPY, checkLine } from './combiner-lower-limit.ts';
import { COMBINER_SCHOOL_ROW_BOXES } from './combiner-steps.ts';

/** A study group can run when two or more of its districts can be combined. */
const MIN_READY = 2;

/** How many member names a group row spells out before "and N more". */
const NAMES_SHOWN = 3;

const NO_SU = 'Not in a supervisory union';

export interface GroupRow {
  number: number;
  name: string;
  total: number;
  ready: number;
  /** How many of the `ready` districts run only because the count mode is on. Absent when 0 (always so in the published mode). */
  lower?: number;
  canRun: boolean;
  /** The first three member names, then " and N more". */
  names: string;
  memberSlugs: string[];
}

export interface SuRow {
  slug: string;
  name: string;
  districts: string[];
  total: number;
  ready: number;
  /** How many of the `ready` districts run only because the count mode is on. Absent when 0 (always so in the published mode). */
  lower?: number;
}

export interface DistrictRow {
  slug: string;
  name: string;
  suName: string;
  towns: number;
  ready: boolean;
  /** Why it cannot be combined; null when it can. */
  reason: string | null;
  /** True when the mode is on and the district runs only because of it. */
  lowerLimit: boolean;
  /** True when the mode is off and the district could run with it on. */
  canUseLower: boolean;
}

export interface CheckSummary {
  ready: string[];
  leftOut: LeftOutDistrict[];
  /** Distinct towns of the ready districts. */
  towns: number;
  /** Each ready district's published student count, for the page's year. */
  students: { slug: string; name: string; count: number | null }[];
  pooledStudents: number | null;
  /** One labelled line per ready district that runs on lowest counts. Absent when there are none (always so in the published mode). */
  lowerLimit?: ReadonlyArray<{ slug: string; name: string; line: string }>;
}

/** The districts that can be combined come first (member order), then the rest, so the card names districts a visitor can use. */
function namesLine(members: readonly string[], data: CombinerData, mode: CountMode): string {
  const usable = new Set(readyPicks(members, data, mode));
  const slugs = [...members.filter((s) => usable.has(s)), ...members.filter((s) => !usable.has(s))];
  const shown = slugs.slice(0, NAMES_SHOWN).map((s) => nameOf(s, data)).join(', ');
  const more = slugs.length - NAMES_SHOWN;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

/** `{ lower: n }` when n is above 0, else `{}`: with the switch off a row is exactly what it was. */
function lowerKey(n: number): { lower?: number } {
  return n > 0 ? { lower: n } : {};
}

/** How many of the slugs run only because the mode is on: usable in the mode, not in the published mode. */
function lowerCount(slugs: readonly string[], data: CombinerData, mode: CountMode): number {
  if (mode === 'published') return 0;
  return slugs.filter((s) => isUsable(data.districts[s], mode, data) && !isUsable(data.districts[s], 'published', data)).length;
}

/** How many listed districts the mode cannot use (the picker's "show blocked" list, and the count above it). */
export function blockedCount(data: CombinerData, mode: CountMode = 'published'): number {
  return Object.values(data.districts).filter((d) => isListed(d.entity, data) && !isUsable(d, mode, data)).length;
}

/**
 * The study groups, in the order the Start step lists them: groups that can run
 * first, then by the share of members that are ready (high to low), then by the
 * State's number. Shares are compared by cross-multiplying, so ties are exact.
 */
export function groupRows(data: CombinerData, mode: CountMode = 'published'): GroupRow[] {
  const rows = data.groupings.map((g): GroupRow => {
    const ready = readyPicks(g.members, data, mode).length;
    return {
      number: g.number,
      name: g.name,
      total: g.members.length,
      ready,
      ...lowerKey(lowerCount(g.members, data, mode)),
      canRun: ready >= MIN_READY,
      names: namesLine(g.members, data, mode),
      memberSlugs: [...g.members],
    };
  });
  return rows.sort(
    (a, b) =>
      Number(b.canRun) - Number(a.canRun) ||
      b.ready * a.total - a.ready * b.total ||
      a.number - b.number,
  );
}

/** Why a study group can't run, in one sentence; null when it can. */
export function cantRunText(row: GroupRow): string | null {
  if (row.canRun) return null;
  const has = row.ready === 0 ? 'none' : row.ready === 1 ? 'one' : String(row.ready);
  return `Needs two or more districts that can be combined. This group has ${has}.`;
}

/**
 * Why "Use these" can't start from a supervisory union, in one sentence: only when none of its
 * districts can be combined. One is a fine start (step 2 asks for a second); null otherwise.
 */
export function suCantRunText(row: SuRow): string | null {
  return row.ready > 0 ? null : 'None of these districts can be combined yet.';
}

/**
 * What a Start card resets. "I'll pick them myself" starts with no picks and an empty district
 * search, so an earlier search does not leave step 2's list filtered. The study-group and union
 * cards reset nothing: their "Use" buttons set the picks (and clear the search) when pressed.
 */
export function startReset(choice: string | undefined): { picks: string[]; search: string } | null {
  return choice === 'own' ? { picks: [], search: '' } : null;
}

function matches(query: string, ...texts: string[]): boolean {
  const q = query.trim().toLowerCase();
  return q === '' || texts.some((t) => t.toLowerCase().includes(q));
}

/**
 * The supervisory unions whose name contains the query, by name, each with its listed districts
 * only (a not-listed place is not a district a visitor can pick). A union with none is left out.
 */
export function suRows(data: CombinerData, query: string, mode: CountMode = 'published'): SuRow[] {
  return Object.entries(data.sus)
    .filter(([, su]) => matches(query, su.label))
    .map(([slug, su]) => {
      const districts = su.districts.filter((s) => isListed(s, data));
      return {
        slug,
        name: su.label,
        districts,
        total: districts.length,
        ready: readyPicks(districts, data, mode).length,
        ...lowerKey(lowerCount(districts, data, mode)),
      };
    })
    .filter((row) => row.total > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The districts the picker lists, by name. The query matches a district's name
 * or its supervisory union's. Districts that cannot be combined appear only
 * when `showBlocked` is on, each with its reason. With `mode` 'lower_limits' a
 * district that runs only on lowest counts is listed as ready and tagged
 * (`lowerLimit`); in the published mode it is blocked and `canUseLower` says
 * the switch would let it run.
 */
export function districtRows(
  data: CombinerData,
  opts: { query: string; showBlocked: boolean; mode?: CountMode },
): DistrictRow[] {
  const mode = opts.mode ?? 'published';
  return Object.entries(data.districts)
    .filter(([slug]) => isListed(slug, data))
    .map(([slug, d]): DistrictRow & { search: string } => {
      const su = d.su ? data.sus[d.su]?.label : undefined;
      const name = nameOf(slug, data);
      const ready = isUsable(d, mode, data);
      const needsSwitch = d.blockers.length > 0 && d.lower_limit_ok === true;
      return {
        slug,
        name,
        suName: su ?? NO_SU,
        towns: d.towns.length,
        ready,
        reason: ready ? null : blockedReason(d, mode),
        lowerLimit: mode === 'lower_limits' && ready && needsSwitch,
        canUseLower: mode === 'published' && needsSwitch,
        search: `${name} ${su ?? ''}`,
      };
    })
    .filter((r) => (r.ready || opts.showBlocked) && matches(opts.query, r.search))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ search: _search, ...row }) => row);
}

/** What the Check step shows for the picks: who runs, who is left out and why, towns, student counts. */
export function checkSummary(pickedSlugs: string[], data: CombinerData, mode: CountMode = 'published'): CheckSummary {
  // A repeated slug counts once (first occurrence wins), so it cannot double the pool or the towns.
  const picked = [...new Set(pickedSlugs)];
  const ready = readyPicks(picked, data, mode);
  const towns = new Set(ready.flatMap((slug) => data.districts[slug]?.towns ?? []));
  const lines = lowerLimitLines(ready, data, mode);
  return {
    ready,
    leftOut: leftOutOf(picked, data, mode),
    towns: towns.size,
    students: ready.map((slug) => ({
      slug,
      name: nameOf(slug, data),
      count: admScale([slug], data, mode)?.students ?? null,
    })),
    pooledStudents: admScale(ready, data, mode)?.students ?? null,
    ...(lines.length > 0 ? { lowerLimit: lines } : {}),
  };
}

/** The Check lines for lower-limit picks (none in published). A pick whose checkLine is null is skipped on purpose: line count is not pick count. */
function lowerLimitLines(ready: readonly string[], data: CombinerData, mode: CountMode): NonNullable<CheckSummary['lowerLimit']> {
  if (mode === 'published') return [];
  return ready.flatMap((slug) => {
    const d = data.districts[slug];
    const line = d === undefined ? null : checkLine(d, data);
    return line === null ? [] : [{ slug, name: nameOf(slug, data), line }];
  });
}

// --- Steps 1 to 3: the island's decisions and words -------------------------

/** How many rows a search list draws before "N more: keep typing", so a 120-row list stays light on a phone. */
export const LIST_LIMIT = 50;

/** The Check step's fold under the left-out list (the spec's words). */
export const MEANING_TEXT =
  'The tool counts students by grade group. For these districts the State left some of the counts out. ' +
  'We do not guess them. When the State publishes them, these districts can join.';

const NEED_TWO = 'Pick at least two districts that can be combined.';

/** "1 district" / "3 districts". */
function count(n: number, singular: string, plural = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/** Step 2's Next gate: true once the picks hold two or more districts that can be combined. */
export function canLeaveDistricts(picked: readonly string[], data: CombinerData, mode: CountMode = 'published'): boolean {
  return readyPicks([...new Set(picked)], data, mode).length >= MIN_READY;
}

/**
 * The step a link opens at, after the two-district check: a link that would open past step 2
 * (0-based index above 1) while fewer than two picks can be combined opens at step 2 instead,
 * where the visitor can add them. Start and step 2 stay as they are.
 */
export function clampOpeningStep(
  index: number,
  picked: readonly string[],
  data: CombinerData,
  mode: CountMode = 'published',
): number {
  return index > 1 && !canLeaveDistricts(picked, data, mode) ? 1 : index;
}

/** The line beside Next: the gate's reason after a move it stopped, and nothing otherwise. */
export function nextNote(blocked: boolean): string {
  return blocked ? NEED_TWO : '';
}

/**
 * Add / Take out: a picked district comes out (even one that can't be combined, which a group or a
 * link can carry in); an unpicked one goes on the end only if it can be combined. Returns a new list.
 */
export function togglePick(picked: readonly string[], slug: string, data: CombinerData, mode: CountMode = 'published'): string[] {
  if (picked.includes(slug)) return picked.filter((s) => s !== slug);
  return readyPicks([slug], data, mode).length > 0 ? [...picked, slug] : [...picked];
}

/** The rows a list draws, and how many it leaves for the visitor to reach by typing. */
export function firstRows<T>(rows: readonly T[], limit = LIST_LIMIT): { shown: T[]; more: number } {
  return { shown: rows.slice(0, limit), more: Math.max(0, rows.length - limit) };
}

/** The line under a capped list; null when nothing is left out. */
export function moreText(more: number): string | null {
  return more > 0 ? `${more} more: keep typing to narrow the list.` : null;
}

/** The live line above a search list: "53 districts match." */
export function matchText(n: number, noun: 'district' | 'supervisory union'): string {
  if (n === 0) return `No ${noun}s match.`;
  return `${count(n, noun)} ${n === 1 ? 'matches' : 'match'}.`;
}

/** A group or union row's count: "3 of 8 can run", or with the mode "3 of 8 can run, 2 with lowest counts". */
export function readyCountText(row: { ready: number; total: number; lower?: number }): string {
  const lower = row.lower ?? 0;
  if (lower > 0) return COPY.startCount({ ready: row.ready, total: row.total, lower });
  return `${row.ready} of ${row.total} can run`;
}

/**
 * The meter's spoken name, so the meter never says anything by colour alone. `ready` already
 * counts the districts the mode adds, so the words do not change with the mode.
 */
export function meterLabel(row: { ready: number; total: number; lower?: number }): string {
  return `${row.ready} of ${count(row.total, 'district')} can be combined`;
}

/**
 * A district row's small print: "Able Supervisory Union, 2 towns", then why it can't be combined,
 * if so, then (with the switch off) that its lowest counts could be used, if so.
 */
export function districtNotes(row: Pick<DistrictRow, 'suName' | 'towns' | 'reason'> & { canUseLower?: boolean }): string[] {
  const where = `${row.suName}, ${count(row.towns, 'town')}`;
  if (row.reason === null) return [where];
  const notes = [where, `Can’t be combined yet. ${row.reason}`];
  return row.canUseLower === true ? [...notes, COPY.pickerHint] : notes;
}

/** The tray's live line: the group's size, and the ask for two while the group can't run. */
export function trayNote(summary: CheckSummary): string {
  const n = summary.ready.length;
  if (n === 0) return `None yet. ${NEED_TWO}`;
  const size = `Your group has ${count(n, 'district')} and ${count(summary.towns, 'town')}.`;
  return n >= MIN_READY ? size : `${size} ${NEED_TWO}`;
}

/** Under the tray: the picks it does not list (they can't be combined); null when there are none. */
export function trayLeftOutText(summary: CheckSummary): string | null {
  const n = summary.leftOut.length;
  return n > 0 ? `${n} of your picks can’t be combined yet. The next step says why.` : null;
}

/** The Check step's headline: "3 districts, 5 towns". */
export function groupSizeText(summary: CheckSummary): string {
  return `${count(summary.ready.length, 'district')}, ${count(summary.towns, 'town')}`;
}

/** One district's student count, rounded: "1,200 students". */
export function studentsText(n: number | null): string {
  if (n === null) return 'no student count on file';
  const rounded = Math.round(n);
  return `${rounded.toLocaleString('en-US')} ${rounded === 1 ? 'student' : 'students'}`;
}

/** "Pooled: 1,300 students"; null when no district that can be combined has a count. With a lowest count in the pick it is a floor: "Pooled: at least 1,300 students". */
export function pooledText(summary: CheckSummary): string | null {
  if (summary.pooledStudents === null) return null;
  const floor = (summary.lowerLimit ?? []).length > 0 ? 'at least ' : '';
  return `Pooled: ${floor}${studentsText(summary.pooledStudents)}`;
}

/** One ready district's students on Check: "1,200 students", or "at least 1,200 students" when its count is a lowest count. */
export function studentsLine(summary: CheckSummary, slug: string): string {
  const s = summary.students.find((x) => x.slug === slug);
  if (s === undefined || s.count === null) return studentsText(null);
  const floor = (summary.lowerLimit ?? []).some((l) => l.slug === slug) ? 'at least ' : '';
  return `${floor}${studentsText(s.count)}`;
}

/** Which counts the Check step shows, with average daily membership glossed. */
export function studentsNote(year: number, longTerm = false): string {
  if (longTerm) {
    return (
      `Student counts are the State’s long-term counts for FY${year}. Each one is the average daily membership ` +
      '(the number of students who live in a district and are enrolled in school) over two school years, with ' +
      `State-placed students already in it. They come from the Agency of Education (AOE) FY${year} weighting file.`
    );
  }
  return (
    `Student counts are the State’s published average daily membership for FY${year} ` +
    '(the number of students who live in a district and are enrolled in school). The State counts them from the 11th ' +
    'to the 30th day of the school year, with a part-time student counted as part of one.'
  );
}

/** True when every slug is a district with AOE's long-term counts (false for none). */
export function allLongTerm(slugs: readonly string[], data: CombinerData): boolean {
  return slugs.length > 0 && slugs.every((slug) => Boolean(data.districts[slug]?.adm_long_term));
}

/**
 * True when every pick carries AOE's own FY2026 weighted amounts (`aoe_weights`): the page then hides the poverty,
 * English learner and small-school boxes, as it hides the State-placed box (plan 2026-12-19-combiner-rate-today, Q42,
 * Q44). False for no picks.
 */
export function allPublishedWeights(slugs: readonly string[], data: CombinerData): boolean {
  return slugs.length > 0 && slugs.every((slug) => Boolean(data.districts[slug]?.aoe_weights));
}

/**
 * The ids of the boxes the page hides for these picks: the State-placed box when every pick has AOE's long-term counts,
 * and the poverty, English learner and small-school boxes when every pick has AOE's weighted amounts. The engine reads
 * none of them then, so a figure a share link left in one is not the visitor's number.
 */
export function hiddenBoxes(slugs: readonly string[], data: CombinerData): string[] {
  const hidden: string[] = [];
  if (allLongTerm(slugs, data)) hidden.push('combiner-state-placed');
  // Every small-school row hides with the group (rows 2..10 included).
  if (allPublishedWeights(slugs, data)) hidden.push('combiner-poverty', 'combiner-el', ...COMBINER_SCHOOL_ROW_BOXES);
  return hidden;
}

const TOWN_SUMS = 'the State’s counts by town, added up';

/** "A", "A and B", "A, B and C". */
function listed(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * Where the picks' student counts come from (Q35), for the Check step and the town table. Null
 * for no picks.
 */
export function countSourceLine(slugs: readonly string[], data: CombinerData): string | null {
  if (slugs.length === 0) return null;
  const aoe = slugs.filter((slug) => Boolean(data.districts[slug]?.adm_long_term));
  const sums = slugs.filter((slug) => !data.districts[slug]?.adm_long_term);
  if (sums.length === 0) return `Student counts come from the ${AOE_COUNT_SOURCE}.`;
  if (aoe.length === 0) return `Student counts are ${TOWN_SUMS}.`;
  const names = (list: readonly string[]): string => listed(list.map((slug) => nameOf(slug, data)));
  return `Student counts for ${names(aoe)} come from the ${AOE_COUNT_SOURCE}. Student counts for ${names(sums)} are ${TOWN_SUMS}.`;
}

/** The heading over the left-out list. */
export function leftOutHeading(n: number): string {
  return `${count(n, 'district')} ${n === 1 ? 'is' : 'are'} left out:`;
}

/**
 * Whether "What does that mean?" fits: its words are about student counts the State left out,
 * so it shows only when some district is left out for its counts (blockedReason's two count
 * reasons), not for a missing spending figure or a district the data does not know.
 */
export function countsLeftOut(leftOut: readonly LeftOutDistrict[]): boolean {
  return leftOut.some((d) => d.reason.includes('student count'));
}

/** "1 place" / "11 places". */
const places = (n: number): string => `${n} ${n === 1 ? 'place' : 'places'}`;

/**
 * Step 2's line on why some places are not in the list (Q28, Q32): how many, then each reason with
 * names from `nameOf`. Null when the build marks none.
 */
export function notListedLine(data: CombinerData): string | null {
  const all = data.not_listed ?? [];
  if (all.length === 0) return null;
  const one = all.length === 1;
  const parts = [
    `Not listed: ${places(all.length)} that ${one ? 'has' : 'have'} no school district budget of ${one ? 'its' : 'their'} own.`,
  ];
  const noTown = all.filter((n) => n.why === 'no_town_government').map((n) => nameOf(n.entity, data));
  if (noTown.length > 0) parts.push(`${listed(noTown)} ${noTown.length === 1 ? 'has' : 'have'} no town government.`);
  for (const n of all.filter((x) => x.why === 'part_of_another_district')) {
    const whole = n.part_of ? nameOf(n.part_of, data) : 'another district';
    parts.push(`${nameOf(n.entity, data)}’s schools are part of ${whole}.`);
  }
  for (const n of all.filter((x) => x.why === 'out_of_state')) {
    // The State writes a New Hampshire town as "ORFORD NH"; the sentence says the state in words.
    parts.push(`${nameOf(n.entity, data).replace(/ NH$/, '')} is a town in New Hampshire.`);
  }
  for (const n of all.filter((x) => x.why === 'interstate')) {
    const towns = listed((data.districts[n.entity]?.towns ?? []).map((t) => nameOf(t, data)));
    parts.push(
      `Dresden is a school district that ${towns} shares with Hanover, New Hampshire; ${towns}’s own budget covers its part.`,
    );
  }
  return parts.join(' ');
}
