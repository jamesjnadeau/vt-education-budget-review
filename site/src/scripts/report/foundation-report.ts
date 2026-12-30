/**
 * The foundation page's report model: the new formula card's figures for every
 * year (2030 to 2034), the boxes behind them, and the law numbers, as report
 * lines. Built from `computeModel`'s result: the live page passes its own
 * (`ModelTool.exportState()`), the report page its rebuild from the link.
 *
 * Rules kept here, pinned by foundation-report.test.ts:
 *   - Each card line's figure is the node the card prints (`cardNumbers`), and
 *     its value is written only when the card shows a number (Q9).
 *   - While the card is blocked (a number not checked yet, or no price data),
 *     no line has a value; each says why in the card's own words.
 *   - Boxes are split by where their number came from: an estimate, a lower
 *     limit estimate, a State figure the page filled, or typed (by the visitor,
 *     or in the link). A blank box says so.
 */
import { FOUNDATION_YEARS, defaultAssumptions, formatValue, type CalcNode, type InputEstimate, type Unit } from '@vt-budget/model';

import type { Mode } from '../adjusted-mode.ts';
import type { DistrictDensitySource } from '../combiner-view.ts';
import { densitySourceLine } from '../district-density.ts';
import { CLA_SOURCE } from '../district-inputs.ts';
import type { AirCardModel } from '../air-card.ts';
import { AIR_TYPED_IDS } from '../air-card-view.ts';
import { DIRECTION_WORDS, NOT_LAW_NOTE, cardModel, omissionFacts, type CardModel } from '../foundation-card.ts';
import type { RawParameterSet } from '../foundation-params.ts';
import type { ModelComputed } from '../model-compute.ts';
import type { Scenario } from '../share-link.ts';
import { rowId, rowNumbers } from '../small-school-rows.ts';
import { someStatePart, stateFiguresLine, stateSourceParts, type SharedTownNote, type StateRateLine } from '../state-parts.ts';
import { stepSetFor } from '../wizard/page-steps.ts';
import { MODEL_MAPS } from '../wizard/steps.ts';
import { cardNumbers, todayNode } from './card-numbers.ts';
import { projectionOptions } from '../student-projection.ts';
import { projectedStudentLines, projectionAboutLine, projectionLimitLines } from './projection-lines.ts';
import { backLink } from './report-links.ts';
import {
  CARD_BLOCKED_WORDS,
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
  UNIT_WORDS,
} from './report-model.ts';

export { cardNumbers };

export interface FoundationReportInput {
  computed: ModelComputed;
  mode: Mode;
  /** The tax year's parameter file; null in example mode. */
  set: RawParameterSet | null;
  foundationSet: RawParameterSet | null;
  /** The boxes as the page holds them, by DOM id. */
  scenario: Scenario;
  estimates: ReadonlyMap<string, InputEstimate>;
  /** The boxes the page filled from the State's files. */
  filled: ReadonlySet<string>;
  district: string | null;
  /** The district picker's name for `district`. */
  districtName: string | null;
  /** The page's link (a report link is turned back into the page's). */
  link: string;
  dataBuilt: string;
  linkToken: string | null;
  now: Date;
  /**
   * /model/'s shared-town note for this run (`sharedTownNote`; on the report, `rebuiltTownNote`),
   * and the site's address with its base and no trailing slash, for the note's Combine districts
   * address. Absent or null: no note.
   */
  townNote?: { note: SharedTownNote; siteRoot: string } | null;
  /**
   * /model/'s Tax Department's-rate line for this run (`stateRateLine`; on the report,
   * `rebuiltStateRateLine`). Absent or null: no line.
   */
  stateRate?: StateRateLine | null;
  /**
   * The AIR card's model for this run (`buildAirCardModel`): the formula a report to the Legislature recommends,
   * for the loaded district. Absent or null: no AIR lines.
   */
  air?: AirCardModel | null;
  /**
   * Where the density box's State figure comes from for the run's year (combiner.json
   * `district_density_sources`; plan 2026-12-21-model-aoe-density, Task 2.3). Absent or null: no
   * density source line.
   */
  densitySource?: DistrictDensitySource | null;
}

