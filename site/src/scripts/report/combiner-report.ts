/**
 * The combiner's report model: every figure the Result step (and step 9, the
 * new formula) shows, as report lines, built from the page's own objects.
 *
 * The live page builds it at click time from what it holds (the CSV button);
 * the report page builds it from `rebuildCombiner` (the same objects, rebuilt
 * from the link). Rules kept here, pinned by combiner-report.test.ts:
 *   - Every town of the result has its lines (Q3); `ticked` marks the ones the
 *     page's own table shows (`resultRows`), the only ones the report prints.
 *   - A rate built on a lower limit says "lower limit estimate" (Q12).
 *   - A figure the page shows as "not worked out" or a dash has no value and
 *     says why (Q9); while the new formula card is blocked, none of its lines
 *     has a value.
 *   - "Rate today" and "Change" appear only when some town has a rate today, as
 *     on the page; the published rate (not comparable) is never exported.
 *   - Engine sentences go through `plainText`, so no slug reaches a line.
 */
import { FOUNDATION_YEARS, formatValue, type CalcNode, type CombinerResult, type Unit } from '@vt-budget/model';

import { hiddenBoxes } from '../combiner-groups.ts';
import { combinerCardOptions, foundationTownRows, type CombinerFoundation } from '../combiner-foundation.ts';
import { resultNotice } from '../combiner-lower-limit.ts';
import { districtTodayText, leftOutLine, resultRows, sharedTodayLine, shownTownsText } from '../combiner-result.ts';
import type { CombinerShareState } from '../combiner-share.ts';
import { COMBINER_STEP_SET, makeCombinerMaps } from '../combiner-steps.ts';
import { noTownText, type CombinerPickerTown } from '../combiner-strips.ts';
import {
  ADM_SOURCE,
  COUNT_MISTAKE_LINK,
  COUNT_MISTAKE_PATH,
  COUNT_MISTAKE_TEXT,
  SPENDING_SOURCE,
  blockerList,
  changeText,
  combinedSubgroupEstimate,
  combinerSchoolRows,
  countMistakeLine,
  leftOutOf,
  leftOutText,
  modeOf,
  nameOf,
  plainText,
  pooledAct84Start,
  rateText,
  readyPicks,
  type CombinerData,
} from '../combiner-view.ts';
import { stateDensitySourceLine } from '../district-density.ts';
import { DIRECTION_WORDS, cardModel, omissionFacts } from '../foundation-card.ts';
import type { RawParameterSet } from '../foundation-params.ts';
import { COMBINER_ROW_BOXES, rowFieldOf, rowId } from '../small-school-rows.ts';
import { cardNumbers, todayNode } from './card-numbers.ts';
import { openedCombinerState, type CombinerStarts } from './combiner-rebuild.ts';
import { projectedStudentLines, projectionAboutLine, projectionLimitLines } from './projection-lines.ts';
import { backLink } from './report-links.ts';
import {
  CARD_BLOCKED_WORDS,
  REPORT_STATUS_WORDS,
  UNIT_WORDS,
  boxLine,
  dayWords,
  lawLines,
  localDate,
  madeOnText,
  nodeLine,
  statusChange,
  textLine,
  yearStatusWords,
  type InputOrigin,
  type ReportLine,
  type ReportModel,
  type ReportSection,
} from './report-model.ts';
import { csvNumber } from '../../lib/csv.ts';

export interface CombinerReportInput {
  /** The boxes as the page holds them (every box's full text, not the link's shortened state). */
  state: CombinerShareState;
  data: CombinerData;
  result: CombinerResult;
  towns: readonly CombinerPickerTown[];
  ticks: ReadonlySet<string>;
  /** Step 9's builds; null (or no district build) when there is no foundation set. */
  foundation: CombinerFoundation | null;
  set: RawParameterSet;
  foundationSet: RawParameterSet | null;
  starts: CombinerStarts;
  link: string;
  dataBuilt: string;
  linkToken: string | null;
  now: Date;
}

export const COMBINER_REPORT_TITLE = 'Combining school districts: a what-if';

export const WHAT_THIS_IS =
  'A what-if: what the tax rate might be if these districts were one district. This page worked it out from the choices made on the page. The link at the end opens those choices again. It is not a forecast and not a tax bill.';

const LEFT_BLANK = 'left blank';

