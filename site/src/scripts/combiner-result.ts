/**
 * The combiner's Result table and step 9 (the new formula), as data. Pure: no
 * DOM; `combiner-tool.ts` draws what is here.
 *
 *   - The Result table lists the ticked towns (the town picker's one shared
 *     state) and every town that cannot be shown, with the engine's reason: a
 *     town taxed by two districts when one of them is not picked, or one with
 *     no common level of appraisal, is never a tab and never ticked, but it
 *     keeps its row. A town whose districts are all picked (Q30) is a town like
 *     any other, with no rate today: its row names all its districts
 *     (`districtTodayText`) and a line above the table says why
 *     (`sharedTodayLine`).
 *   - Step 9 draws the foundation card from the open tab's town (the payment,
 *     limit and gap are the same for every town) and one row per ticked town.
 *   - The FY2025 box starts at the members' Agency of Education figures added
 *     up, follows the picks until the visitor types in it (or opens a link with
 *     a number for it), and rides in a share link only when it differs from that
 *     sum (the statewide rate likewise, against the base rate).
 *   - The left-out line says, when the picks are a whole study group or union
 *     and some of its districts can't be combined, that the rates are for fewer.
 *   - Step 9 when the plan did not run keeps a card of dashes (its boxes stay
 *     usable) and says why, with a link back; with no town to show, the card's
 *     rate lines point to that reason instead of asking for a blank box.
 */

import {
  FOUNDATION_YEARS,
  formatValue,
  type CombinerResult,
  type CombinerTownRow,
  type FoundationBoxValues,
  type FoundationResult,
  type FoundationYear,
} from '@vt-budget/model';

import { COMBINER_CARD_LABELS, combinerCardOptions, foundationTownRows, type CombinerFoundation, type FoundationTownRow } from './combiner-foundation.ts';
import { COMBINER_MAPS } from './combiner-steps.ts';
import { noTownText, planLines, type CombinerPickerTown, type StripSource } from './combiner-strips.ts';
import { isListed, nameOf, readyPicks, type CombinerData, type CountMode } from './combiner-view.ts';
import {
  DASH,
  EARLIER_STEP_NEEDS,
  NOT_LAW_NOTE,
  OMISSION_FACTS,
  SLIDER_WORDS,
  cardModel,
  extraSpendingWords,
  paymentWords,
  type CardLabels,
  type CardLine,
  type CardModel,
} from './foundation-card.ts';
import { foundationBoxValues } from './model-tool.ts';
import { esc } from './wizard/math-view.ts';
import type { FormulaMaps } from './wizard/steps.ts';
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

/**
 * Everything the Result table draws from the ticks: its rows (`resultRows`), the
 * "Showing N of M" line, and, when no town can be shown, why (`noTownText`), once.
 */
export function resultTableView<T extends Pick<CombinerTownRow, 'town'>>(
  rows: readonly T[],
  towns: readonly CombinerPickerTown[],
  ticks: ReadonlySet<string>,
): { rows: T[]; showing: string | null; none: string | null } {
  const shown = resultRows(rows, towns, ticks);
  return { rows: shown, showing: shownTownsText(shown.length, rows.length), none: noTownText(towns) };
}

/**
 * The "District today" cell. A town every serving district joins (`todayNote`) names every
 * listed district that taxes it today ("Derby and North Country Union High …"); any other
 * row names its one district.
 */
export function districtTodayText(row: Pick<CombinerTownRow, 'town' | 'district' | 'todayNote'>, data: CombinerData): string {
  if (row.todayNote === undefined) return nameOf(row.district, data);
  const serving = (data.towns[row.town]?.districts ?? []).filter((d) => isListed(d, data));
  const all = serving.includes(row.district) ? serving : [row.district, ...serving];
  return andList(all.map((d) => nameOf(d, data)));
}

/**
 * The line above the town table when some shown town has no rate today because every
 * district that serves it is in the pool (`todayNote`); null when none does.
 */
export function sharedTodayLine(rows: ReadonlyArray<Pick<CombinerTownRow, 'town' | 'todayNote'>>, data: CombinerData): string | null {
  const towns = rows.filter((r) => r.todayNote !== undefined).map((r) => nameOf(r.town, data));
  if (towns.length === 0) return null;
  return towns.length === 1
    ? `Rate today is left blank for ${towns[0]}. Today this town pays school tax to more than one district.`
    : `Rate today is left blank for ${andList(towns)}. Today each of these towns pays school tax to more than one district.`;
}