/** The AIR result line's item (the CSV's `item`). */
export const AIR_ITEM = 'The report’s recommended formula (not law)';

const AIR_BOX_LABEL: Readonly<Record<(typeof AIR_TYPED_IDS)[number], string>> = {
  'air-sped-low': 'Students with disabilities, low-cost tier',
  'air-sped-medium': 'Students with disabilities, medium-cost tier',
  'air-sped-high': 'Students with disabilities, high-cost tier',
  'air-sped-very-high': 'Students with disabilities, very-high-cost tier',
  'air-cte-standard': 'Pupils in standard-cost career and technical education',
  'air-cte-high': 'Pupils in high-cost career and technical education',
};

/** The shared-town note's item (the CSV's `item`; the printed report shows the words alone). */
export const TOWN_NOTE_ITEM = 'Town other districts also bill';

/** The Tax Department's-rate line's item (the CSV's `item`; the printed report shows the words alone). */
export const STATE_RATE_ITEM = 'The Tax Department’s published rate';

/** The note as printed text: its words, then the link's words with the link's address in brackets. */
export function townNoteWords(note: SharedTownNote, siteRoot: string): string {
  return `${note.text} ${note.lead} ${note.link} (${siteRoot}${note.path}).`;
}

export const FOUNDATION_REPORT_TITLE = 'The new school funding formula: a best guess';

export const FOUNDATION_WHAT_THIS_IS =
  'A best guess at what the new school funding formula might do for one district, 2030 to 2034. This page worked it out from the choices made on the page. The link at the end opens those choices again. It is not a forecast and not a tax bill.';

const LEFT_BLANK = 'left blank';

/** The number boxes the report lists, with the unit each is in (null for words). The pickers are not listed. */
const BOX_UNITS: Record<string, Unit | null> = {
  'prek-1': 'pupils',
  'k5-1': 'pupils',
  'g68-1': 'pupils',
  'g912-1': 'pupils',
  'prek-2': 'pupils',
  'k5-2': 'pupils',
  'g68-2': 'pupils',
  'g912-2': 'pupils',
  'state-placed': 'fte',
  econ: 'pupils',
  el: 'pupils',
  'econ-prior': 'pupils',
  'el-prior': 'pupils',
  density: 'persons_per_square_mile',
  'small-school-name': null,
  'small-school-enrollment': 'pupils',
  ...Object.fromEntries(
    rowNumbers()
      .slice(1)
      .flatMap((n): [string, Unit | null][] => [
        [rowId('small-school-name', n), null],
        [rowId('small-school-enrollment', n), 'pupils'],
      ]),
  ),
  'prior-year-membership': 'pupils',
  spending: 'usd',
  cla: 'ratio',
  'statewide-avg': 'usd_per_pupil',
  'capital-reserve': 'usd',
  'bond-exclusion': 'usd',
  'act84-decrease': 'rate_per_100',
  'fy2025-spending': 'usd',
  'foundation-rate': 'rate_per_100',
  'foundation-yield': 'usd_per_pupil',
};

/** The boxes the page shows for this run: the older-year counts only in the adjusted option, last year's membership only where the floor applies, a small-school row (2..10) only when its name is filled. */
function listedBoxes(computed: ModelComputed, scenario: Scenario): string[] {
  const unnamedRows = new Set(
    rowNumbers().filter((n) => n > 1 && (scenario[rowId('small-school-name', n)] ?? '').trim() === ''),
  );
  const unnamedRowBox = (id: string): boolean => [...unnamedRows].some((n) => id === rowId('small-school-name', n) || id === rowId('small-school-enrollment', n));
  return stepSetFor('foundation_best_guess').boxOrder.filter((id) => {
    if (!(id in BOX_UNITS)) return false;
    if (unnamedRowBox(id)) return false;
    if (id === 'econ-prior' || id === 'el-prior') return computed.adjusted;
    if (id === 'prior-year-membership') return computed.floorApplies;
    return true;
  });
}

