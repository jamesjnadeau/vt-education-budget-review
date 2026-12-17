/**
 * The combiner's Result table and step 9 (the new formula), as data. Pure: no
 * DOM; `combiner-tool.ts` draws what is here.
 *
 *   - The Result table lists the ticked towns (the town picker's one shared
 *     state) and every town that cannot be shown, with the engine's reason: a
 *     town taxed by two districts, or one with no common level of appraisal, is
 *     never a tab and never ticked, but it keeps its row.
 *   - Step 9 draws the foundation card from the open tab's town (the payment,
 *     limit and gap are the same for every town) and one row per ticked town.
 *   - The FY2025 box starts at the members' AOE figures added up, follows the
 *     picks until the visitor types in it, and rides in a share link only when
 *     it differs from that sum (the statewide rate likewise, against the base rate).
 *   - The left-out line says, when the picks are a whole study group or union
 *     and some of its districts can't be combined, that the rates are for fewer.
 */

import { formatValue, type CombinerResult, type FoundationBoxValues, type FoundationResult, type FoundationYear } from '@vt-budget/model';

import { foundationTownRows, type CombinerFoundation, type FoundationTownRow } from './combiner-foundation.ts';
import { readyPicks, type CombinerData } from './combiner-view.ts';
import { foundationBoxValues } from './model-tool.ts';
import type { PickerTown } from './wizard/town-picker.ts';

// ---------------------------------------------------------------------------
// The Result table
// ---------------------------------------------------------------------------

/**
 * The Result table's rows: a ticked town's, and every town's that cannot be
 * shown (its row carries the engine's reason). An unticked town has no row.
 * Rows keep the result's order.
 */
export function resultRows<T extends { town: string }>(rows: readonly T[], towns: readonly PickerTown[], ticks: ReadonlySet<string>): T[] {
  const reasoned = new Set(towns.filter((t) => t.reason !== null).map((t) => t.slug));
  const listed = new Set(towns.map((t) => t.slug));
  return rows.filter((row) => ticks.has(row.town) || reasoned.has(row.town) || !listed.has(row.town));
}

/** The line above the table while it leaves some towns out; null when it shows them all. */
export function shownTownsText(shown: number, total: number): string | null {
  if (shown >= total) return null;
  return `Showing ${shown} of ${total} towns. Change this in “Which towns do you want to see?”`;
}

// ---------------------------------------------------------------------------
// Step 9
// ---------------------------------------------------------------------------

/** The build the card draws: the open tab's town, else (no town can be shown) the district-wide build. */
export function cardBuild(foundation: CombinerFoundation, openTown: string | null): FoundationResult | null {
  return foundation.towns.find((t) => t.town === openTown)?.foundation ?? foundation.district;
}

/** Step 9's per-town rows, for the ticked towns only, in the result's order. */
export function compareRows(
  result: CombinerResult,
  foundation: CombinerFoundation,
  year: FoundationYear,
  ticks: ReadonlySet<string>,
): FoundationTownRow[] {
  return foundationTownRows(
    result,
    { ...foundation, towns: foundation.towns.filter((t) => ticks.has(t.town)) },
    year,
  );
}

/** Each card box on /model/, by the combiner's own box. */
const CARD_BOX_IDS: Readonly<Record<string, string>> = {
  'fy2025-spending': 'combiner-fy2025',
  'foundation-rate': 'combiner-frate',
  'foundation-yield': 'combiner-fyield',
};

/**
 * Step 9's three boxes as the engine takes them, by /model/'s own rule
 * (`foundationBoxValues`): a blank statewide rate is the year's base rate.
 */
export function combinerBoxValues(read: (id: string) => string | null, baseRate: number | null): FoundationBoxValues {
  return foundationBoxValues((id) => {
    const own = CARD_BOX_IDS[id];
    return own === undefined ? null : read(own);
  }, baseRate);
}

// ---------------------------------------------------------------------------
// The FY2025 box
// ---------------------------------------------------------------------------