/** Where a ticked suggestion's small-school enrollment comes from (district-schools.ts `suggestionNote` says which years). */
const SCHOOL_ESTIMATE_SOURCE = 'Agency of Education October 1 counts of students in each school, the average of the two latest school years it has published';

/** The status of a town's Rate today when every district that serves it is combined (Q30): not missing data, left blank. */
export const SHARED_TODAY_STATUS = 'left blank: more than one district today';

// Where the density box's State figure comes from, for the report and CSV (plan 2026-12-19-combiner-rate-today,
// P1). It lives in district-density.ts so /model/'s report shares the words without loading this file.
export { stateDensitySourceLine };

/**
 * Where the Act 84 box's start comes from, for the report and CSV: the members' largest FY2025 decrease, under
 * 2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17 (owner decision on PR #172, 2026-12-20).
 */
export function act84SourceLine(names: readonly string[]): string {
  return (
    `The largest FY2025 Act 84 decrease of the districts combined (${names.join(', ')}), from the Agency of Education Act 84 tax rate discount worksheet. ` +
    'The law gives a combined district the largest decrease of the districts it joins: 2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17.'
  );
}

/** The page about the State's counting mistake, beside the report's link back to the combiner (same site, same base path). */
function countMistakeUrl(link: string): string {
  const path = link.split('#')[0]?.split('?')[0] ?? '';
  return /combiner\/$/.test(path) ? path.replace(/combiner\/$/, COUNT_MISTAKE_PATH.slice(1)) : COUNT_MISTAKE_PATH;
}

/** Each box the report lists: its share-state key and the unit its number is in (null for words). */
const BOXES: Record<string, { key: keyof CombinerShareState; unit: Unit | null }> = {
  'combiner-state-placed': { key: 'statePlaced', unit: 'fte' },
  'combiner-poverty': { key: 'poverty', unit: 'pupils' },
  'combiner-el': { key: 'el', unit: 'pupils' },
  'combiner-density': { key: 'density', unit: 'persons_per_square_mile' },
  'combiner-school': { key: 'school', unit: null },
  'combiner-enrollment': { key: 'enrollment', unit: 'pupils' },
  'combiner-school-in': { key: 'schoolIn', unit: null },
  'combiner-factor': { key: 'factor', unit: 'multiplier' },
  'combiner-avg': { key: 'avg', unit: 'usd_per_pupil' },
  'combiner-act84': { key: 'act84', unit: 'rate_per_100' },
  'combiner-fy2025': { key: 'fy2025', unit: 'usd' },
  'combiner-frate': { key: 'frate', unit: 'rate_per_100' },
  'combiner-fyield': { key: 'fyield', unit: 'usd_per_pupil' },
};

const text = (state: CombinerShareState, key: keyof CombinerShareState): string => {
  const v = state[key];
  return typeof v === 'string' ? v.trim() : '';
};

/** Small-school rows 2..10's boxes, which BOXES does not list: each one's row, field and unit. */
function rowBox(id: string): { row: number; field: 'name' | 'enrollment' | 'district'; unit: Unit | null } | null {
  const at = rowFieldOf(id, COMBINER_ROW_BOXES);
  if (at === null || at.row === 1) return null;
  return { ...at, unit: at.field === 'enrollment' ? 'pupils' : null };
}

/** The trimmed text a row 2..10 box holds in `state`; null when the state carries no such row (the report lists no line for it). */
function rowText(state: CombinerShareState, row: number, field: 'name' | 'enrollment' | 'district'): string | null {
  const found = combinerSchoolRows(state).find((r) => r.row === row);
  if (found === undefined) return null;
  return (field === 'name' ? found.name : field === 'enrollment' ? found.enrollment : found.schoolIn).trim();
}

/** Whether row `row`'s enrollment came from a ticked suggestion (the share state's `schoolEstimates`). */
const schoolEstimated = (state: CombinerShareState, row: number): boolean => (state.schoolEstimates ?? []).includes(row);

const same = (a: string, b: string): boolean => a !== '' && (a === b || (Number.isFinite(Number(a)) && Number(a) === Number(b) && b !== ''));