/** "A", "A and B", "A, B and C". */
function andList(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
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

/** On a card's rate lines when no town can be shown: one sentence pointing to the reason above the card. */
export const NO_TOWN_NEEDS = 'Rates are worked out one town at a time, and the note above the card says why no town can be shown.';

/**
 * The card when no town can be shown (`reason` is `noTownText`): its lines with
 * no number and no box to name would ask for "the blank boxes" of an earlier
 * step, and no box is blank. Those lines point to the reason instead; a line
 * that names its own need (a blank box, the yield) keeps it. Unchanged when
 * `reason` is null.
 */
export function noTownCard(model: CardModel, reason: string | null): CardModel {
  if (reason === null) return model;
  return {
    ...model,
    lines: model.lines.map((line) => (line.needs === EARLIER_STEP_NEEDS ? { ...line, needs: NO_TOWN_NEEDS } : line)),
  };
}

/**
 * The card while the plan does not run: every line a dash with no need line of
 * its own (the reason is said once, in the math box, with a link back), and the
 * labels the card has when it runs. Its boxes stay on screen to type in.
 */
export function planCardModel(year: FoundationYear, words: CardLabels = COMBINER_CARD_LABELS): CardModel {
  const line = (id: CardLine['id'], label: string, direction: CardLine['direction']): CardLine => ({
    id,
    label,
    text: DASH,
    direction,
    needs: null,
    note: null,
  });
  const pay = paymentWords(year, words);
  const extra = extraSpendingWords(year, false);
  return {
    year,
    yearWords: SLIDER_WORDS[year],
    blocked: 'none',
    topLine: null,
    lines: [
      line('payment', pay.label, pay.direction),
      line('extra_spending', extra.label, extra.direction),
      line('limit', 'The new formula’s limit on that spending, at least', 'at_least'),
      line('statewide_part', words.statewidePart, 'assumption'),
      line('extra_part', words.extraPart, 'assumption'),
      line('compare', `${words.changeFromToday}, an assumption`, 'assumption'),
    ],
    todayText: DASH,
    foundationText: DASH,
    differenceText: DASH,
    strip: FOUNDATION_YEARS.map((fy) => ({ year: fy, paymentText: DASH, rateText: DASH })),
    dollarsNote: '',
    phaseInNote: '',
    omissions: OMISSION_FACTS.map((o) => o.text),
    rateUnitNote: '',
    capNote: '',
    mathNote: null,
    notLawNote: NOT_LAW_NOTE,
    students: null,
    todayLabel: words.todayRate,
    foundationLabel: words.foundationRate,
  };
}

/** What step 9 draws: nothing (no foundation set), a card of dashes and the plan's reason lines, or a town's card. */
export type Step9View =
  | { kind: 'hidden' }
  | { kind: 'plan'; model: CardModel; lines: string[] }
  | { kind: 'card'; model: CardModel; build: FoundationResult };

/**
 * Step 9 from the strips' source. A plan that did not run keeps the card (all
 * dashes) and gives its reason lines, markup with "Go to step N" buttons, as
 * the strips on steps 3 to 8 draw them. A plan that ran draws the open tab's
 * town (`cardBuild`); with no town to show, `noTownCard` points its rate lines
 * to the reason. Hidden only when there is no build (no foundation set).
 */
export function step9View(
  source: StripSource,
  found: CombinerFoundation | null,
  openTown: string | null,
  year: FoundationYear,
  blank: ReadonlySet<string>,
  maps: FormulaMaps = COMBINER_MAPS,
): Step9View {
  if (source.kind === 'missing') return { kind: 'plan', model: planCardModel(year), lines: [esc(source.message)] };
  if (source.kind === 'plan') return { kind: 'plan', model: planCardModel(year), lines: planLines(source.plan, 'compare', maps) };
  const build = found === null ? null : cardBuild(found, openTown);
  if (build === null) return { kind: 'hidden' };
  const model = cardModel(build, year, blank, combinerCardOptions(found as CombinerFoundation));
  return { kind: 'card', model: noTownCard(model, source.noTown === '' ? null : source.noTown), build };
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

/** The State's education agency, spelled out wherever the page says AOE. */
const AOE = 'Agency of Education (AOE)';

/** Under the box when there is no sum to start from. */
export const FY2025_MISSING = `Not every district has an ${AOE} figure for FY2025, so this box starts blank.`;

/**
 * What the FY2025 box and its note should hold. Until the visitor types in the
 * box it follows the picks: the sum (`combinerFy2025`) of `count` districts, or
 * blank when a member has no figure. Once typed in, `value` is null: the box
 * keeps what was typed.
 */
export function fy2025Fill(
  touched: boolean,
  sum: { value: number } | null,
  count: number,
): { value: string | null; note: string } {
  if (touched) return { value: null, note: sum === null ? FY2025_MISSING : `The ${AOE} figures for FY2025 add up to ${formatValue(sum.value, 'usd')}.` };
  if (sum === null) return { value: '', note: FY2025_MISSING };
  return { value: String(sum.value), note: `from the ${AOE} figures for FY2025, added up for ${count} ${count === 1 ? 'district' : 'districts'}` };
}

/** A link's FY2025 figure as the box takes it: a number, trimmed, or '' (blank, or not a number: ignored like a blank). */
export function linkedFy2025(linked: string | undefined): string {
  const text = (linked ?? '').trim();
  return text !== '' && Number.isFinite(Number(text)) ? text : '';
}

/**
 * Whether the FY2025 box is the visitor's own: once they type in it, or open a
 * link with a number for it. A linked number stays fixed even when it equals
 * the sum: the link said it outright. Never undone.
 */
export function fy2025TouchedAfter(touched: boolean, event: { kind: 'typed' } | { kind: 'link'; value: string | undefined }): boolean {
  if (event.kind === 'typed') return true;
  return touched || linkedFy2025(event.value) !== '';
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

/**
 * The step-9 card's three fields in a share link: the FY2025 box only when it
 * differs from the members' sum, the statewide rate only when it differs from
 * the base rate, the yield whenever it is not blank.
 */
export function compareLinkFields(
  boxes: { fy2025: string; frate: string; fyield: string },
  sum: number | null,
  baseRate: number | null,
): { fy2025: string; frate: string; fyield: string } {
  return { fy2025: linkedValue(boxes.fy2025, sum), frate: linkedValue(boxes.frate, baseRate), fyield: boxes.fyield.trim() };
}

/** The link note's sentence when a link carries an FY2025 number of its own; null otherwise (no number, or the sum). */
export function fy2025LinkNote(linked: string | undefined, sum: number | null): string | null {
  const text = linkedFy2025(linked);
  if (text === '' || isStart(text, sum)) return null;
  return `This link has its own FY2025 spending number: ${formatValue(Number(text), 'usd')}.`;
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

// A union's members are its listed districts (what its "Use these" button picks); a study group keeps
// every member, so Group 3 still says "not all 13" with Somerset not listed (Q40).
const membersOf = (origin: PickOrigin, data: CombinerData): string[] | null =>
  origin.kind === 'group'
    ? (data.groupings.find((g) => g.number === origin.number)?.members ?? null)
    : (data.sus[origin.slug]?.districts.filter((s) => isListed(s, data)) ?? null);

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
  const union = Object.entries(data.sus).find(([slug]) => sameSet(membersOf({ kind: 'union', slug }, data) ?? [], picked));
  return union ? { kind: 'union', slug: union[0] } : null;
}

/**
 * "These rates are for the N districts that can be combined, not all M in
 * Group G." (or the union's name): when the picks are a whole group or union
 * and some of its districts can't be combined. With no town to show there are
 * no rates (`ratesShown` false), so it says "Only the N districts that can be
 * combined are used here, …" instead. Null otherwise.
 */
export function leftOutLine(
  picked: readonly string[],
  data: CombinerData,
  pressed: PickOrigin | null,
  ratesShown: boolean,
  mode: CountMode = 'published',
): string | null {
  const origin = pickOrigin(picked, data, pressed);
  if (origin === null) return null;
  const all = new Set(membersOf(origin, data));
  const ready = readyPicks([...all], data, mode).length;
  if (ready >= all.size || ready < 2) return null;
  const where = origin.kind === 'group' ? `Group ${origin.number}` : (data.sus[origin.slug]?.label ?? origin.slug);
  return ratesShown
    ? `These rates are for the ${ready} districts that can be combined, not all ${all.size} in ${where}.`
    : `Only the ${ready} districts that can be combined are used here, not all ${all.size} in ${where}.`;
}