/** Under the box when there is no sum to start from. */
export const FY2025_MISSING = 'Not every district has an AOE figure for FY2025, so this box starts blank.';

/**
 * What the FY2025 box and its note should hold. Until the visitor types in the
 * box it follows the picks: the sum (`combinerFy2025`), or blank when a member
 * has no figure. Once typed in, `value` is null: the box keeps what was typed.
 */
export function fy2025Fill(
  touched: boolean,
  sum: { value: number; note: string } | null,
): { value: string | null; note: string } {
  if (touched) return { value: null, note: sum === null ? FY2025_MISSING : `The AOE figures for FY2025 add up to ${formatValue(sum.value, 'usd')}.` };
  return sum === null ? { value: '', note: FY2025_MISSING } : { value: String(sum.value), note: sum.note };
}

/** True when the box holds the number the page started it at (as a number: "1500.0" is 1500). */
function isStart(box: string, sum: number | null): boolean {
  const text = box.trim();
  return sum !== null && text !== '' && Number(text) === sum;
}

/**
 * What a share link carries for a box the page fills itself (the FY2025 sum,
 * the statewide rate's base rate): nothing when it is blank or holds that start.
 */
export function linkedValue(box: string, start: number | null): string {
  const text = box.trim();
  return text === '' || isStart(text, start) ? '' : text;
}

/** The link note's sentence when a link carries an FY2025 figure of its own; null otherwise. */
export function fy2025LinkNote(linked: string | undefined, sum: number | null): string | null {
  const text = (linked ?? '').trim();
  if (text === '' || isStart(text, sum)) return null;
  const n = Number(text);
  const said = Number.isFinite(n) ? formatValue(n, 'usd') : text.length <= 40 ? text : `${text.slice(0, 39)}…`;
  return `This link has its own FY2025 spending number: ${said}.`;
}

// ---------------------------------------------------------------------------
// The left-out line
// ---------------------------------------------------------------------------

/** Where the picks came from: a study group or a supervisory union, by its "Use" button. */
export type PickOrigin = { kind: 'group'; number: number } | { kind: 'union'; slug: string };

const sameSet = (a: readonly string[], b: readonly string[]): boolean => {
  const x = new Set(a);
  const y = new Set(b);
  return x.size === y.size && [...x].every((s) => y.has(s));
};

const membersOf = (origin: PickOrigin, data: CombinerData): string[] | null =>
  origin.kind === 'group'
    ? (data.groupings.find((g) => g.number === origin.number)?.members ?? null)
    : (data.sus[origin.slug]?.districts ?? null);

/**
 * The group or union the picks are, while they are exactly its districts: the
 * one whose button was pressed, else (a link) the first study group, then the
 * first union, with the same districts. Null for picks of the visitor's own.
 */
export function pickOrigin(picked: readonly string[], data: CombinerData, pressed: PickOrigin | null): PickOrigin | null {
  if (picked.length === 0) return null;
  if (pressed !== null && sameSet(membersOf(pressed, data) ?? [], picked)) return pressed;
  const group = data.groupings.find((g) => sameSet(g.members, picked));
  if (group) return { kind: 'group', number: group.number };
  const union = Object.entries(data.sus).find(([, su]) => sameSet(su.districts, picked));
  return union ? { kind: 'union', slug: union[0] } : null;
}

/**
 * "These rates are for the N districts that can be combined, not all M in
 * Group G." (or the union's name): when the picks are a whole group or union
 * and some of its districts can't be combined. Null otherwise.
 */
export function leftOutLine(picked: readonly string[], data: CombinerData, pressed: PickOrigin | null): string | null {
  const origin = pickOrigin(picked, data, pressed);
  if (origin === null) return null;
  const all = new Set(membersOf(origin, data));
  const ready = readyPicks([...all], data).length;
  if (ready >= all.size || ready < 2) return null;
  const where = origin.kind === 'group' ? `Group ${origin.number}` : (data.sus[origin.slug]?.label ?? origin.slug);
  return `These rates are for the ${ready} districts that can be combined, not all ${all.size} in ${where}.`;
}