/**
 * Where each box's figure came from, by box id. `state` is the page's boxes;
 * the page's own starting values are worked out here from the same picks with
 * every box blank (`openedCombinerState`): a box that still holds that start is
 * where the page starts (the factor, an Act 84 decrease of 0) or a State figure
 * (the statewide average and rate, FY2025 spending, the State's density from
 * AOE's sparsity file, `stateDensity`, and the picks' largest Act 84 decrease
 * when it is above 0, `pooledAct84Start`). A
 * ticked estimate box is an estimate, or a lower limit estimate when some town's
 * count is withheld or missing (the page's "Use lower limit estimate"). Any
 * other figure was typed (by the visitor, or in the link); a blank box is null.
 */
export function combinerOrigins(state: CombinerShareState, data: CombinerData, starts: CombinerStarts): Record<string, InputOrigin | null> {
  const blank: CombinerShareState = {
    year: state.year,
    districts: state.districts,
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
    povertyEstimate: false,
    elEstimate: false,
    ...(state.lowerLimits === true ? { lowerLimits: true } : {}),
  };
  const start = openedCombinerState(blank, data, starts);
  const ready = readyPicks(state.districts, data, modeOf(state));
  const out: Record<string, InputOrigin | null> = {};
  for (const [id, { key }] of Object.entries(BOXES)) {
    const value = text(state, key);
    if (value === '') {
      out[id] = null;
      continue;
    }
    const estimateKind = key === 'poverty' && state.povertyEstimate ? 'frl' : key === 'el' && state.elEstimate ? 'ell' : null;
    if (estimateKind !== null) {
      const e = combinedSubgroupEstimate(ready, data, estimateKind);
      out[id] = e !== null && (e.withheld.length > 0 || e.missing.length > 0) ? 'lower_limit' : 'estimate';
      continue;
    }
    // A ticked suggestion's figure: the State's October 1 counts, an estimate.
    if (key === 'enrollment' && schoolEstimated(state, 1)) {
      out[id] = 'estimate';
      continue;
    }
    const startValue = text(start, key);
    // The Act 84 start is a member's decrease from AOE's worksheet (Act 84 Sec. 3(g)(1)): a State figure, unless it is 0.
    if (key === 'act84' && same(value, startValue)) out[id] = Number(startValue) > 0 ? 'state' : 'start';
    else if (key === 'factor' && same(value, startValue)) out[id] = 'start';
    else if ((key === 'avg' || key === 'frate' || key === 'fy2025' || key === 'density') && same(value, startValue)) out[id] = 'state';
    else out[id] = 'typed';
  }
  // Small-school rows 2..10: what the visitor typed (or the link carried), or a ticked suggestion's estimate.
  for (const row of combinerSchoolRows(state).filter((r) => r.row >= 2)) {
    for (const field of ['name', 'enrollment', 'district'] as const) {
      const base = field === 'name' ? COMBINER_ROW_BOXES.name : field === 'enrollment' ? COMBINER_ROW_BOXES.enrollment : COMBINER_ROW_BOXES.district;
      const value = rowText(state, row.row, field) ?? '';
      out[rowId(base, row.row)] = value === '' ? null : field === 'enrollment' && schoolEstimated(state, row.row) ? 'estimate' : 'typed';
    }
  }
  return out;
}

/** A figure with no engine node (a town's common level of appraisal): its value only when the page shows a number. */
function figureLine(
  at: Pick<ReportLine, 'section' | 'item' | 'district' | 'town' | 'year' | 'source'>,
  value: number | null,
  unit: Unit,
  shown: string,
  extra: Partial<ReportLine>,
): ReportLine {
  return { ...at, value: value === null ? '' : csvNumber(value, unit), unit: UNIT_WORDS[unit], status: '', from: '', whyBlank: '', note: '', shown, ticked: false, ...extra };
}

