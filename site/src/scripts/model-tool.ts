/**
 * The modeling island.
 *
 * Runs the engine in the browser against the same parameter files the build
 * pipeline uses. Its job is to make the arithmetic legible, which means the
 * walkthrough is not a summary of the calculation -- it is the calculation's
 * own tree, rendered node by node.
 *
 * The parameter set is selectable, and the distinction between kinds is
 * enforced visually rather than left to a footnote:
 *
 *   live      one option per real fiscal-year file (FY2025, FY2026, FY2027,
 *             …), read straight from the build's parameters.json. Every value
 *             is null and every citation unverified, so the engine declines to
 *             compute and the tool shows precisely which parameter blocked each
 *             step. Each option's label reports that year's own status and
 *             count of unverified numbers, so no year is passed off as more
 *             settled than it is.
 *
 *   example   deliberately arbitrary weights, so a reader can see what a
 *             completed walkthrough looks like. Their citation field reads
 *             "SYNTHETIC TEST FIXTURE -- not a statutory value and not Vermont
 *             law", and that string is rendered in the citation column of every
 *             step, so an example figure announces what it is wherever it is
 *             screenshotted or quoted.
 */

import {
  collectParameters,
  defaultAssumptions,
  formatRange,
  formatValue,
  isUnfilledInput,
  toSteps,
  type Blocker,
  type InputEstimate,
  type CalcNode,
  type DeflatorRecord,
  type EngineContext,
  type FoundationBoxValues,
  type FoundationResult,
  type MembershipResult,
  type NodeTag,
  type Parameter,
  type ParameterSet,
  type PublishedInput,
  type Unit,
} from '@vt-budget/model';

import {
  act84Fill,
  bandFill,
  pickerGroups,
  blockedBandsText,
  loadYearFallback,
  planAdmPrefill,
  spendingFill,
  type Act84Entry,
  type EntityLabel,
  type PrefillPair,
  type PrefillPlan,
  type PrefillRange,
  type PrefillSpending,
  weightedAdmComparison,
  type Suggestion,
} from './adm-prefill.ts';
import type { CombinerData, DistrictDensitySource } from './combiner-view.ts';
import { densitySourceFor, runDensityBandNote } from './district-density.ts';
import { track, type EventMap } from '../lib/track.ts';
import {
  claSelectOptions,
  emptyBoxCopy,
  fieldAction,
  type InputField,
  type InputPlan,
} from './district-inputs.ts';
import { enteredYearTotal } from './entered-total.ts';
import { excessSpendingCopy, excessSpendingLabeller } from './excess-spending-copy.ts';
import { liveModeOptions, modeAfterLoad, parseMode, type Mode } from './adjusted-mode.ts';
import type { AoeCountsData } from './aoe-count-plans.ts';
import {
  LOWER_LIMIT_PARAM,
  SHARE_FIELDS,
  SHARE_PROJECTION_ID,
  decodeEstimated,
  decodeScenario,
  shareUrl,
  withoutDistrict,
  type Scenario,
} from './share-link.ts';
import { fy2025SpendingFill } from './foundation-prefill.ts';
import { rowsInScenario } from './small-school-rows.ts';
import { MODEL_SCHOOL_ROWS, mountSchoolRows } from './small-school-rows-dom.ts';
import { densityCeilingOf, suggestSchools, type SchoolYears } from './district-schools.ts';
import { MODEL_SCHOOL_SUGGESTIONS, mountSuggestions } from './district-schools-dom.ts';
import { toParameterSet, type RawParameterSet } from './foundation-params.ts';
import { computeModel, parametersFor, type ModelComputed } from './model-compute.ts';
import {
  DISTRICT_INPUT_IDS,
  LTWADM_NOTE,
  adjustedAdmLine,
  aoeFigureApplies,
  aoeWeightedAdmOf,
  blockedBandsNote,
  linkScenario,
  districtInputPlans,
  sharedDistrictOpen,
  sharedLinkFields,
  showAdmComparison,
  showLtwadmNote,
  sharedTownNote,
  stateFiguresLine,
  stateLoadAfterModeSwitch,
  stateLoadFor,
  stateLoadInEffect,
  stateRateLine,
  type DistrictLoadData,
  type SharedTownNote,
  type SharedTownPick,
  type StateLoad,
  type StateRateLine,
} from './state-parts.ts';
import { districtOffer, type ProjectionInUse, type TownProjections } from './student-projection.ts';
import { studentSource } from './student-source.ts';
import { nextStatewideAverage } from './statewide-average.ts';
import { studentSummarySections } from './student-summary.ts';
import { EXTRA_BOXES } from './wizard/boxes.ts';
import { clearDistrictForm, DISTRICT_ONLY_BOXES } from './wizard/district-reset.ts';
import { STATUS_CLASS, STATUS_LABEL } from './wizard/status.ts';

// resolved-adm.json (Task 5's output) is a build artifact under
// site/src/generated/ -- gitignored and written by `npm run build:data`, which
// `npm run typecheck` runs standalone and *before* (see .github/workflows/
// validate.yml). A static `import ... from '../generated/resolved-adm.json'`
// here would make tsc resolve a file that does not exist yet on a fresh
// checkout (TS2307), the same reason none of the other generated/*.json files
// are imported directly by a .ts file in this project -- they are only ever
// imported from .astro frontmatter (excluded from the tsc project; see
// site/tsconfig.json) and handed to this island as a parameter, exactly like
// `liveParameters` below. `ResolvedAdmData` mirrors that pattern.
export interface ResolvedAdmBand {
  value: number | null;
  source: 'district' | 'aoe' | 'withheld' | 'unknown';
  preliminary?: true;
  /** On a withheld band: the range the published bounds allow. Never used as a value. */
  range?: PrefillRange;
  /** On a withheld band: towns whose cell is one of a hidden pair. */
  pairs?: readonly PrefillPair[];
}

export interface ResolvedAdmData {
  generated?: string;
  entities: Record<string, Record<string, Record<string, ResolvedAdmBand>>>;
  /** AOE EdSpend education spending, per district and fiscal year. */
  spending?: Record<string, Record<string, PrefillSpending>>;
  /** The FY2025 Act 84 decrease from AOE's worksheet, per district. */
  act84?: Record<string, Act84Entry>;
  /** Registry name and type for every entity the picker lists. */
  labels?: Record<string, EntityLabel>;
}

// The input key carrying the Secretary of Education's statewide average
// determination on each year's parameter set. Matches the key used in the
// fyNNNN.yaml `inputs:` blocks and the golden fixtures.
const STATEWIDE_AVERAGE_KEY = 'statewide_average_per_pupil';

// The foundation-parameter helpers moved to foundation-params.ts (the combiner uses them too); /model/ keeps importing them from here.
export { FOUNDATION_FILE, foundationFor, foundationOrNull, foundationSetOf, toParameterSet } from './foundation-params.ts';
export type { RawParameterSet } from './foundation-params.ts';

/** The wizard tag on the "Education spending" box, which `recompute()` builds itself. The tree matrix uses it too. */
export const SPENDING_INPUT_TAG: NodeTag = { step: 'spending_town', key: 'spend.spending', slot: 'spending' };

// The published statewide-average figure on a set, or null when the year's
// determination is not yet on file (its `inputs` value is null, or absent).
export function publishedStatewideAverage(set: RawParameterSet | undefined): number | null {
  const entry = set?.inputs?.find((i) => i.key === STATEWIDE_AVERAGE_KEY);
  return entry?.value ?? null;
}

// Funding & Taxes drives the main pupil-weighting and tax-rate formula, whose
// parameter files are named fyNNNN.yaml, one per fiscal year. Suffixed variants
// (e.g. fy2030-small-sparse.yaml) parameterise their own tools and pages, so
// they are not offered here even though the build bundles them into the same
// parameters.json. A set with no file recorded is kept rather than dropped.
const MAIN_FORMULA_FILE = /(?:^|\/)fy\d{4}\.yaml$/;

export function liveSets(sets: RawParameterSet[]): RawParameterSet[] {
  return sets
    .filter((s) => s.file === undefined || MAIN_FORMULA_FILE.test(s.file))
    .sort((a, b) => b.fiscal_year - a.fiscal_year);
}

/**
 * The year the picker opens on when the reader has not chosen one: the newest
 * year with no unchecked numbers whose yield is set in law. A year added ahead
 * of its yield act (FY2028: yield carried as an estimate, value null) is listed
 * but does not become the default. With no such year, the newest year.
 * `sets` is liveSets() output, newest first.
 */
export function defaultLiveYear(sets: readonly RawParameterSet[]): number | null {
  const yieldSet = (s: RawParameterSet) =>
    s.parameters.some((p) => p.key === 'yield.property_dollar_equivalent' && p.value !== null && p.value !== undefined);
  const ready = sets.find((s) => (s.unverified_count ?? 0) === 0 && yieldSet(s));
  return (ready ?? sets[0])?.fiscal_year ?? null;
}

// One label per live option. It states the year's own status rather than a
// single blanket caveat: a year with unverified numbers says how many, a
// verified year says so, and everything else reads as draft.
function liveLabel(set: RawParameterSet): string {
  const n = set.unverified_count ?? 0;
  const detail =
    n > 0
      ? `${n} number${n === 1 ? '' : 's'} not checked yet`
      : set.status === 'verified'
        ? 'verified'
        : 'draft';
  return `Live: FY${set.fiscal_year} (${detail})`;
}

// --------------------------------------------------------------------------
// The foundation compare card's seams (pure; the DOM glue below calls them)
// --------------------------------------------------------------------------