/** Where a box's number came from; null for a blank box. */
function originOf(id: string, value: string, estimates: ReadonlyMap<string, InputEstimate>, filled: ReadonlySet<string>): InputOrigin | null {
  if (value.trim() === '') return null;
  const e = estimates.get(id);
  if (e !== undefined) return e.lowerLimit === true ? 'lower_limit' : 'estimate';
  // The yield box's starting figure is a what-if the page chose, not a State figure.
  if (filled.has(id)) return id === 'foundation-yield' ? 'start' : 'state';
  return 'typed';
}

export function foundationReport(input: FoundationReportInput): ReportModel {
  const { computed, mode, set, scenario, now } = input;
  const { compare, projection } = computed.result;
  const example = mode.kind === 'example';
  const fiscalYear = example ? null : mode.year;
  const link = backLink(input.link);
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
  const boxes = listedBoxes(computed, scenario);
  const blank = new Set(boxes.filter((id) => (scenario[id] ?? '').trim() === ''));
  const card = (year: (typeof FOUNDATION_YEARS)[number]): CardModel | null => (compare === null ? null : cardModel(compare, year, blank, { example, ...projectionOptions(projection) }));

  // --- What this is ---------------------------------------------------------
  const statusNote = set === null ? null : statusChange(input.linkToken, set);
  const yearStatus = example ? 'Example numbers, not real Vermont law' : set === null ? 'no law numbers on file' : yearStatusWords(set);
  add(textLine(at('about', 'What this is'), FOUNDATION_WHAT_THIS_IS));
  add(textLine(at('about', 'Made on'), madeOnText(now)));
  add({ ...textLine(at('about', 'Tax year', { year: fiscalYear }), example ? yearStatus : `FY${fiscalYear}: ${yearStatus}`), status: yearStatus });
  add(textLine(at('about', 'Data built on'), dayWords(input.dataBuilt)));
  const foundationStatus = compare === null ? null : input.foundationSet !== null && !example ? yearStatusWords(input.foundationSet) : 'example numbers, not law';
  if (foundationStatus !== null) add(textLine(at('about', 'New formula rules'), `2030 to 2034: ${foundationStatus}. They follow Act 73 as Act 170 changed it.`));
  if (projection !== null) add(projectionAboutLine());
  add(textLine(at('about', 'District loaded'), input.districtName ?? 'No district loaded'));
  add(textLine(at('about', 'Link to this what-if'), link));
  if (statusNote !== null) add(textLine(at('about', 'The numbers changed status'), statusNote));

  // --- The result, and the new formula year by year ------------------------------
  if (compare !== null) {
    for (const year of FOUNDATION_YEARS) {
      const model = card(year) as CardModel;
      const blocked = model.blocked === 'none' ? null : model.blocked;
      const blockedWhy = model.topLine ?? '';
      const line = (section: ReportSection, item: string, node: CalcNode | null, shown: string, needs: string | null, note = ''): ReportLine => {
        if (node === null) return { ...textLine(at(section, item, { year }), ''), whyBlank: needs ?? 'not worked out', shown };
        const made = nodeLine(at(section, item, { year }), node, blocked === null ? shown : '—', blocked === null ? (needs ?? 'not worked out') : blockedWhy, note);
        return { ...(blocked === null ? made : { ...made, value: '', status: CARD_BLOCKED_WORDS[blocked], whyBlank: blockedWhy, note: '' }), ticked: true };
      };
      const strip = model.strip.find((s) => s.year === year);
      const y = compare.years[year];
      const rateNeeds = model.lines.find((l) => l.id === 'compare')?.needs ?? null;
      add(line('headline', projection === null ? 'The State would pay at least' : 'The State would pay', y.payment, strip?.paymentText ?? '—', model.lines.find((l) => l.id === 'payment')?.needs ?? null));
      add(line('headline', 'Your rate as billed under the new formula, an assumption', y.billedRate, strip?.rateText ?? '—', rateNeeds));
      if (projection !== null && blocked === null) for (const l of projectedStudentLines('town', projection, year)) add(l);
      const nodes = cardNumbers(compare, year);
      for (const cardLine of model.lines) {
        add(line('town', cardLine.label, nodes[cardLine.id], cardLine.text, cardLine.needs, cardLine.direction === null ? '' : DIRECTION_WORDS[cardLine.direction]));
      }
      add(line('town', model.todayLabel, todayNode(compare, year), model.todayText, rateNeeds));
      add(line('town', model.foundationLabel, y.billedRate, model.foundationText, rateNeeds));
    }
    // /model/'s Tax Department's rate for a town the State bills through this district alone, or its
    // note for a town other districts also bill, after the billed-rate lines (one copy of each rule
    // and its words: stateRateLine, sharedTownNote, decided by the caller). Printed, so the note's
    // link is its address.
    const stateRate = input.stateRate ?? null;
    if (stateRate !== null) add({ ...textLine(at('town', STATE_RATE_ITEM), stateRate.text), ticked: true });
    const townNote = input.townNote ?? null;
    if (townNote !== null) add({ ...textLine(at('town', TOWN_NOTE_ITEM), townNoteWords(townNote.note, townNote.siteRoot)), ticked: true });
  }

  // The AIR card's line, printed under the year table beside the other sentences: the formula a report to the
  // Legislature recommends, not law, with what it leaves out and how its inputs differ from the report's.
  const air = input.air ?? null;
  if (air !== null && air.state !== 'no_district') {
    const sentence =
      air.paymentLine !== null
        ? `${air.paymentLine} for ${air.districtLabel ?? 'the district'}, if the Legislature adopted the formula a report recommends. This is not law, and not a State figure.` +
          (air.missing.length === 0 ? '' : ` Left out because we do not have them: ${air.missing.join('; ')}.`)
        : (air.why ?? 'Not worked out.');
    add({
      ...textLine(at('town', AIR_ITEM), sentence),
      value: air.payment === null ? '' : String(Math.round(air.payment)),
      unit: air.payment === null ? '' : UNIT_WORDS.usd,
      shown: air.paymentLine ?? '',
      whyBlank: air.payment === null ? (air.why ?? '') : '',
      ticked: true,
    });
  }

  // --- Numbers you typed, and numbers from the State ---------------------------------
  for (const id of AIR_TYPED_IDS) {
    const value = scenario[id] ?? '';
    if (air === null || air.state === 'no_district' || value.trim() === '') continue;
    const slot = AIR_TYPED_IDS.indexOf(id);
    const f = air.spedFederal;
    // A special education box still at the federal minimum is that federal figure, not something the reader typed.
    const fromFederal = slot < 4 && f !== null && value.trim() === String(f.lower[slot]);
    const exact = fromFederal && f !== null && f.upper[slot] === f.lower[slot];
    const origin: InputOrigin = !fromFederal ? 'typed' : exact ? 'state' : 'federal_lower';
    add(boxLine(at(origin === 'typed' ? 'typed' : 'state', AIR_BOX_LABEL[id]), value, 'pupils', origin, LEFT_BLANK));
  }
  for (const id of boxes) {
    const value = scenario[id] ?? '';
    const origin = originOf(id, value, input.estimates, input.filled);
    const section: ReportSection = origin === null || origin === 'typed' ? 'typed' : 'state';
    add(boxLine(at(section, MODEL_MAPS.boxLabel[id] ?? id), value, BOX_UNITS[id] ?? null, origin, LEFT_BLANK));
  }

  // --- The law numbers ---------------------------------------------------------------
  const roots: CalcNode[] = [...computed.result.roots];
  if (compare !== null) for (const year of FOUNDATION_YEARS) roots.push(...compare.rootsFor(year));
  for (const l of lawLines(roots)) add(l);

  // --- What this leaves out -------------------------------------------------------------
  if (air !== null && air.state !== 'no_district') for (const d of air.departures) add(textLine(at('leaves_out', 'How the report’s formula and this site’s inputs line up'), d));
  for (const a of defaultAssumptions()) add(textLine(at('leaves_out', 'We assumed'), `${a.label}: ${formatValue(a.value, a.unit)}. ${a.rationale}`));
  const first = card(2030);
  if (first !== null) {
    add(textLine(at('leaves_out', 'We assumed'), 'The statewide part and the extra part of the rate are assumptions. They rest on the statewide tax rate and the yield in the boxes.'));
    if (first.dollarsNote !== '') add(textLine(at('leaves_out', 'We assumed'), first.dollarsNote));
    if (first.phaseInNote !== '') add(textLine(at('leaves_out', 'We assumed'), first.phaseInNote));
    const needs = [...new Set(FOUNDATION_YEARS.flatMap((y) => (card(y) as CardModel).lines.map((l) => l.needs).filter((n): n is string => n !== null)))];
    if (first.blocked !== 'none') add(textLine(at('leaves_out', 'What is missing'), first.topLine ?? ''));
    else if (needs.length === 0) add(textLine(at('leaves_out', 'What is missing'), 'Nothing is missing.'));
    else for (const n of needs) add(textLine(at('leaves_out', 'What is missing'), n));
    for (const o of omissionFacts(projection !== null)) add(textLine(at('leaves_out', 'The new formula leaves out'), `${o.text} (${DIRECTION_WORDS[o.direction]})`));
    if (projection !== null) for (const l of projectionLimitLines()) add(l);
    if (first.capNote !== '') add(textLine(at('leaves_out', 'After 2034'), first.capNote));
    add(textLine(at('leaves_out', 'Not law yet'), NOT_LAW_NOTE));
  }

  // --- Where the numbers come from ---------------------------------------------------------
  const filledAny = (ids: readonly string[]): boolean => ids.some((id) => input.filled.has(id) || input.estimates.has(id));
  if (filledAny(['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2'])) {
    add(textLine(at('source', 'Student counts'), 'Agency of Education (AOE) counts of students, or the district’s budget where it gives them'));
  }
  // The weighted pupil count's source (Task 9; final review I1). All the State's: AOE's file. Some
  // parts the reader's: the Result step's own sentence (stateFiguresLine, one copy of the wording),
  // then AOE's file for the parts that are still AOE's. None left: nothing (someStatePart).
  const state = computed.state;
  if (state !== null && state.fully) add(textLine(at('source', 'State’s weighted pupil count'), 'AOE FY2026 weighting file'));
  else if (someStatePart(state)) {
    add(textLine(at('source', 'Weighted pupil count'), stateFiguresLine(state, computed.adjusted) ?? ''));
    add(textLine(at('source', 'State’s figures'), `AOE FY2026 weighting file, for ${stateSourceParts(state) ?? ''}`));
  }
  if (filledAny(['spending', 'fy2025-spending'])) add(textLine(at('source', 'Spending'), 'Agency of Education (AOE) education spending figures'));
  if (filledAny(['act84-decrease'])) add(textLine(at('source', 'Act 84 rate decrease'), 'the State’s Act 84 worksheet from the Agency of Education (AOE)'));
  if (filledAny(['econ', 'el', 'econ-prior', 'el-prior'])) add(textLine(at('source', 'Student groups'), 'Agency of Education (AOE) counts of students from lower-income homes and students learning English'));
  const densitySource = input.densitySource ?? null;
  if (filledAny(['density']) && densitySource !== null) add(textLine(at('source', 'People per square mile'), densitySourceLine(densitySource)));
  if (filledAny(['cla'])) add(textLine(at('source', 'Common level of appraisal'), CLA_SOURCE));
  const average = set?.inputs?.find((i) => i.key === 'statewide_average_per_pupil');
  if (average !== undefined && input.filled.has('statewide-avg')) add(textLine(at('source', 'Statewide average spending per student', { source: average.citation.statute }), average.citation.statute));
  if (first !== null) {
    const credit = /\(Source: ([^)]*)\)/.exec(first.dollarsNote)?.[1];
    if (credit !== undefined) add(textLine(at('source', 'Prices'), credit));
  }
  if (example) add(textLine(at('source', 'Example numbers'), 'Made-up numbers to show how the math works. They are not Vermont law.'));

  return {
    page: 'foundation_best_guess',
    title: FOUNDATION_REPORT_TITLE,
    madeOn: localDate(now),
    fiscalYear,
    yearStatus,
    foundationStatus,
    dataBuilt: input.dataBuilt,
    statusNote,
    picked: input.districtName === null ? [] : [input.districtName],
    shownTowns: null,
    link,
    lines,
  };
}