export function combinerReport(input: CombinerReportInput): ReportModel {
  const { state, data, result, towns, ticks, set, now } = input;
  // A report link is turned back into the page's own (no report params, no /report/).
  const link = backLink(input.link);
  const year = data.fiscal_year;
  const name = (slug: string): string => nameOf(slug, data);
  const foundation = input.foundation !== null && input.foundation.district !== null ? input.foundation : null;
  const lines: ReportLine[] = [];
  const at = (section: ReportSection, item: string, over: Partial<Pick<ReportLine, 'district' | 'town' | 'year' | 'source'>> = {}) => ({
    section,
    item,
    district: '',
    town: '',
    year: null,
    source: '',
    ...over,
  });
  const add = (line: ReportLine): void => {
    lines.push(line);
  };

  // --- What this is ---------------------------------------------------------
  const picked = readyPicks(state.districts, data, modeOf(state));
  const shown = resultRows(result.towns, towns, ticks);
  const shownTowns = shownTownsText(shown.length, result.towns.length);
  const statusNote = statusChange(input.linkToken, set);
  add(textLine(at('about', 'What this is'), WHAT_THIS_IS));
  add(textLine(at('about', 'Made on'), madeOnText(now)));
  add({ ...textLine(at('about', 'Tax year', { year }), `FY${year}: ${yearStatusWords(set)}`), status: yearStatusWords(set) });
  add(textLine(at('about', 'Data built on'), dayWords(input.dataBuilt)));
  if (foundation !== null && input.foundationSet !== null) {
    add(textLine(at('about', 'New formula rules'), `2030 to 2034: ${yearStatusWords(input.foundationSet)}`));
  }
  if (foundation?.projection !== undefined) add(projectionAboutLine());
  add(textLine(at('about', 'Districts combined'), picked.map(name).join('; ')));
  const leftOut = leftOutText(leftOutOf(state.districts, data, modeOf(state)));
  if (leftOut !== '') add(textLine(at('about', 'Left out'), leftOut));
  const whole = leftOutLine(state.districts, data, null, noTownText([...towns]) === null, modeOf(state));
  if (whole !== null) add(textLine(at('about', 'Left out'), whole));
  add(textLine(at('about', 'Towns shown'), shownTowns ?? `All ${result.towns.length} towns`));
  const lowerNotice = resultNotice(result.lowerLimits);
  if (lowerNotice !== null) add(textLine(at('about', 'Lowest counts'), lowerNotice));
  add(textLine(at('about', 'Link to this what-if'), link));
  if (statusNote !== null) add(textLine(at('about', 'The numbers changed status'), statusNote));

  // --- The result -------------------------------------------------------------
  const blockers = blockerList(result, data);
  const whyResult = blockers.length > 0 ? blockers.join(' ') : 'not worked out';
  add(nodeLine(at('headline', 'Combined spending per weighted student'), result.pooled.perPupil, formatValue(result.pooled.perPupil.value, result.pooled.perPupil.unit), whyResult));
  const firstTree = result.townTrees[0];
  if (firstTree !== undefined) {
    const eq = firstTree.pooled.equalizedRate;
    add(nodeLine(at('headline', "Equalized rate of the district (before a town's appraisal ratio)"), eq, formatValue(eq.value, eq.unit), whyResult));
  } else {
    add({ ...textLine(at('headline', "Equalized rate of the district (before a town's appraisal ratio)"), ''), whyBlank: noTownText([...towns]) ?? 'not worked out', shown: 'not worked out' });
  }

  // --- Town by town (every town; the report prints the ticked ones) -------------
  const ticked = new Set(shown.map((r) => r.town));
  const anyToday = result.towns.some((r) => r.today !== null);
  // Towns every serving district joins: the page's line above its table says why their rate today is blank (Q30).
  const sharedToday = sharedTodayLine(shown, data);
  if (sharedToday !== null) add({ ...textLine(at('town', 'Rate today left blank'), sharedToday), ticked: true });
  for (const row of result.towns) {
    const place = { district: districtTodayText(row, data), town: name(row.town), year };
    const why = plainText(row.notComputable ?? 'This rate was not worked out.', data);
    // A town every serving district joins has no rate today, and so no change, for its own reason.
    const todayWhy = row.todayNote === undefined ? why : plainText(row.todayNote, data);
    const rateLine = (item: string, side: CombinerResult['towns'][number]['pooled'], whyBlank = why, status: string = REPORT_STATUS_WORDS.not_computable): ReportLine =>
      side === null
        ? { ...textLine(at('town', item, place), ''), status, whyBlank, shown: rateText(null) }
        : nodeLine(at('town', item, place), side.billedRate, rateText(side), whyBlank);
    const townLines: ReportLine[] = [];
    if (anyToday) townLines.push(row.todayNote === undefined ? rateLine('Rate today', row.today) : rateLine('Rate today', row.today, todayWhy, SHARED_TODAY_STATUS));
    townLines.push(rateLine('Rate if combined', row.pooled));
    if (anyToday) {
      const words = changeText(row);
      const value = row.direction === null || row.delta === null ? '' : csvNumber(row.delta, 'rate_per_100');
      townLines.push({ ...textLine(at('town', 'Change', place), ''), value, unit: value === '' ? '' : UNIT_WORDS.rate_per_100, note: value === '' ? '' : words, whyBlank: value === '' ? todayWhy : '', shown: words });
    }
    const town = data.towns[row.town];
    townLines.push(
      figureLine(at('town', 'Common level of appraisal', { ...place, source: town?.cla_source ?? '' }), row.cla, 'ratio', row.cla === null ? 'none on file' : formatValue(row.cla, 'ratio'), {
        from: row.cla === null ? '' : 'State figure',
        whyBlank: row.cla === null ? 'none on file' : '',
      }),
    );
    for (const line of townLines) add({ ...line, ticked: ticked.has(row.town) });
  }

  // --- The new formula (step 9), every year, every town ---------------------------
  if (foundation !== null && foundation.district !== null) {
    for (const fy of FOUNDATION_YEARS) {
      const card = cardModel(foundation.district, fy, new Set(), combinerCardOptions(foundation));
      const blocked = card.blocked === 'none' ? null : card.blocked;
      const blockedWhy = card.topLine ?? '';
      const cardLine = (item: string, node: CalcNode, shownText: string, needs: string | null, place: Partial<ReportLine>, note = ''): ReportLine => {
        const line = nodeLine(at('new_formula', item, { year: fy, ...place }), node, blocked === null ? shownText : '—', blocked === null ? (needs ?? 'not worked out') : blockedWhy, note);
        return blocked === null ? line : { ...line, value: '', status: CARD_BLOCKED_WORDS[blocked], whyBlank: blockedWhy, note: '' };
      };
      if (foundation.projection !== undefined && blocked === null) for (const line of projectedStudentLines('new_formula', foundation.projection, fy)) add(line);
      const nodes = cardNumbers(foundation.district, fy);
      for (const line of card.lines.filter((l) => l.id === 'payment' || l.id === 'extra_spending' || l.id === 'limit')) {
        add(cardLine(line.label, nodes[line.id], line.text, line.needs, {}, line.direction === null ? '' : DIRECTION_WORDS[line.direction]));
      }
      const rows = foundationTownRows(result, foundation, fy);
      for (const row of rows) {
        const build = foundation.towns.find((t) => t.town === row.town)?.foundation;
        if (build === undefined) continue;
        const townCard = cardModel(build, fy, new Set(), combinerCardOptions(foundation));
        const townNodes = cardNumbers(build, fy);
        const today = todayNode(build, fy);
        const r = result.towns.find((t) => t.town === row.town);
        const place = { town: name(row.town), district: r === undefined ? '' : name(r.district) };
        const compareLine = townCard.lines.find((l) => l.id === 'compare');
        const townLines: ReportLine[] = [];
        if (today !== null) townLines.push(cardLine(townCard.todayLabel, today, row.combinedTodayText, compareLine?.needs ?? null, place));
        townLines.push(cardLine(townCard.foundationLabel, build.years[fy].billedRate, row.combinedFoundationText, compareLine?.needs ?? null, place));
        townLines.push(cardLine(compareLine?.label ?? 'Change from the rate under today’s rules', townNodes.compare, row.differenceText, compareLine?.needs ?? null, place, row.differenceText));
        for (const line of townLines) add({ ...line, ticked: ticked.has(row.town) });
      }
    }
  }

  // --- Numbers you typed, and numbers from the State ---------------------------------
  const maps = makeCombinerMaps(name);
  const origins = combinerOrigins(state, data, input.starts);
  // A box the page hides for these picks is not the visitor's number (a link may still carry one): leave it out.
  const hidden = new Set(hiddenBoxes(picked, data));
  for (const id of COMBINER_STEP_SET.boxOrder) {
    if (hidden.has(id)) continue;
    const box = BOXES[id];
    // Small-school rows 2..10: a line for each box of each row the state carries, none for the rest.
    const extra = box === undefined ? rowBox(id) : null;
    if (box === undefined && extra === null) continue; // the year is said under "What this is"
    const origin = origins[id] ?? null;
    let value = box !== undefined ? text(state, box.key) : extra === null ? null : rowText(state, extra.row, extra.field);
    if (value === null) continue;
    if ((box?.key === 'schoolIn' || extra?.field === 'district') && value !== '') value = name(value);
    const section: ReportSection = origin === null || origin === 'typed' ? 'typed' : 'state';
    add(boxLine(at(section, maps.boxLabel[id] ?? id), value, box?.unit ?? extra?.unit ?? null, origin, LEFT_BLANK));
  }

  // --- The law numbers the figures rest on --------------------------------------------
  const roots: CalcNode[] = [result.pooled.perPupil, ...result.townTrees.flatMap((t) => [t.pooled.billedRate, ...(anyToday && t.today !== null ? [t.today.billedRate] : [])])];
  if (foundation !== null) {
    for (const build of [foundation.district, ...foundation.towns.map((t) => t.foundation)]) {
      if (build !== null) for (const fy of FOUNDATION_YEARS) roots.push(...build.rootsFor(fy));
    }
  }
  for (const line of lawLines(roots)) add(line);

  // --- What this leaves out ---------------------------------------------------------------
  for (const a of result.assumptions) add(textLine(at('leaves_out', 'We assumed'), `${a.label}: ${formatValue(a.value, a.unit)}. ${plainText(a.rationale, data)}`));
  if (blockers.length === 0) add(textLine(at('leaves_out', 'What is missing'), 'Nothing is missing.'));
  else for (const b of blockers) add(textLine(at('leaves_out', 'What is missing'), b));
  for (const c of result.caveats) add(textLine(at('leaves_out', 'Also keep in mind'), plainText(c, data)));
  if (foundation !== null) {
    for (const o of omissionFacts(foundation.projection !== undefined)) add(textLine(at('leaves_out', 'The new formula leaves out'), `${o.text} (${DIRECTION_WORDS[o.direction]})`));
    if (foundation.projection !== undefined) for (const line of projectionLimitLines()) add(line);
    add(textLine(at('leaves_out', 'The new formula'), 'The new formula for 2030 to 2034 is in the CSV file. It is not law yet.'));
  }

  // --- Where the numbers come from ----------------------------------------------------------
  add(textLine(at('source', 'Student counts'), ADM_SOURCE));
  // The State's weighted counts include the counting mistake it has said it made, as the page says beside its count source.
  if (countMistakeLine(picked, data)) add(textLine(at('source', 'Counting mistake'), `${COUNT_MISTAKE_TEXT} ${COUNT_MISTAKE_LINK} ${countMistakeUrl(link)}`));
  add(textLine(at('source', 'Spending'), SPENDING_SOURCE));
  const claSources = [...new Set(result.towns.map((r) => data.towns[r.town]?.cla_source ?? null).filter((s): s is string => s !== null && s !== ''))];
  for (const s of claSources) add(textLine(at('source', 'Common level of appraisal'), s));
  if (origins['combiner-density'] === 'state' && data.state_density) {
    add(textLine(at('source', 'People per square mile'), stateDensitySourceLine(data.state_density.population_year)));
  }
  if (origins['combiner-act84'] === 'state') {
    add(textLine(at('source', 'Act 84 decrease'), act84SourceLine(pooledAct84Start(picked, data).from.map(name))));
  }
  if (state.povertyEstimate || state.elEstimate) {
    add(textLine(at('source', 'Estimates'), 'Agency of Education counts of students in each town (school year 2024-25)'));
  }
  if (combinerSchoolRows(state).some((r) => schoolEstimated(state, r.row) && r.enrollment.trim() !== '' && !hidden.has(rowId(COMBINER_ROW_BOXES.enrollment, r.row)))) {
    add(textLine(at('source', 'Small-school enrollment'), SCHOOL_ESTIMATE_SOURCE));
  }
  if (foundation !== null && foundation.district !== null) {
    const note = cardModel(foundation.district, 2030, new Set(), combinerCardOptions(foundation)).dollarsNote;
    const credit = /\(Source: ([^)]*)\)/.exec(note)?.[1];
    if (credit !== undefined) add(textLine(at('source', 'Prices'), credit));
  }

  return {
    page: 'combiner',
    title: COMBINER_REPORT_TITLE,
    madeOn: localDate(now),
    fiscalYear: year,
    yearStatus: yearStatusWords(set),
    foundationStatus: foundation !== null && input.foundationSet !== null ? yearStatusWords(input.foundationSet) : null,
    dataBuilt: input.dataBuilt,
    statusNote,
    picked: picked.map(name),
    shownTowns,
    link,
    lines,
  };
}