/** A box's text as a number: null when blank, only spaces or not a finite number. */
function boxNumber(text: string | null): number | null {
  if (text === null || text.trim() === '') return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/**
 * The three card boxes as the engine takes them. `read` gives a box's text, or
 * null when the box is not on the page. The statewide rate starts at the year's
 * base homestead rate: a blank rate box means "use that". A yield of 0 or less
 * is passed on as typed, so the engine can say "type a yield above 0".
 */
export function foundationBoxValues(read: (id: string) => string | null, baseRate: number | null): FoundationBoxValues {
  return {
    fy2025Spending: boxNumber(read('fy2025-spending')),
    statewideRate: boxNumber(read('foundation-rate')) ?? baseRate,
    supplementalYield: boxNumber(read('foundation-yield')),
  };
}

/** True when the page has nothing to compute with (the "no parameter file" early return): the card must clear. */
export function shouldClearCard(parameters: ParameterSet): boolean {
  return parameters.parameters.size === 0;
}

/**
 * The set's homestead base rate, which the card's statewide rate box starts at.
 * Null when it has no number or is not checked yet: an unchecked figure must not
 * pass into the card as if the reader had typed it (the box then stays blank).
 */
export function homesteadBaseRate(parameters: ParameterSet): number | null {
  const p = parameters.parameters.get('tax.homestead_base_rate');
  if (p === undefined || p.citation.verified !== true) return null;
  return typeof p.value === 'number' && Number.isFinite(p.value) ? p.value : null;
}

/** The selected mode's base homestead rate: the example set's, or the live year file's; null when there is none. */
export function yearBaseRate(mode: Mode, liveParameters: readonly RawParameterSet[]): number | null {
  if (mode.kind === 'example') return homesteadBaseRate(exampleParameters());
  const set = liveParameters.find((p) => p.fiscal_year === mode.year && (p.file === undefined || MAIN_FORMULA_FILE.test(p.file)));
  return set === undefined ? null : homesteadBaseRate(toParameterSet(set));
}

/**
 * The year's property yield (dollars a $1.00 tax rate raises per pupil), the what-if the foundation card's yield box
 * starts at (owner's decision, 2026-12-21: there is no supplemental yield in law yet). Null when the set has none,
 * has not checked it, or carries it only as a forecast; an unchecked figure must not pass into the card as typed.
 */
export const PROPERTY_YIELD_KEY = 'yield.property_dollar_equivalent';
export function propertyYield(parameters: ParameterSet): number | null {
  const p = parameters.parameters.get(PROPERTY_YIELD_KEY);
  if (p === undefined || p.citation.verified !== true) return null;
  return typeof p.value === 'number' && Number.isFinite(p.value) && p.value > 0 ? p.value : null;
}

/** The selected mode's property yield: the example set's, or the live year file's; null when there is none. */
export function yearYield(mode: Mode, liveParameters: readonly RawParameterSet[]): number | null {
  if (mode.kind === 'example') return propertyYield(exampleParameters());
  const set = liveParameters.find((p) => p.fiscal_year === mode.year && (p.file === undefined || MAIN_FORMULA_FILE.test(p.file)));
  return set === undefined ? null : propertyYield(toParameterSet(set));
}

/** What the yield box says under it while it still holds the year's starting figure. */
export function yieldStartNote(value: number): string {
  return `Starts at this year’s property yield, $${value.toLocaleString('en-US')}. The State has not set a yield for extra spending under the new formula, so this is a what-if. You can change it.`;
}

const SYNTHETIC_CITATION = {
  statute: 'SYNTHETIC TEST FIXTURE: not a statutory value and not Vermont law',
  session_law: null,
  source_url: null,
  quote: null,
  verified: true,
  verified_date: '2000-01-01',
  verified_by: 'illustrative example',
} as const;

// The Example mode's parameters. Exported so a test can run the same
// computation the island runs: the keys here MUST match every key the engine
// reads, because a single missing key makes lookup() throw MissingParameterError
// mid-walkthrough, and the throw lands inside recompute() after the example
// banner is shown -- so the banner would flip to Example while the previous
// (real) walkthrough stayed frozen on screen. The keys are kept in lockstep with
// a real fyNNNN.yaml file's parameter keys; only the values are synthetic round
// numbers, chosen so a reader can check the arithmetic by hand.
export function exampleParameters(): ParameterSet {
  const entries: Array<[string, number | boolean | null, string, string]> = [
    ['membership.long_term_membership_years', 2, 'years', 'the averaging window'],
    ['membership.hold_harmless_applies', false, 'boolean', 'whether the hold harmless floor applies'],
    // Grade weights are ADDITIVE increments on a base count of 1, so a grades
    // 9-12 weight of 1 makes a secondary pupil count as 2 -- the "high-school
    // weight of exactly 2" the mode's banner promises.
    ['weights.grade.prekindergarten', 0, 'multiplier', 'the prekindergarten weight'],
    ['weights.grade.kindergarten_through_5', 0, 'multiplier', 'the kindergarten-through-5 weight'],
    ['weights.grade.6_through_8', 0.5, 'multiplier', 'the grades 6-8 weight'],
    ['weights.grade.9_through_12', 1, 'multiplier', 'the grades 9-12 weight'],
    ['weights.poverty_185_fpl', 0.5, 'multiplier', 'the poverty weight'],
    ['weights.english_learner', 0.5, 'multiplier', 'the English learner weight'],
    // Every sparsity band, because the user can change density and the engine
    // reads whichever band that density falls into.
    ['weights.sparsity.density_under_36', 0.1, 'multiplier', 'the sparsity weight under 36 per sq mi'],
    ['weights.sparsity.density_36_to_55', 0.05, 'multiplier', 'the sparsity weight 36-55 per sq mi'],
    ['weights.sparsity.density_55_to_100', 0, 'multiplier', 'the sparsity weight 55-100 per sq mi'],
    ['weights.small_school.density_ceiling', 50, 'count', 'the small-school density ceiling'],
    ['weights.small_school.enrollment_under_100', 0.2, 'multiplier', 'the small-school weight under 100'],
    ['weights.small_school.enrollment_100_to_250', 0.1, 'multiplier', 'the small-school weight 100-250'],
    ['tax.homestead_base_rate', 1, 'rate_per_100', 'the homestead base rate'],
    ['tax.nonhomestead_base_rate', 1.5, 'rate_per_100', 'the nonhomestead base rate'],
    ['tax.spending_adjustment_floor', 1, 'ratio', 'the spending adjustment floor'],
    // The engine reads the excess-spending threshold as a multiple of the
    // statewide average (see excessSpending in the model), so the example states
    // it that way: a round 1.2 against a round $20,000 average gives a $24,000
    // threshold a reader can check by hand.
    ['tax.excess_spending_threshold_ratio', 1.2, 'ratio', 'the excess spending threshold, as a multiple of the statewide average'],
    ['tax.excess_spending_capital_reserve_multiplier', 1.5, 'multiplier', 'the capital reserve add-on multiplier'],
    ['tax.income_percentage_target', 0.02, 'ratio', 'the income percentage target'],
    ['yield.property_dollar_equivalent', 10_000, 'usd_per_pupil', 'the property yield'],
    ['yield.income_dollar_equivalent', 20_000, 'usd_per_pupil', 'the income yield'],
    ['tax.statewide_adjustment', 1, 'ratio', 'the statewide adjustment'],
  ];

  const parameters = new Map<string, Parameter>();
  for (const [key, value, unit, description] of entries) {
    parameters.set(key, {
      key,
      value,
      unit,
      description,
      citation: SYNTHETIC_CITATION,
      applies_to: null,
      range: null,
      contingent: false,
      is_law: true,
      structural_note: null,
    });
  }
  // The statewide average is a published input, not a rule, so it rides in the
  // set's inputs -- the same slot the live year files use. Giving the example a
  // round synthetic figure lets this mode both auto-fill the field and show a
  // completed excess-spending step, while its SYNTHETIC citation keeps it from
  // ever reading as a real Vermont figure.
  const inputs = new Map<string, PublishedInput>([
    [
      STATEWIDE_AVERAGE_KEY,
      {
        key: STATEWIDE_AVERAGE_KEY,
        value: 20_000,
        unit: 'usd_per_pupil',
        description: 'the statewide average district per pupil education spending',
        citation: SYNTHETIC_CITATION,
      },
    ],
  ]);
  return {
    fiscal_year: 2027,
    status: 'draft',
    note: 'ILLUSTRATIVE EXAMPLE. Not Vermont law.',
    parameters,
    inputs,
  };
}

// --------------------------------------------------------------------------
// Rendering
// --------------------------------------------------------------------------

// The status labels and classes live in `wizard/status.ts` (the wizard's math
// box reads them without this whole tool); exported from here as before.
export { STATUS_CLASS, STATUS_LABEL };

// An estimate from a "use suggestion" checkbox gets its own wording, so the
// reader can tell it from an estimate the engine made from a parameter range.
// A figure built on a range's lower limit gets a warning of its own, which
// wins over both: the real number may be well away from it.
export function statusLabel(node: CalcNode): string {
  if (node.status === 'estimated') {
    if (node.blockers.some((b) => b.kind === 'lower_limit_input')) return 'lower limit estimate';
    if (!node.blockers.some((b) => b.kind === 'estimated_parameter')) return 'estimated (from suggestion)';
  }
  return STATUS_LABEL[node.status];
}

export function statusClass(node: CalcNode): string {
  if (node.status === 'estimated' && node.blockers.some((b) => b.kind === 'lower_limit_input')) return 'lower-limit';
  return STATUS_CLASS[node.status];
}

function el(tag: string, className?: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Rewrite the grade-entry legends and labels to name the two membership years
// for the selected fiscal year. The markup carries `data-adm-slot="0"` on every
// span that should show the earlier year and `"1"` on every span for the later
// year; this is the one place that fills them in, so the form always agrees with
// the fiscal year the walkthrough is computing.
function setAdmYearLabels(earlierYear: number, laterYear: number): void {
  const byYear: Record<string, number> = { '0': earlierYear, '1': laterYear };
  for (const span of document.querySelectorAll<HTMLElement>('[data-adm-slot]')) {
    const year = byYear[span.dataset.admSlot ?? ''];
    if (year !== undefined) span.textContent = `FY${year}`;
  }
}

export function renderWalkthrough(root: CalcNode, container: HTMLElement): void {
  container.replaceChildren();
  const list = el('ol', 'walkthrough');

  for (const { depth, node } of toSteps(root)) {
    const item = el('li', 'step');
    item.style.paddingLeft = `${1 + depth * 0.9}rem`;

    // The step's header (label, status, value) is always visible; its
    // explanation and sources fold away behind a native disclosure, so the
    // resting view is a clean list of steps and the work is one click away.
    const disclosure = el('details', 'step-disclosure');
    const head = el('summary', 'step-head');
    head.append(el('span', 'step-label', node.label));
    head.append(el('span', `tag ${statusClass(node)}`, statusLabel(node)));
    head.append(el('span', 'step-value', formatValue(node.value, node.unit)));
    const stepBand = formatRange(node.range, node.unit);
    if (stepBand) head.append(el('span', 'step-range', `range ${stepBand}`));
    disclosure.append(head);

    const detail = el('div', 'step-detail');
    detail.append(el('p', 'step-explanation', node.explanation));

    for (const parameter of node.parameters) {
      const cite = el('p', 'step-citation');
      cite.append(document.createTextNode('Parameter: '));
      const code = el('code', undefined, parameter.key);
      cite.append(code);
      cite.append(document.createTextNode(`, ${parameter.citation.statute}`));
      if (!parameter.citation.verified) {
        cite.append(document.createTextNode(' '));
        cite.append(el('span', 'tag unverified', 'not verified'));
      }
      detail.append(cite);
    }

    for (const note of node.notes) detail.append(el('p', 'step-citation', note));

    disclosure.append(detail);
    item.append(disclosure);
    list.append(item);
  }

  container.append(list);
}

/**
 * One blocking item, named and annotated with its estimation range.
 *
 * A blocker's `ref` is the parameter (or input) key, so we lead with it: a
 * reader who only skims wants to know *which* figure is at issue before reading
 * why. A range is what turns a blank into an estimate, so each item reports
 * whether one has been supplied and, if so, its values. Three states matter and
 * must not collapse: no range (nothing to estimate from), a range that still
 * lacks the central value estimation needs, and a range with a central value
 * the engine is already using to carry the figure as an estimate.
 */
function blockerItem(b: Blocker, byKey: Map<string, Parameter>): HTMLElement {
  const li = el('li');
  li.append(el('code', 'blocker-name', b.ref));
  li.append(document.createTextNode(`: ${b.detail}`));

  const param = byKey.get(b.ref);
  const band = param ? formatRange(param.range, param.unit as Unit) : null;
  const range = el('p', 'blocker-range');
  if (band && param?.range?.central !== null && param?.range?.central !== undefined) {
    range.textContent =
      `A range has been supplied: ${band}, central ${formatValue(param.range.central, param.unit as Unit)}. The engine uses that central value to carry this figure as an estimate until a number is published.`;
  } else if (band) {
    range.textContent =
      `A range has been supplied: ${band}. It has no central value yet, so it cannot be estimated until one is set.`;
  } else {
    range.textContent =
      'No range has been supplied; one is needed before this item can be estimated.';
  }
  li.append(range);
  return li;
}

/** The plans for the district now loaded, so an empty box can say whether the source has a figure. */
let districtPlans: Partial<Record<string, InputPlan>> | null = null;

function renderBlockers(root: CalcNode, container: HTMLElement): void {
  container.replaceChildren();
  if (root.blockers.length === 0) return;

  const byKey = new Map(collectParameters(root).map((p) => [p.key, p]));

  const box = el('div', 'notice blocking');
  box.append(el('strong', undefined, `${root.blockers.length} thing(s) stand between this scenario and a number`));

  const estimated = root.blockers.filter((b) => b.kind === 'estimated_parameter');
  const suggested = root.blockers.filter((b) => b.kind === 'estimated_input');
  const lowerLimits = root.blockers.filter((b) => b.kind === 'lower_limit_input');
  const contingent = root.blockers.filter((b) => b.kind === 'contingent_parameter');
  const unverified = root.blockers.filter((b) => b.kind === 'unverified_parameter');
  const missing = root.blockers.filter((b) => b.kind === 'missing_input');
  const undetermined = root.blockers.filter((b) => b.kind === 'undetermined_determination');
  const terminal = root.blockers.filter((b) => b.kind === 'not_computable');

  if (estimated.length > 0) {
    box.append(
      el(
        'p',
        undefined,
        `${estimated.length} figure(s) are carried as an estimate from a stated range because no number has been published. The scenario still produces a value, but it is labeled an estimate.`,
      ),
    );
    const ul = el('ul');
    for (const b of estimated) ul.append(blockerItem(b, byKey));
    box.append(ul);
  }

  if (lowerLimits.length > 0) {
    box.append(
      el(
        'p',
        undefined,
        `${lowerLimits.length} figure(s) use the lowest count the range allows. The real count may be higher, so any answer built on it could be off.`,
      ),
    );
    const ul = el('ul');
    for (const b of lowerLimits) {
      const li = el('li');
      li.append(el('code', 'blocker-name', b.ref), document.createTextNode(`: ${b.detail}`));
      ul.append(li);
    }
    box.append(ul);
  }

  if (suggested.length > 0) {
    box.append(
      el(
        'p',
        undefined,
        `${suggested.length} figure(s) were filled in from a suggestion, not a reported number. The math still runs, but the answer is an estimate.`,
      ),
    );
    const ul = el('ul');
    for (const b of suggested) {
      const li = el('li');
      li.append(el('code', 'blocker-name', b.ref), document.createTextNode(`: ${b.detail}`));
      ul.append(li);
    }
    box.append(ul);
  }

  if (contingent.length > 0) {
    box.append(
      el(
        'p',
        undefined,
        `${contingent.length} item(s) depend on legislation that has not been enacted, so they are shown as a band rather than a single number.`,
      ),
    );
    const ul = el('ul');
    for (const b of contingent) ul.append(blockerItem(b, byKey));
    box.append(ul);
  }

  if (unverified.length > 0) {
    box.append(
      el(
        'p',
        undefined,
        `${unverified.length} statutory parameter(s) have not been verified against current statute text. This is outstanding work on our side, not a gap in anyone's published data.`,
      ),
    );
    const ul = el('ul');
    for (const b of unverified) ul.append(blockerItem(b, byKey));
    box.append(ul);
  }

  // Only a blank input is a box on this form. A parameter with no value for the
  // year, or a sum that could not be done, is missing too but has no box.
  const emptyBoxes = missing.filter(isUnfilledInput);
  const notOnFile = missing.filter((b) => !isUnfilledInput(b));

  if (emptyBoxes.length > 0) {
    box.append(
      el(
        'p',
        undefined,
        `${emptyBoxes.length} box(es) are still empty. Fill them in, or tick a suggestion where one is offered.`,
      ),
    );
    const ul = el('ul');
    for (const b of emptyBoxes) {
      const li = el('li');
      li.append(el('code', 'blocker-name', b.ref), document.createTextNode(`: ${emptyBoxCopy(b.ref, districtPlans)}`));
      ul.append(li);
    }
    box.append(ul);
  }

  if (notOnFile.length > 0) {
    box.append(el('p', undefined, `${notOnFile.length} figure(s) the math needs could not be found or worked out.`));
    const ul = el('ul');
    for (const b of notOnFile) ul.append(blockerItem(b, byKey));
    box.append(ul);
  }

  if (undetermined.length > 0) {
    box.append(
      el(
        'p',
        undefined,
        `${undetermined.length} item(s) wait on a decision the State has not made. Nobody has failed to publish these. There is nothing yet to publish.`,
      ),
    );
    const ul = el('ul');
    for (const b of undetermined) ul.append(blockerItem(b, byKey));
    box.append(ul);
  }

  if (terminal.length > 0) {
    box.append(
      el(
        'p',
        undefined,
        `${terminal.length} item(s) cannot be answered from public data at all. These are final answers, not outstanding work. No further effort here can turn them into figures.`,
      ),
    );
    const ul = el('ul');
    for (const b of terminal) ul.append(blockerItem(b, byKey));
    box.append(ul);
  }

  container.append(box);
}

function renderCitations(root: CalcNode, container: HTMLElement): void {
  container.replaceChildren();
  const parameters = collectParameters(root);
  if (parameters.length === 0) return;

  const table = el('table');
  const thead = el('thead');
  thead.innerHTML = '<tr><th scope="col">Parameter</th><th scope="col">Value</th><th scope="col">Authority</th><th scope="col">Verified</th></tr>';
  table.append(thead);

  const tbody = el('tbody');
  for (const p of parameters) {
    const row = el('tr');
    const key = el('td');
    key.append(el('code', undefined, p.key));
    row.append(key);
    row.append(el('td', 'numeric', p.value === null ? '—' : String(p.value)));
    row.append(el('td', undefined, p.citation.statute));
    const verified = el('td');
    verified.append(
      p.citation.verified
        ? el('span', 'tag ok', p.citation.verified_date ?? 'verified')
        : el('span', 'tag unverified', 'not verified'),
    );
    row.append(verified);
    tbody.append(row);
  }
  table.append(tbody);

  const wrap = el('div', 'scroll-x');
  wrap.append(table);
  container.append(wrap);
}

function renderAssumptions(container: HTMLElement): void {
  container.replaceChildren();
  const table = el('table');
  const thead = el('thead');
  thead.innerHTML = '<tr><th scope="col">Assumption</th><th scope="col">Default</th><th scope="col">Why this default</th></tr>';
  table.append(thead);

  const tbody = el('tbody');
  for (const a of defaultAssumptions()) {
    const row = el('tr');
    row.append(el('td', undefined, a.label));
    row.append(el('td', 'numeric', String(a.value)));
    row.append(el('td', undefined, a.rationale));
    tbody.append(row);
  }
  table.append(tbody);

  const wrap = el('div', 'scroll-x');
  wrap.append(table);
  container.append(wrap);
}

function renderStudentSummary(membership: MembershipResult, container: HTMLElement): void {
  container.replaceChildren();
  for (const section of studentSummarySections(membership)) {
    container.append(el('h3', 'student-summary-heading', section.heading));
    const dl = el('dl', 'facts');
    for (const row of section.rows) {
      dl.append(el('dt', undefined, row.label));
      const dd = el('dd');
      dd.append(el('span', 'fact-value', formatValue(row.node.value, row.node.unit)), ' ');
      dd.append(el('span', `tag ${statusClass(row.node)}`, statusLabel(row.node)));
      const factBand = formatRange(row.node.range, row.node.unit);
      if (factBand) dd.append(el('span', 'fact-range', ` (range ${factBand})`));
      dl.append(dd);
    }
    container.append(dl);
  }
}

// --------------------------------------------------------------------------
// Wiring
// --------------------------------------------------------------------------

function numberField(id: string): number | null {
  const element = document.getElementById(id) as HTMLInputElement | null;
  if (!element) return null;
  if (element.value.trim() === '') return null;
  const value = Number(element.value);
  return Number.isFinite(value) ? value : null;
}

// Read every shareable field's current value into a Scenario keyed by DOM id.
// Reads `.value`, which works for both the <input> fields and the <select>
// mode picker. Blank fields are omitted, so the link carries only what the
// user actually entered.
function readScenario(): Scenario {
  const scenario: Scenario = {};
  for (const { id } of SHARE_FIELDS) {
    const element = document.getElementById(id) as
      | HTMLInputElement
      | HTMLSelectElement
      | null;
    if (element && element.value.trim() !== '') scenario[id] = element.value;
  }
  return scenario;
}

// Write a decoded Scenario back into the form. Only fields the scenario carries
// are touched, so a partial link leaves the untouched fields at their HTML
// defaults. Setting a <select> to a value with no matching option is a no-op in
// the browser, so a link naming a fiscal year that is no longer built simply
// leaves the picker on its default -- recompute() then reports honestly that no
// parameter file is available rather than inventing one.
function applyScenario(scenario: Scenario): void {
  for (const { id } of SHARE_FIELDS) {
    const value = scenario[id];
    if (value === undefined) continue;
    const element = document.getElementById(id) as
      | HTMLInputElement
      | HTMLSelectElement
      | null;
    if (element) element.value = value;
  }
}

/** What one `recompute()` worked out, for the wizard's math boxes. */
export interface ModelResult {
  ctx: EngineContext;
  /** The membership roots (the weighted total and the four student-summary totals), then the billed rate. */
  roots: CalcNode[];
  billed: CalcNode;
  /**
   * The foundation compare card's tree, FY2030 to FY2034, built on the same
   * context; null when there is no foundation set (the card hides). Its roots
   * are not in `roots`: five years of same-keyed nodes would repeat rows.
   */
  compare: FoundationResult | null;
  /** The projection `compare` was built on; null on today's counts. */
  projection: ProjectionInUse | null;
  /** True while AOE's long-term counts are in use (a loaded FY2026 district with no band or State-placed box edited). */
  stateCounts: boolean;
}

/** The foundation parameter file and the BEA price series, as the page hands them in. */
export interface FoundationData {
  set: RawParameterSet | null;
  series: DeflatorRecord | null;
  /** Projected students by district, on the page with the student-counts switch. */
  projections?: TownProjections | null;
}

/** What the page can ask of the tool after it starts. */
export interface ModelTool {
  /** Forget any loaded district (picker, notes, suggestions, estimates). Returns whether one was loaded. */
  resetDistrict(): boolean;
  /** The page's choices and its last result, for the exports; null before the first result. */
  exportState(): FoundationExportState | null;
}

/** What the foundation page's exports read from the live page (report-model.ts and the report link). */
export interface FoundationExportState {
  /** Every shareable box that is not blank, by DOM id (what a share link carries). */
  scenario: Scenario;
  /** The boxes that hold an estimate (a ticked suggestion, or one a link marked so). */
  estimated: Set<string>;
  /** The estimate boxes that hold a range's lower limit. */
  lowerLimits: Set<string>;
  /** How each estimate box's figure was worked out, by DOM id. */
  estimates: Map<string, InputEstimate>;
  /** The boxes whose number the page last filled from the State's files (a prefill), by DOM id. */
  filled: Set<string>;
  /** The district loaded in the picker, or null. */
  district: string | null;
  mode: Mode;
  result: ModelResult;
  computed: ModelComputed;
  /** Where the density box's State figure comes from in this mode's year (combiner.json); null in the example or with none. */
  densitySource: DistrictDensitySource | null;
  /** The State load the run used (`stateLoadInEffect`); null when none applies. */
  stateLoad: StateLoad | null;
}

export function initModelTool(
  liveParameters: RawParameterSet[],
  resolvedAdmData: ResolvedAdmData = { entities: {} },
  combinerData: CombinerData = { fiscal_year: 2026, districts: {}, towns: {}, sus: {}, groupings: [] },
  aoeCounts: AoeCountsData | null = null,
  hooks: {
    onResult?: (r: ModelResult) => void;
    onClear?: () => void;
    /** A box was filled by the page, not typed: a ticked suggestion or a prefill. Ids only, never values. */
    onFieldSet?: (id: string, source: 'suggestion' | 'prefill') => void;
    /** The visitor picked a district in the wizard's picker (never from a shared link). */
    onDistrictPicked?: (entity: string) => void;
  } = {},
  foundation: FoundationData = { set: null, series: null },
  /** The two school years a suggested small school's enrollment averages (small-sparse.json); null when unknown. */
  schoolYears: SchoolYears = null,
): ModelTool {
  // Where each box's number last came from, for the foundation page's exports (exportState().filled):
  // a page prefill or a ticked suggestion (recorded here, around the page's own hook, which still gets
  // exactly the calls it got before), or the visitor's typing (the listeners near the end).
  const origins = new Map<string, 'prefill' | 'suggestion' | 'typed'>();
  const pageFieldSet = hooks.onFieldSet;
  hooks = {
    ...hooks,
    onFieldSet: (id, source) => {
      origins.set(id, source);
      if (pageFieldSet) pageFieldSet(id, source);
    },
  };
  const modeSelect = document.getElementById('parameter-mode') as HTMLSelectElement | null;
  const walkthrough = document.getElementById('walkthrough');
  const blockers = document.getElementById('blockers');
  const citations = document.getElementById('citations');
  const assumptions = document.getElementById('assumptions');
  const exampleWarning = document.getElementById('example-warning');
  const adjustedNotice = document.getElementById('adjusted-notice');
  const summary = document.getElementById('summary');
  const studentSummary = document.getElementById('student-summary');
  const fy2025Total = document.getElementById('fy2025-total');
  const fy2026Total = document.getElementById('fy2026-total');
  const priorYearGroup = document.getElementById('prior-year-group');

  if (!walkthrough || !blockers || !citations || !assumptions || !summary) return { resetDistrict: () => false, exportState: () => null };

  // Which wizard page sent the event (`/model/` and `/model/foundation/` send the same events);
  // left off on a page without a wizard page id.
  const wizardPage = document.querySelector<HTMLElement>('[data-wizard]')?.dataset.page;

  renderAssumptions(assumptions);

  // The excess spending boxes are built with the FY2027-and-earlier wording;
  // an Act 169 year (FY2028 on) swaps in the new wording, and switching back
  // restores the built markup (see excess-spending-copy.ts).
  const statewideHelp = document.getElementById('statewide-avg')?.nextElementSibling ?? null;
  const showExcessSpendingCopy = excessSpendingLabeller({
    averageLabel: document.querySelector<HTMLElement>('label[for="statewide-avg"]'),
    averageHelp: statewideHelp?.classList.contains('field-help') ? statewideHelp : null,
    bondLabel: document.querySelector<HTMLElement>('label[for="bond-exclusion"]'),
  });

  // Build the picker from the parameter sets themselves: one option per live
  // fiscal year (newest first), then the example. The default is the newest
  // year with every number checked (defaultLiveYear). Nothing here names a
  // year, so adding a year file to the build makes it selectable with no
  // change to this file.
  const sets = liveSets(liveParameters);
  if (modeSelect) {
    modeSelect.replaceChildren();
    // Each year with AOE counts for it and the year before also gets an
    // "adjusted" option right under it (see adjusted-mode.ts).
    for (const o of liveModeOptions(sets.map((set) => ({ fiscal_year: set.fiscal_year, label: liveLabel(set) })))) {
      modeSelect.append(new Option(o.text, o.value));
    }
    const example = document.createElement('option');
    example.value = 'example';
    example.textContent = 'Example (not real Vermont law)';
    modeSelect.append(example);
    // Open on the newest fully checked year (a shared link below can still pick another).
    const opening = defaultLiveYear(sets);
    if (opening !== null) modeSelect.value = String(opening);
  }

  // A plain tally of the grade-band counts typed for one year, shown inside its
  // fieldset. Independent of the parameter set, so it runs at the top of every
  // recompute and stays honest about blanks: one empty band leaves the year's
  // total unknown rather than reporting a partial sum as a headcount.
  const showYearTotal = (element: HTMLElement | null, ids: readonly string[]): void => {
    if (!element) return;
    const total = enteredYearTotal(ids.map((id) => numberField(id)));
    element.textContent =
      total === null
        ? 'Total entered: — (enter all four grades)'
        : `Total entered: ${formatValue(total, 'pupils')} students`;
  };

  // Fields filled from a "use suggestion" checkbox (or marked so in a shared
  // link), each with how its value was worked out. The engine labels them as
  // estimates; typing in the field or unticking the box removes the mark.
  const estimates = new Map<string, InputEstimate>();
  const BAND_FIELD: Record<string, string> = {
    prekindergarten: 'prek', kindergarten_through_5: 'k5', grades_6_through_8: 'g68', grades_9_through_12: 'g912',
  };

  // Where the current scenario came from, for the one-per-visit
  // model_result_viewed event. Only a visitor's own input, a prefill or a shared
  // link can produce a computed rate, so loading a blank form records nothing.
  let scenarioSource: 'blank' | 'prefill' | 'shared_link' = 'blank';
  let resultViewedSent = false;

  // AOE's weighted ADM for the district and year the reader loaded (`year`, null when none is
  // loaded), or `published` null when AOE has none. Set by applyAdmPrefill. It shows only in a live
  // mode of that year (aoeFigureApplies), so a later move to another year or the example drops it.
  let aoeWeightedAdm: { year: number | null; published: number | null } = { year: null, published: null };

  // AOE's published parts for the FY2026 district the reader loaded, and what the load wrote into
  // the count's boxes; null when none applies. Every decision is in state-parts.ts: a district load
  // records it (stateLoadFor), an FY2026 plain <-> adjusted switch rebuilds it
  // (stateLoadAfterModeSwitch), any other year change, another load and a Start card clear it.
  // computeModel ignores it outside its own year (stateLoadInEffect).
  let stateLoad: StateLoad | null = null;
  const loadData: DistrictLoadData = { resolved: resolvedAdmData, combiner: combinerData, aoeCounts, sets };

  // The note above the result about hidden grade bands. It follows the form:
  // it names only the bands whose boxes are still empty. While AOE's long-term
  // counts are in use the band boxes are not read, so there is no note
  // (blockedBandsNote); recompute passes the run's `stateCounts`.
  let admPlan: PrefillPlan = { kind: 'none' };
  const refreshBlockedNote = (stateCounts = false): void => {
    const box = document.getElementById('blocked-bands');
    if (!box) return;
    const filled = new Set<string>();
    for (const [band, prefix] of Object.entries(BAND_FIELD)) {
      for (const slot of ['1', '2']) {
        if (numberField(`${prefix}-${slot}`) !== null) filled.add(`${band}:${slot}`);
      }
    }
    const text = blockedBandsNote(blockedBandsText(admPlan, filled), stateCounts);
    box.textContent = text ?? '';
    box.hidden = text === null;
  };

  /** A box's text by its id, as computeModel reads it; null when the box is not on the page. */
  const readBox = (id: string): string | null => (document.getElementById(id) as HTMLInputElement | null)?.value ?? null;
  /** The last run that worked something out, for exportState(); null before the first, or with no parameter file. */
  let lastResult: { computed: ModelComputed; mode: Mode } | null = null;

  /** A note as a paragraph: its words, then the link words before a link, then a full stop. */
  const townNoteParagraph = (note: SharedTownNote, cls: string): HTMLElement => {
    const p = el('p', cls, `${note.text} ${note.lead} `);
    const link = document.createElement('a');
    link.textContent = note.link;
    link.href = `${import.meta.env.BASE_URL.replace(/\/$/, '')}${note.path}`;
    p.append(link, '.');
    return p;
  };
  // The note for a town the State also bills through other districts, and the Tax Department's
  // published rate for a town it bills through the loaded district alone (state-parts.ts decides
  // both; at most one shows). Each is written under the Result step's rates and copied into the
  // new-formula card beside "Your rate as billed today"; null clears the card's copy.
  const townPickFor = (mode: Mode): SharedTownPick => {
    const entity = (document.getElementById('load-entity') as HTMLSelectElement | null)?.value ?? '';
    const picker = document.getElementById('cla-town') as HTMLSelectElement | null;
    return {
      mode,
      loaded: admPlan.kind === 'fill' && entity !== '' ? { entity, year: Number(admPlan.mode) } : null,
      townPick: picker && !picker.hidden ? picker.selectedIndex : -1,
    };
  };
  const showCardTownLines = (rateLine: StateRateLine | null, note: SharedTownNote | null): void => {
    const card = document.querySelector<HTMLElement>('[data-shared-town-note]');
    if (!card) return;
    card.replaceChildren(
      ...(rateLine === null ? [] : [el('p', 'foundation-small state-rate-line', rateLine.text)]),
      ...(note === null ? [] : [townNoteParagraph(note, 'foundation-small')]),
    );
    card.hidden = rateLine === null && note === null;
  };

  // The band note under the density box (decision Q5; runDensityBandNote decides). Made here, so the
  // built page does not change; the box's field is a flex column, so it is a line of its own.
  const densityBandBox = ((): HTMLElement | null => {
    const note = document.querySelector<HTMLElement>('[data-input-note="density"]');
    if (!note) return null;
    const box = el('small', 'adm-source');
    box.dataset.densityBandNote = '';
    box.hidden = true;
    note.after(box);
    return box;
  })();
  const showDensityBandNote = (text: string | null): void => {
    if (!densityBandBox) return;
    densityBandBox.textContent = text ?? '';
    densityBandBox.hidden = text === null;
  };

  // The student-counts switch (the foundation page only). The projection is for the district the counts
  // came from: the one loaded, or the one a link named, until another load, a Start card or a clear.
  const projectionBox = document.getElementById(SHARE_PROJECTION_ID) as HTMLInputElement | null;
  let linkedCounts: { district: string; year: number } | null = null;
  const loadedCounts = (): { district: string; year: number } | null => {
    const picker = document.getElementById('load-entity') as HTMLSelectElement | null;
    const district = picker?.value ?? '';
    return admPlan.kind === 'fill' && district !== '' ? { district, year: Number(admPlan.mode) } : linkedCounts;
  };
  const districtName = (slug: string): string => {
    const picker = document.getElementById('load-entity') as HTMLSelectElement | null;
    return [...(picker?.options ?? [])].find((o) => o.value === slug)?.text ?? 'this district';
  };
  const students = studentSource(
    document,
    () => districtOffer(foundation.projections ?? null, loadedCounts(), parseMode(modeSelect?.value), districtName),
    () => {
      const counts = loadedCounts();
      return counts !== null && counts === linkedCounts ? `This link uses our projection for ${districtName(counts.district)}.` : '';
    },
  );

  const recompute = (): void => {
    const mode = parseMode(modeSelect?.value);
    const useExample = mode.kind === 'example';
    const adjusted = mode.kind === 'live' && mode.adjusted;
    const townPick = townPickFor(mode);
    const townNote = sharedTownNote(townPick, combinerData);
    showCardTownLines(null, townNote);
    if (exampleWarning) exampleWarning.hidden = !useExample;
    if (adjustedNotice) adjustedNotice.hidden = !adjusted;
    for (const part of document.querySelectorAll<HTMLElement>('[data-adjusted-only]')) part.hidden = !adjusted;

    showYearTotal(fy2025Total, ['prek-1', 'k5-1', 'g68-1', 'g912-1']);
    showYearTotal(fy2026Total, ['prek-2', 'k5-2', 'g68-2', 'g912-2']);

    const selectedYear = mode.kind === 'live' ? mode.year : Number.NaN;
    const parameters = parametersFor(mode, liveParameters);

    // The two average-daily-membership years are the selected fiscal year and
    // the one before it (16 V.S.A. § 4001(7)). Both the form's grade-entry
    // legends/labels and the walkthrough's per-year steps read from this pair,
    // so the year the user is entering figures for tracks the picker instead of
    // sitting on whatever year was hardcoded when the form was written.
    const laterYear = parameters.fiscal_year;
    const earlierYear = laterYear - 1;
    setAdmYearLabels(earlierYear, laterYear);
    showExcessSpendingCopy(excessSpendingCopy(parameters));
    const adjustedYears = document.querySelector<HTMLElement>('[data-adjusted-years]');
    if (adjustedYears) {
      adjustedYears.textContent =
        `The first two count boxes are FY${laterYear}. The two "older year" boxes are FY${earlierYear}. ` +
        `The math uses the average of the two years for each count.`;
    }

    // Last year's weighted membership is only asked for where § 4010(e) binds;
    // the parameter file says whether it does. Hiding the field elsewhere keeps
    // an inert input off the form, and — because it is hidden, not just ignored —
    // a figure left over from a floor year cannot silently ride along into a year
    // the floor is off.
    const floorApplies =
      parameters.parameters.get('membership.hold_harmless_applies')?.value === true;
    if (priorYearGroup) priorYearGroup.hidden = !floorApplies;

    const projection = students?.sync() ?? null;
    if (projectionBox) projectionBox.value = projection === null ? '' : (loadedCounts()?.district ?? '');

    // The math itself lives in model-compute.ts (the foundation report page runs the same function).
    const computed = computeModel(readBox, { mode, parameters, foundation, estimates, stateLoad, projection });
    // After the run: the note hides while AOE's long-term counts are in use.
    refreshBlockedNote(computed?.result.stateCounts ?? false);
    showDensityBandNote(runDensityBandNote(computed, stateLoad, readBox('density') ?? ''));
    if (computed === null) {
      walkthrough.replaceChildren();
      if (studentSummary) studentSummary.replaceChildren();
      summary.textContent = 'No parameter file is available to compute with.';
      // The compare card must not keep the last year's numbers.
      hooks.onClear?.();
      lastResult = null;
      return;
    }
    const { membership, perPupil, rate } = computed;
    lastResult = { computed, mode };

    if (studentSummary) renderStudentSummary(membership, studentSummary);

    renderWalkthrough(rate.billedRate, walkthrough);
    renderBlockers(rate.billedRate, blockers);
    renderCitations(rate.billedRate, citations);

    summary.replaceChildren();
    const results: Array<[string, CalcNode]> = [
      ['Weighted long-term membership', membership.total],
      ['Education spending per weighted pupil', perPupil],
      ['Equalized homestead rate', rate.equalizedRate],
      ['Homestead rate as billed', rate.billedRate],
    ];
    const dl = el('dl', 'facts');
    // AOE's weighted count from the load, only in its own year; the old comparison lines only while
    // the count is not all the State's own (state-parts.ts decides both).
    const compareWithAoe = aoeFigureApplies(aoeWeightedAdm.year, mode) && showAdmComparison(computed.state, adjusted);
    for (const [label, node] of results) {
      dl.append(el('dt', undefined, label));
      const dd = el('dd');
      dd.append(document.createTextNode(formatValue(node.value, node.unit) + ' '));
      dd.append(el('span', `tag ${statusClass(node)}`, statusLabel(node)));
      const factBand = formatRange(node.range, node.unit);
      if (factBand) dd.append(el('span', 'fact-range', ` (range ${factBand})`));
      if (node === membership.total && compareWithAoe && adjusted) {
        dd.append(el('small', 'adm-source', ` ${adjustedAdmLine(aoeWeightedAdm.published)}`));
      } else if (node === membership.total && compareWithAoe) {
        const compare = weightedAdmComparison(node.value, aoeWeightedAdm.published);
        dd.append(el('small', 'adm-source', ` ${compare.text}`));
      }
      dl.append(dd);
    }
    summary.append(dl);
    // Right under the billed rate: the Tax Department's rate for a town the State bills through this
    // district alone, or the note for a town it also bills through others (stateRateLine / sharedTownNote).
    const rateLine = stateRateLine(townPick, rate.billedRate.value, combinerData);
    showCardTownLines(rateLine, townNote);
    if (rateLine !== null) summary.append(el('p', 'field-help state-rate-line', rateLine.text));
    if (townNote !== null) summary.append(townNoteParagraph(townNote, 'field-help shared-town-note'));

    // Which parts of the count are the State's own figures, said once under the result.
    const figuresLine = stateFiguresLine(computed.state, adjusted);
    if (figuresLine !== null) summary.append(el('p', 'state-figures', figuresLine));
    if (showLtwadmNote(computed.state, adjusted)) {
      const note = el('p', 'field-help state-figures-note', `${LTWADM_NOTE.text} `);
      const link = document.createElement('a');
      link.textContent = LTWADM_NOTE.link;
      link.href = `${import.meta.env.BASE_URL.replace(/\/$/, '')}${LTWADM_NOTE.path}`;
      note.append(link, '.');
      summary.append(note);
    }

    if (!resultViewedSent && rate.billedRate.value !== null) {
      resultViewedSent = true;
      const properties: EventMap['model_result_viewed'] = {
        source: useExample ? 'example' : scenarioSource,
        has_estimates: estimates.size > 0,
      };
      if (!useExample) properties.fiscal_year = selectedYear;
      if (adjusted) properties.adjusted = true;
      track('model_result_viewed', properties, { page: wizardPage });
    }

    hooks.onResult?.(computed.result);
  };

  // Offer the selected year's published statewide average, without ever
  // overwriting a figure the user typed. The decision lives in a pure, tested
  // helper; this is the DOM glue around it. It runs on year changes and once at
  // startup -- never on plain input, so a value the user is typing stands.
  const statewideField = document.getElementById('statewide-avg') as HTMLInputElement | null;
  let lastStatewideAutofill: number | null = null;
  const applyStatewidePrefill = (): void => {
    if (!statewideField) return;
    const published =
      modeSelect?.value === 'example'
        ? (exampleParameters().inputs.get(STATEWIDE_AVERAGE_KEY)?.value ?? null)
        : publishedStatewideAverage(
            liveParameters.find((p) => {
              const m = parseMode(modeSelect?.value);
              return m.kind === 'live' && p.fiscal_year === m.year;
            }),
          );
    const result = nextStatewideAverage(published, statewideField.value, lastStatewideAutofill);
    if (result !== null) {
      statewideField.value = result.field;
      if (result.field !== '') hooks.onFieldSet?.('statewide-avg', 'prefill');
      lastStatewideAutofill = result.autofilled;
    }
  };

  // The compare card's statewide rate box starts at the selected year's base
  // homestead rate, by the same rule as the statewide average: a blank box, or
  // one still holding the last fill, follows the year; a rate the reader typed
  // (or a shared link carried) stays. Only where the card can show.
  const foundationRateField = document.getElementById('foundation-rate') as HTMLInputElement | null;
  let lastFoundationRateAutofill: number | null = null;
  const applyFoundationRatePrefill = (): void => {
    if (!foundationRateField) return;
    const m = parseMode(modeSelect?.value);
    if (m.kind !== 'example' && foundation.set === null) return;
    const result = nextStatewideAverage(
      yearBaseRate(m, liveParameters),
      foundationRateField.value,
      lastFoundationRateAutofill,
    );
    if (result !== null) {
      foundationRateField.value = result.field;
      if (result.field !== '') hooks.onFieldSet?.('foundation-rate', 'prefill');
      lastFoundationRateAutofill = result.autofilled;
    }
  };
  // The card's yield box starts at the selected year's property yield, by the same rule (a what-if the owner chose).
  const foundationYieldField = document.getElementById('foundation-yield') as HTMLInputElement | null;
  let lastFoundationYieldAutofill: number | null = null;
  let yieldNote: HTMLElement | null = null;
  const applyFoundationYieldPrefill = (): void => {
    if (!foundationYieldField) return;
    const m = parseMode(modeSelect?.value);
    if (m.kind !== 'example' && foundation.set === null) return;
    const result = nextStatewideAverage(yearYield(m, liveParameters), foundationYieldField.value, lastFoundationYieldAutofill);
    if (result !== null) {
      foundationYieldField.value = result.field;
      if (result.field !== '') hooks.onFieldSet?.('foundation-yield', 'prefill');
      lastFoundationYieldAutofill = result.autofilled;
    }
    // The note shows only while the box holds the starting figure.
    if (yieldNote === null && foundationYieldField.parentElement) {
      yieldNote = document.createElement('small');
      yieldNote.className = 'adm-source';
      foundationYieldField.after(yieldNote);
    }
    if (yieldNote) {
      const holds = lastFoundationYieldAutofill !== null && foundationYieldField.value === String(lastFoundationYieldAutofill);
      yieldNote.textContent = holds ? yieldStartNote(lastFoundationYieldAutofill as number) : '';
    }
  };
  /** Every box the selected year fills: the statewide average, the card's statewide rate and its yield. */
  const applyYearPrefills = (): void => {
    applyStatewidePrefill();
    applyFoundationRatePrefill();
    applyFoundationYieldPrefill();
  };

  // Load-a-district ADM prefill. Unlike statewide-avg (which starts blank), the
  // eight grade inputs ship with non-blank illustrative defaults (prek-1=10,
  // k5-1=100, ...) so a first-time visitor sees a complete walkthrough. That
  // means "field.value !== ''" cannot stand in for "the user typed this" --
  // every field would look user-owned before the user ever touches the form.
  // So editedness is tracked directly: an `input` listener on each of the eight
  // fields records a real keystroke. Setting `field.value = …` from code does
  // not dispatch `input` in the browser (the existing statewide/scenario-link
  // prefills already rely on this -- they call recompute() by hand rather than
  // relying on the form's `input` listener), so the set only ever gains an id
  // through the user's own typing, never through our own writes below.
  const entities = resolvedAdmData.entities ?? {};
  const loadEntity = document.getElementById('load-entity') as HTMLSelectElement | null;
  const loadYear = document.getElementById('load-year') as HTMLSelectElement | null;
  const loadStatus = document.getElementById('load-status');
  const admFieldIds = Object.values(BAND_FIELD).flatMap((prefix) => [`${prefix}-1`, `${prefix}-2`]);
  const userEditedAdm = new Set<string>();
  for (const id of [...admFieldIds, 'spending', 'act84-decrease', 'fy2025-spending', ...DISTRICT_INPUT_IDS]) {
    document.getElementById(id)?.addEventListener('input', () => userEditedAdm.add(id));
  }

  // The "use suggestion" checkbox under a field that has a suggestion but no
  // figure. Ticking it fills the field with the suggested value and marks it
  // as an estimate; unticking it blanks the field again. Typing a number of
  // your own unticks it, since the field then holds your figure.
  const suggestions = new Map<string, Suggestion>();
  const suggestionBox = (id: string): HTMLLabelElement | null =>
    document.querySelector<HTMLLabelElement>(`[data-use-suggestion="${id}"]`);
  // Boxes whose suggestion is the State's own count (see InputPlan.reported).
  const reportedSuggestions = new Set<string>();
  const setSuggestion = (id: string, use: Suggestion | undefined): void => {
    estimates.delete(id);
    reportedSuggestions.delete(id);
    if (use) suggestions.set(id, use);
    else suggestions.delete(id);
    const box = suggestionBox(id);
    if (!box) return;
    box.hidden = !use;
    const check = box.querySelector('input');
    if (check) check.checked = false;
    const text = box.querySelector('span');
    if (text) text.textContent = use?.label ?? '';
  };
  for (const id of [...admFieldIds, 'spending', ...DISTRICT_INPUT_IDS]) {
    const field = document.getElementById(id) as HTMLInputElement | null;
    const check = suggestionBox(id)?.querySelector('input');
    if (!field || !check) continue;
    check.addEventListener('change', () => {
      const use = suggestions.get(id);
      if (check.checked && use) {
        field.value = String(use.value);
        if (!reportedSuggestions.has(id)) {
          estimates.set(id, use.lowerLimit ? { how: use.estimate, lowerLimit: true } : { how: use.estimate });
        }
      } else {
        field.value = '';
        estimates.delete(id);
      }
      recompute();
      // The density box's own suggestion changes the box: the suggested schools' density line follows.
      if (id === 'density') schoolSuggestions.refresh();
      // The field id names a form box (e.g. "spending"), never its value.
      track(
        'estimate_suggestion_toggled',
        { field: id, checked: check.checked, lower_limit: use?.lowerLimit === true },
        { page: wizardPage },
      );
      if (check.checked && use) hooks.onFieldSet?.(id, 'suggestion');
    });
    field.addEventListener('input', () => {
      estimates.delete(id);
      check.checked = false;
    });
  }
  const spendingByEntity = resolvedAdmData.spending ?? {};

  // The four inputs that used to keep demo values. Each is blank until the
  // district's own figure is suggested, a town is picked, or the reader types.
  // A field the reader has typed into is never touched (see fieldAction).
  const claTown = document.getElementById('cla-town') as HTMLSelectElement | null;
  claTown?.addEventListener('change', () => {
    const field = document.getElementById('cla') as HTMLInputElement | null;
    if (!field) return;
    field.value = claTown.value;
    estimates.delete('cla');
    recompute();
  });
  const applyDistrictInputs = (entity: string): void => {
    // AOE's own counts replace the lunch-count suggestion in FY2026 and FY2026 (adjusted); the
    // older-year boxes are used only when adjusted; the density box uses the year in effect, or in
    // the example the loaded year (state-parts.ts districtInputPlans).
    const loadedYear = admPlan.kind === 'fill' ? Number(admPlan.mode) : null;
    const plans = districtInputPlans(entity, parseMode(modeSelect?.value), Number.isFinite(loadedYear) ? loadedYear : null, combinerData, aoeCounts, (slug) =>
      labels[slug]?.name ?? combinerData.towns[slug]?.label ?? slug,
    );
    districtPlans = plans;
    for (const id of DISTRICT_INPUT_IDS) {
      const plan = plans[id];
      if (!plan) continue;
      const action = fieldAction(plan, userEditedAdm.has(id));
      const field = document.getElementById(id) as HTMLInputElement | null;
      const note = document.querySelector<HTMLElement>(`[data-input-note="${id}"]`);
      if (!field) continue;
      if (action.kind === 'keep') {
        // The reader's number stays. The last district's suggestion and note go.
        setSuggestion(id, undefined);
        if (note) note.textContent = '';
        if (id === 'cla' && claTown) {
          claTown.replaceChildren();
          claTown.hidden = true;
        }
        continue;
      }
      field.value = '';
      setSuggestion(id, undefined);
      if (id === 'cla' && claTown) {
        claTown.replaceChildren();
        claTown.hidden = true;
      }
      if (action.kind === 'suggest') {
        setSuggestion(id, { value: action.value, label: `Use this number (${action.value})`, estimate: action.note });
        if (action.reported) reportedSuggestions.add(id);
        if (action.tick) {
          field.value = String(action.value);
          hooks.onFieldSet?.(id, 'prefill');
          // The State's own count is a reported figure, not an estimate.
          if (!action.reported) estimates.set(id, { how: action.note });
          const check = suggestionBox(id)?.querySelector('input');
          if (check) check.checked = true;
        }
        if (note) note.textContent = action.note;
      } else if (action.kind === 'choose') {
        if (claTown) {
          for (const o of claSelectOptions(plan)) claTown.append(new Option(o.text, o.value));
          claTown.value = '';
          claTown.hidden = false;
        }
        if (note) note.textContent = action.note;
      } else if (note) {
        note.textContent = action.reason;
      }
    }
  };
  const labels = resolvedAdmData.labels ?? {};

  // The spending field, like the grade counts: a value the user typed is kept.
  const fillSpending = (
    spending: PrefillSpending | undefined,
    history: Record<string, PrefillSpending> | undefined,
    fy: number,
  ): void => {
    const field = document.getElementById('spending') as HTMLInputElement | null;
    const note = document.querySelector<HTMLElement>('[data-spending-source]');
    const suggestionLine = document.querySelector<HTMLElement>('[data-spending-suggestion]');
    if (!field || userEditedAdm.has('spending')) return;
    const fill = spendingFill(spending, history, fy);
    field.value = fill.value;
    if (fill.value !== '') hooks.onFieldSet?.('spending', 'prefill');
    setSuggestion('spending', fill.use);
    if (note) note.textContent = fill.note;
    if (suggestionLine) {
      suggestionLine.textContent = fill.suggestion ?? '';
      suggestionLine.hidden = fill.suggestion === null;
    }
  };

  // The compare card's FY2025 spending box, like the spending field: AOE's
  // FY2025 figure fills it on a district load, and a value the user typed is kept.
  const fillFy2025Spending = (entity: string): void => {
    const field = document.getElementById('fy2025-spending') as HTMLInputElement | null;
    const note = document.querySelector<HTMLElement>('[data-fy2025-source]');
    if (!field || userEditedAdm.has('fy2025-spending')) return;
    const fill = fy2025SpendingFill(spendingByEntity[entity]?.['2025']);
    field.value = fill.value;
    if (fill.value !== '') hooks.onFieldSet?.('fy2025-spending', 'prefill');
    if (note) note.textContent = fill.note;
  };

  // The Act 84 decrease, like the spending field: a value the user typed is
  // kept. The field is cleared for a year whose parameter set has no
  // transition, so a figure never stays behind where it does not apply.
  const fillAct84 = (entry: Act84Entry | undefined, mode: string): void => {
    const field = document.getElementById('act84-decrease') as HTMLInputElement | null;
    const note = document.querySelector<HTMLElement>('[data-act84-source]');
    if (!field || userEditedAdm.has('act84-decrease')) return;
    const transitionApplies =
      sets
        .find((s) => s.fiscal_year === Number(mode))
        ?.parameters.some((p) => p.key === 'tax.transition.phase_out_share') ?? false;
    const fill = act84Fill(entry, transitionApplies, Number(mode));
    field.value = fill.value;
    if (fill.value !== '') hooks.onFieldSet?.('act84-decrease', 'prefill');
    if (note) note.textContent = fill.note;
  };

  // A missing entity/year row (most often the earlier of the two ADM years)
  // reads as "not available", the same as an explicit unknown band; see
  // bandFill in adm-prefill.ts.
  const fillBandRow = (row: Record<string, ResolvedAdmBand> | undefined, slot: '1' | '2'): void => {
    for (const [key, prefix] of Object.entries(BAND_FIELD)) {
      const id = `${prefix}-${slot}`;
      const field = document.getElementById(id) as HTMLInputElement | null;
      const note = document.querySelector<HTMLElement>(`[data-adm-source="${id}"]`);
      const rangeLine = document.querySelector<HTMLElement>(`[data-adm-range="${id}"]`);
      const pairLine = document.querySelector<HTMLElement>(`[data-adm-pair="${id}"]`);
      if (!field) continue;
      // A field the user has actually typed into is never touched -- neither
      // its value nor its source note -- so a prefill can never overwrite, or
      // even relabel, something the user entered themselves.
      if (userEditedAdm.has(id)) continue;
      const fill = bandFill(row?.[key]);
      field.value = fill.value;
      if (fill.value !== '') hooks.onFieldSet?.(id, 'prefill');
      setSuggestion(id, fill.use);
      if (note) note.textContent = fill.note;
      if (rangeLine) {
        rangeLine.textContent = fill.range ?? '';
        rangeLine.hidden = fill.range === null;
      }
      if (pairLine) {
        pairLine.textContent = fill.pair ?? '';
        pairLine.hidden = fill.pair === null;
      }
    }
  };

  // The slot labels and the engine's ADM years follow the mode selector, so a
  // picked budget year first moves the selector to that year's parameter set.
  // With no parameter set for the year, nothing is filled (see planAdmPrefill).
  const applyAdmPrefill = (): void => {
    linkedCounts = null;
    const entity = loadEntity?.value ?? '';
    let pickedYear = loadYear?.value ?? '';
    // A later year whose grade counts are hidden or missing for this district loads FY2026 instead, where AOE's own
    // counts cover every district (owner's decision, 2026-12-21; the note says so).
    const moved = loadYearFallback(
      entity,
      pickedYear,
      entities[entity],
      sets.map((s) => s.fiscal_year),
      spendingByEntity[entity],
      combinerData.districts[entity]?.adm_long_term != null,
    );
    if (moved !== null && loadYear) {
      loadYear.value = moved.year;
      pickedYear = moved.year;
    }
    const plan = planAdmPrefill(
      entity,
      pickedYear,
      entities[entity],
      sets.map((s) => s.fiscal_year),
      spendingByEntity[entity],
    );
    if (loadStatus) loadStatus.textContent = plan.kind === 'no-parameters' ? plan.message : (moved?.note ?? '');
    admPlan = plan;
    // The district's small schools, offered on Step 4 for a loaded district only. Another district clears
    // the rows the last one's ticks filled; a year change of the same district keeps the ticks.
    showSchoolSuggestions(plan.kind === 'fill' ? entity : null);
    if (plan.kind !== 'fill') {
      // No district loaded for a year: no State figures.
      stateLoad = null;
      refreshBlockedNote();
      return;
    }
    const nextMode = modeSelect ? modeAfterLoad(plan.mode, modeSelect.value) : plan.mode;
    if (modeSelect && modeSelect.value !== nextMode) {
      modeSelect.value = nextMode;
      applyYearPrefills();
    }
    fillBandRow(plan.earlier, '1');
    fillBandRow(plan.later, '2');
    fillSpending(plan.spending, plan.spendingHistory, Number(plan.mode));
    fillFy2025Spending(entity);
    fillAct84((resolvedAdmData.act84 ?? {})[entity], plan.mode);
    applyDistrictInputs(entity);
    // The density box may hold the district's figure now: redraw the suggestions' density line.
    schoolSuggestions.refresh();
    // Record AOE's parts and what this load wrote, for the mode in effect after the load. Boxes the
    // reader typed before it (kept, never written) are left out, so they count as edited.
    stateLoad = stateLoadFor(entity, parseMode(nextMode), loadData, userEditedAdm);
    aoeWeightedAdm = aoeWeightedAdmOf(plan, stateLoad?.parts ?? null);
    scenarioSource = 'prefill';
    recompute();
    track(
      'district_prefill_applied',
      { fiscal_year: Number(plan.mode), adjusted: nextMode.endsWith('-adjusted') },
      { page: wizardPage },
    );
  };

  // Populate the entity options, grouped by kind, and the year options for
  // the chosen entity: any year with grade counts or spending.
  const slugs = [...new Set([...Object.keys(entities), ...Object.keys(spendingByEntity)])];
  for (const group of pickerGroups(slugs, labels)) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = group.label;
    for (const o of group.options) optgroup.append(new Option(o.text, o.value));
    loadEntity?.append(optgroup);
  }
  // The year options for an entity: any year with grade counts or spending.
  const fillLoadYears = (entity: string): void => {
    if (!loadYear) return;
    loadYear.replaceChildren(new Option('— none —', ''));
    const years = new Set([...Object.keys(entities[entity] ?? {}), ...Object.keys(spendingByEntity[entity] ?? {})]);
    for (const y of [...years].sort()) loadYear.append(new Option(`FY${y}`, y));
  };
  loadEntity?.addEventListener('change', () => {
    if (loadEntity.value !== '') hooks.onDistrictPicked?.(loadEntity.value);
    if (!loadYear) return;
    fillLoadYears(loadEntity.value);
    applyAdmPrefill();
  });
  loadYear?.addEventListener('change', applyAdmPrefill);

  // A Start card starts from a clean slate: no district picked, none of its notes, suggestions or
  // estimates left, and a later year change refills nothing. Small-school rows a suggestion tick
  // filled are cleared too (owner's ruling); rows the visitor typed, or a tick only matched, stay.
  const resetDistrict = (): boolean => {
    const loaded = clearDistrictForm(document);
    for (const id of [...admFieldIds, 'spending', ...DISTRICT_INPUT_IDS]) setSuggestion(id, undefined);
    if (loaded) for (const id of DISTRICT_ONLY_BOXES) estimates.delete(id);
    // The card's FY2025 box was the loaded district's AOE figure: it goes with the district (a typed one stays).
    if (loaded && !userEditedAdm.has('fy2025-spending')) {
      const field = document.getElementById('fy2025-spending') as HTMLInputElement | null;
      if (field) field.value = '';
      const note = document.querySelector<HTMLElement>('[data-fy2025-source]');
      if (note) note.textContent = '';
    }
    userEditedAdm.clear();
    linkedCounts = null;
    admPlan = { kind: 'none' };
    districtPlans = null;
    aoeWeightedAdm = { year: null, published: null };
    stateLoad = null;
    // No district, no suggested schools: the block hides and empties, and the rows its ticks filled are
    // cleared (district-schools-dom.ts clearOwnedRows; typed and matched rows stay).
    showSchoolSuggestions(null);
    refreshBlockedNote();
    return loaded;
  };

  // The "Add another small school" rows: adding or removing one recomputes (typing in one already
  // does, through the form's input listener). A Start card leaves the rows the visitor typed alone,
  // as it leaves row 1; only rows a suggestion tick filled are cleared (see resetDistrict).
  // A Remove moves the rows' estimate marks and ticked suggestions up with the values.
  const schoolRows = mountSchoolRows(document, {
    ...MODEL_SCHOOL_ROWS,
    onRemove: (row) => schoolSuggestions.rowRemoved(row),
    onChange: () => recompute(),
  });
  // A loaded district's small schools, one checkbox each under the rows (district-schools-dom.ts).
  const schoolSuggestions = mountSuggestions(document, {
    ...MODEL_SCHOOL_SUGGESTIONS,
    rows: schoolRows,
    estimates,
    density: () => numberField('density'),
    ceiling: () => densityCeilingOf(parametersFor(parseMode(modeSelect?.value), liveParameters)),
    onChange: () => recompute(),
    onFieldSet: (id) => hooks.onFieldSet?.(id, 'suggestion'),
  });
  /** Draws the suggested schools for a loaded district, or hides them (null): a load and the reset both come here. */
  const showSchoolSuggestions = (entity: string | null): void => {
    schoolSuggestions.show(entity, entity === null ? [] : suggestSchools(entity, combinerData), schoolYears);
  };
  // Every input in the form goes to the suggestions first (typing in a school row drops its estimate
  // mark and its tick; an event from the suggestions' own checkboxes is ignored), then recomputes.
  document.getElementById('scenario-form')?.addEventListener('input', (event) => schoolSuggestions.boxTyped(event.target));
  document.getElementById('scenario-form')?.addEventListener('input', recompute);
  // The compare card's three boxes sit outside the form, so each tells the tool
  // itself. The card's year slider does not: it only redraws the card.
  for (const id of EXTRA_BOXES) {
    document.getElementById(id)?.addEventListener('input', recompute);
  }
  document.querySelector('[data-student-source]')?.addEventListener('change', recompute);
  modeSelect?.addEventListener('change', () => {
    // The compare card clears first; recompute() draws it again for the new mode, or leaves it clear.
    hooks.onClear?.();
    applyYearPrefills();
    // The poverty and English learner suggestions depend on the mode (AOE
    // counts in FY2026 and FY2026 adjusted), so a loaded district's are redone.
    // Numbers the reader typed stay (see fieldAction).
    if (admPlan?.kind === 'fill' && loadEntity?.value) applyDistrictInputs(loadEntity.value);
    // The suggested schools' density line follows the year's small-school density ceiling.
    schoolSuggestions.refresh();
    // FY2026 plain <-> adjusted keeps the loaded district's State figures, rebuilt from the boxes the
    // switch refilled; any other mode drops them until a new load.
    stateLoad =
      admPlan?.kind === 'fill' && loadEntity?.value
        ? stateLoadAfterModeSwitch(stateLoad, loadEntity.value, parseMode(modeSelect.value), loadData, userEditedAdm)
        : null;
    recompute();
    const mode = parseMode(modeSelect.value);
    if (mode.kind === 'example') track('parameter_mode_selected', { mode: 'example' }, { page: wizardPage });
    else
      track(
        'parameter_mode_selected',
        { mode: 'live', fiscal_year: mode.year, adjusted: mode.adjusted },
        { page: wizardPage },
      );
  });

  // Build a link that reproduces the current form and copy it to the clipboard.
  // The address bar is left untouched while editing; the link is produced only
  // on click. When the clipboard API is unavailable (insecure context, denied
  // permission) the URL is shown in the status line so it can be copied by hand.
  const shareButton = document.getElementById('share-link');
  const shareStatus = document.getElementById('share-status');
  // What a share or report link carries: the page's boxes, and its district only while the State's
  // parts are in use (fix round 1, I1; linkScenario).
  const linkedBoxes = (): Scenario => linkScenario(readScenario(), stateLoad, parseMode(modeSelect?.value));
  shareButton?.addEventListener('click', () => {
    const base = window.location.origin + window.location.pathname;
    const lowerLimitIds = new Set([...estimates].filter(([, e]) => e.lowerLimit).map(([id]) => id));
    const url = shareUrl(base, linkedBoxes(), new Set(estimates.keys()), lowerLimitIds);
    const clipboard = navigator.clipboard;
    if (clipboard) {
      clipboard.writeText(url).then(
        () => {
          if (shareStatus) shareStatus.textContent = 'Link copied to clipboard';
          track('scenario_link_shared', { delivery: 'clipboard' }, { page: wizardPage });
        },
        () => {
          if (shareStatus) shareStatus.textContent = url;
          track('scenario_link_shared', { delivery: 'manual' }, { page: wizardPage });
        },
      );
    } else if (shareStatus) {
      shareStatus.textContent = url;
      track('scenario_link_shared', { delivery: 'manual' }, { page: wizardPage });
    }
  });

  // A shared link carries a scenario in the query string. Apply it after the
  // picker options exist (so the mode <select> can adopt the shared year) and
  // before applyStatewidePrefill (so a statewide-average carried in the link
  // counts as user-entered and the prefill leaves it alone). Fields the link
  // omits keep their HTML defaults.
  //
  // The link's district (owner's decision Q3) is applied only where it has the State's parts in
  // the mode the link opened in (sharedDistrictOpen): then the district and FY2026 are picked as a
  // load picks them (no prefill runs, so the link's own boxes stay), the boxes the link leaves out
  // are blanked (the sharer had them blank), and the State load is a fresh load's, so the link's
  // boxes count as edited where they differ. Any other link opens exactly as before it carried
  // the district: the district is dropped.
  const linkedScenario = decodeScenario(window.location.search);
  // Small schools 2..10 exist only once made: make the rows the link names first, so applyScenario fills them.
  schoolRows.ensureRows(rowsInScenario(linkedScenario));
  applyScenario(withoutDistrict(linkedScenario));
  const pickerOptions = new Set(Array.from(loadEntity?.options ?? [], (o) => o.value).filter((v) => v !== ''));
  const sharedDistrict = sharedDistrictOpen(
    linkedScenario,
    pickerOptions,
    parseMode(modeSelect?.value),
    loadData,
    decodeEstimated(window.location.search),
  );
  const sharedFields = sharedLinkFields(linkedScenario, sharedDistrict !== null);
  if (sharedDistrict !== null && loadEntity) {
    loadEntity.value = sharedDistrict.entity;
    fillLoadYears(sharedDistrict.entity);
    if (loadYear) loadYear.value = sharedDistrict.loadYear;
    for (const id of sharedDistrict.blank) {
      const field = document.getElementById(id) as HTMLInputElement | null;
      if (field) field.value = '';
    }
    // A link made before the density box took the State's figure opens with that figure, as loaded
    // (decision Q4; sharedDistrictOpen decides).
    if (sharedDistrict.densityRefresh !== null) {
      const density = document.getElementById('density') as HTMLInputElement | null;
      if (density) density.value = sharedDistrict.densityRefresh;
      // As a load writes it (review g): the note under the box and, for a figure, the ticked
      // suggestion, so the box is an estimate with its source.
      const note = document.querySelector<HTMLElement>('[data-input-note="density"]');
      if (note) note.textContent = sharedDistrict.densityRefreshNote ?? '';
      const value = Number(sharedDistrict.densityRefresh);
      if (sharedDistrict.densityRefresh !== '' && Number.isFinite(value) && sharedDistrict.densityRefreshNote !== null) {
        setSuggestion('density', { value, label: `Use this number (${value})`, estimate: sharedDistrict.densityRefreshNote });
        estimates.set('density', { how: sharedDistrict.densityRefreshNote });
        const check = suggestionBox('density')?.querySelector('input');
        if (check) check.checked = true;
      }
    }
    // As after a load (fix round 1, I2): the load plan, so a mode switch refills the district inputs;
    // the link's boxes that differ from a fresh load count as typed, so that refill keeps them; and the
    // CLA town picker a choose-your-town district shows, on the link's town.
    admPlan = sharedDistrict.plan;
    for (const id of sharedDistrict.typed) userEditedAdm.add(id);
    if (claTown && sharedDistrict.claTown) {
      claTown.replaceChildren(...sharedDistrict.claTown.options.map((o) => new Option(o.text, o.value)));
      claTown.value = sharedDistrict.claTown.value;
      claTown.hidden = false;
    }
    aoeWeightedAdm = sharedDistrict.aoeWeightedAdm;
    stateLoad = sharedDistrict.stateLoad;
    // As after a load: the district's small schools (the link's rows are filled, so its schools show as matches).
    showSchoolSuggestions(sharedDistrict.entity);
  }
  // A link on our projection: turn the switch on, for the district it names and the year it opened in.
  const linkedProjection = linkedScenario[SHARE_PROJECTION_ID] ?? '';
  const openedMode = parseMode(modeSelect?.value);
  students?.select(linkedProjection !== '');
  if (linkedProjection !== '' && openedMode.kind === 'live') linkedCounts = { district: linkedProjection, year: openedMode.year };
  if (Object.keys(sharedFields).length > 0) {
    scenarioSource = 'shared_link';
    // Counts only, from the link; never the values.
    const estimateCount = decodeEstimated(window.location.search).size;
    track(
      'shared_link_opened',
      {
        field_count: Object.keys(sharedFields).length,
        estimate_count: estimateCount,
      },
      { page: wizardPage },
    );
  }
  // A field the link marks as an estimate stays one. The link does not say how
  // the value was worked out, only that it was a suggestion.
  for (const id of decodeEstimated(window.location.search)) {
    estimates.set(id, { how: 'a suggestion carried in the shared link' });
  }
  for (const id of decodeEstimated(window.location.search, LOWER_LIMIT_PARAM)) {
    estimates.set(id, { how: 'a lower limit carried in the shared link', lowerLimit: true });
  }

  applyYearPrefills();
  recompute();
  // A box the visitor typed in is theirs (for exportState().filled); a page write never fires `input`.
  const markTyped = (event: Event): void => {
    if (event.isTrusted && event.target instanceof HTMLElement && event.target.id !== '') origins.set(event.target.id, 'typed');
  };
  document.getElementById('scenario-form')?.addEventListener('input', markTyped);
  for (const id of EXTRA_BOXES) document.getElementById(id)?.addEventListener('input', markTyped);

  const exportState = (): FoundationExportState | null => {
    if (lastResult === null) return null;
    const lowerLimits = new Set([...estimates].filter(([, e]) => e.lowerLimit).map(([id]) => id));
    return {
      scenario: linkedBoxes(),
      estimated: new Set(estimates.keys()),
      lowerLimits,
      estimates: new Map(estimates),
      filled: new Set([...origins].filter(([, from]) => from === 'prefill').map(([id]) => id)),
      district: loadEntity?.value ? loadEntity.value : null,
      mode: lastResult.mode,
      result: lastResult.computed.result,
      computed: lastResult.computed,
      densitySource: densitySourceFor(combinerData.district_density_sources, lastResult.mode.kind === 'live' ? lastResult.mode.year : null),
      stateLoad: stateLoadInEffect(stateLoad, lastResult.mode, lastResult.computed.parameters),
    };
  };
  return { resetDistrict, exportState };
}
