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
  buildFoundation,
  collectParameters,
  computeWeightedMembership,
  createContext,
  defaultAssumptions,
  exampleDeflator,
  exampleFoundationParameters,
  mergeParameterSets,
  formatRange,
  formatValue,
  input,
  isUnfilledInput,
  perWeightedPupil,
  tag,
  toSteps,
  townRate,
  type Blocker,
  type AdmYear,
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
import type { CombinerData } from './combiner-view.ts';
import {
  claSelectOptions,
  districtInputEstimates,
  emptyBoxCopy,
  fieldAction,
  planDistrictInputs,
  type InputField,
  type InputPlan,
} from './district-inputs.ts';
import { enteredYearTotal } from './entered-total.ts';
import { liveModeOptions, modeAfterLoad, parseMode, type Mode } from './adjusted-mode.ts';
import { planAoeCounts, type AoeCountsData } from './aoe-count-plans.ts';
import {
  LOWER_LIMIT_PARAM,
  SHARE_FIELDS,
  decodeEstimated,
  decodeScenario,
  shareUrl,
  type Scenario,
} from './share-link.ts';
import { fy2025SpendingFill } from './foundation-prefill.ts';
import { nextStatewideAverage } from './statewide-average.ts';
import { studentSummarySections } from './student-summary.ts';
import { EXTRA_BOXES } from './wizard/boxes.ts';
import { clearDistrictForm, DISTRICT_ONLY_BOXES } from './wizard/district-reset.ts';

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

/** The wizard tag on the "Education spending" box, which `recompute()` builds itself. The tree matrix uses it too. */
export const SPENDING_INPUT_TAG: NodeTag = { step: 'spending_town', key: 'spend.spending', slot: 'spending' };

export interface RawParameterSet {
  fiscal_year: number;
  status: 'draft' | 'verified' | 'superseded';
  note: string | null;
  parameters: Parameter[];
  // Published inputs (e.g. the statewide average) the formula consumes,
  // distinct from statutory parameters. Absent on the empty fallbacks
  // constructed in code.
  inputs?: PublishedInput[];
  // Present on the sets read from parameters.json; absent on the empty
  // fallbacks constructed in code. `file` is the source path, used to keep
  // this tool to the main-formula year files; `unverified_count` drives the
  // honest per-year label in the picker.
  file?: string;
  unverified_count?: number;
}

// The published statewide-average figure on a set, or null when the year's
// determination is not yet on file (its `inputs` value is null, or absent).
export function publishedStatewideAverage(set: RawParameterSet | undefined): number | null {
  const entry = set?.inputs?.find((i) => i.key === STATEWIDE_AVERAGE_KEY);
  return entry?.value ?? null;
}

// The what-if tool drives the main pupil-weighting and tax-rate formula, whose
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

export function toParameterSet(raw: RawParameterSet): ParameterSet {
  return {
    fiscal_year: raw.fiscal_year,
    status: raw.status,
    note: raw.note,
    parameters: new Map(raw.parameters.map((p) => [p.key, p])),
    inputs: new Map((raw.inputs ?? []).map((i) => [i.key, i])),
  };
}

// --------------------------------------------------------------------------
// The foundation compare card's seams (pure; the DOM glue below calls them)
// --------------------------------------------------------------------------

/** The foundation formula's parameter file, kept out of the year picker by `liveSets`. */
export const FOUNDATION_FILE = /(?:^|\/)fy2030-foundation\.yaml$/;

/** The foundation set among the build's parameter sets, or null when the build has none. */
export function foundationSetOf(sets: readonly RawParameterSet[]): RawParameterSet | null {
  return sets.find((s) => s.file !== undefined && FOUNDATION_FILE.test(s.file)) ?? null;
}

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

/**
 * The parameter set the page computes with when the card is shown (the page's
 * set joined to the foundation set) and the price series the card restates
 * dollars with. Example mode uses the SYNTHETIC set and series; a live mode
 * uses the foundation file and the generated BEA series. Null in a live mode
 * with no foundation file, which hides the card. A key in both sets throws
 * (`mergeParameterSets`): one quantity must never silently replace another.
 */
export function foundationFor(
  parameters: ParameterSet,
  foundationSet: RawParameterSet | null,
  example: boolean,
  series: DeflatorRecord | null = null,
): { parameters: ParameterSet; series: DeflatorRecord | null } | null {
  if (example) return { parameters: mergeParameterSets(parameters, exampleFoundationParameters()), series: exampleDeflator() };
  if (foundationSet === null) return null;
  return { parameters: mergeParameterSets(parameters, toParameterSet(foundationSet)), series };
}

/**
 * `foundationFor`, but a clash between the two sets (a future key in both)
 * never stops the page: it warns, naming the key, and gives null, so the card
 * hides and every current-law number still renders.
 */
export function foundationOrNull(
  parameters: ParameterSet,
  foundationSet: RawParameterSet | null,
  example: boolean,
  series: DeflatorRecord | null,
  warn: (message: string) => void = (m) => console.warn(m),
): { parameters: ParameterSet; series: DeflatorRecord | null } | null {
  try {
    return foundationFor(parameters, foundationSet, example, series);
  } catch (e) {
    warn(`Foundation compare card left out: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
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

// Four kinds of blank, four labels. The wording is doing real work: whose
// problem a blank is differs in each case, and a reader who cannot tell them
// apart will read every gap as our incompetence or as the State's.
export const STATUS_LABEL: Record<CalcNode['status'], string> = {
  ok: 'computed',
  unverified: 'blocked: parameter unverified',
  missing_input: 'blocked: figure not published',
  undetermined: 'undetermined: the State has not decided',
  not_computable: 'not computable from public data',
  contingent: 'contingent on legislation',
  estimated: 'estimated (from range)',
};

export const STATUS_CLASS: Record<CalcNode['status'], string> = {
  ok: 'ok',
  unverified: 'unverified',
  missing_input: 'missing-input',
  undetermined: 'undetermined',
  not_computable: 'not-computable',
  contingent: 'contingent',
  estimated: 'estimated',
};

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

function textField(id: string): string | null {
  const element = document.getElementById(id) as HTMLInputElement | null;
  if (!element) return null;
  return element.value.trim();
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
}

/** The foundation parameter file and the BEA price series, as the page hands them in. */
export interface FoundationData {
  set: RawParameterSet | null;
  series: DeflatorRecord | null;
}

/** What the page can ask of the tool after it starts. */
export interface ModelTool {
  /** Forget any loaded district (picker, notes, suggestions, estimates). Returns whether one was loaded. */
  resetDistrict(): boolean;
}

export function initModelTool(
  liveParameters: RawParameterSet[],
  resolvedAdmData: ResolvedAdmData = { entities: {} },
  combinerData: CombinerData = { fiscal_year: 2026, districts: {}, towns: {}, sus: {}, groupings: [] },
  aoeCounts: AoeCountsData | null = null,
  hooks: { onResult?: (r: ModelResult) => void; onClear?: () => void } = {},
  foundation: FoundationData = { set: null, series: null },
): ModelTool {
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

  if (!walkthrough || !blockers || !citations || !assumptions || !summary) return { resetDistrict: () => false };

  type PostHogProperties = Record<string, string | number | boolean>;
  // Which wizard page sent the event (`/model/` and `/model/foundation/` send the same events);
  // left off on a page without a wizard page id.
  const wizardPage = document.querySelector<HTMLElement>('[data-wizard]')?.dataset.page;
  // posthog is absent when analytics is not enabled for this build (or the
  // script is blocked), so every call goes through this null-safe wrapper.
  const capture = (event: string, properties?: PostHogProperties): void => {
    (
      window as Window & {
        posthog?: { capture: (event: string, properties?: PostHogProperties) => void };
      }
    ).posthog?.capture(event, wizardPage ? { ...properties, page: wizardPage } : properties);
  };

  renderAssumptions(assumptions);

  // Build the picker from the parameter sets themselves: one option per live
  // fiscal year (newest first, so the most recent year is the default), then
  // the example. Nothing here names a year, so adding fy2028.yaml to the build
  // makes it selectable with no change to this file.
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
  const bandEstimates = (slot: '1' | '2'): NonNullable<AdmYear['estimates']> => {
    const out: Record<string, InputEstimate> = {};
    for (const [band, prefix] of Object.entries(BAND_FIELD)) {
      const estimate = estimates.get(`${prefix}-${slot}`);
      if (estimate !== undefined) out[band] = estimate;
    }
    return out;
  };

  // Where the current scenario came from, for the one-per-visit
  // model_result_viewed event. Only a visitor's own input, a prefill or a shared
  // link can produce a computed rate, so loading a blank form records nothing.
  let scenarioSource: 'blank' | 'prefill' | 'shared_link' = 'blank';
  let resultViewedSent = false;

  // AOE's weighted ADM for the district and year the reader loaded, or null
  // when none is loaded or AOE has none. Set by applyAdmPrefill.
  let aoeWeightedAdm: { loaded: boolean; published: number | null } = { loaded: false, published: null };

  // The note above the result about hidden grade bands. It follows the form:
  // it names only the bands whose boxes are still empty.
  let admPlan: PrefillPlan = { kind: 'none' };
  const refreshBlockedNote = (): void => {
    const box = document.getElementById('blocked-bands');
    if (!box) return;
    const filled = new Set<string>();
    for (const [band, prefix] of Object.entries(BAND_FIELD)) {
      for (const slot of ['1', '2']) {
        if (numberField(`${prefix}-${slot}`) !== null) filled.add(`${band}:${slot}`);
      }
    }
    const text = blockedBandsText(admPlan, filled);
    box.textContent = text ?? '';
    box.hidden = text === null;
  };

  const recompute = (): void => {
    refreshBlockedNote();
    const mode = parseMode(modeSelect?.value);
    const useExample = mode.kind === 'example';
    const adjusted = mode.kind === 'live' && mode.adjusted;
    if (exampleWarning) exampleWarning.hidden = !useExample;
    if (adjustedNotice) adjustedNotice.hidden = !adjusted;
    for (const part of document.querySelectorAll<HTMLElement>('[data-adjusted-only]')) part.hidden = !adjusted;

    showYearTotal(fy2025Total, ['prek-1', 'k5-1', 'g68-1', 'g912-1']);
    showYearTotal(fy2026Total, ['prek-2', 'k5-2', 'g68-2', 'g912-2']);

    const selectedYear = mode.kind === 'live' ? mode.year : Number.NaN;
    const parameters = useExample
      ? exampleParameters()
      : toParameterSet(
          liveParameters.find((p) => p.fiscal_year === selectedYear) ?? {
            fiscal_year: selectedYear,
            status: 'draft',
            note: null,
            parameters: [],
          },
        );

    // The two average-daily-membership years are the selected fiscal year and
    // the one before it (16 V.S.A. § 4001(7)). Both the form's grade-entry
    // legends/labels and the walkthrough's per-year steps read from this pair,
    // so the year the user is entering figures for tracks the picker instead of
    // sitting on whatever year was hardcoded when the form was written.
    const laterYear = parameters.fiscal_year;
    const earlierYear = laterYear - 1;
    setAdmYearLabels(earlierYear, laterYear);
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

    if (shouldClearCard(parameters)) {
      walkthrough.replaceChildren();
      if (studentSummary) studentSummary.replaceChildren();
      summary.textContent = 'No parameter file is available to compute with.';
      // The compare card must not keep the last year's numbers.
      hooks.onClear?.();
      return;
    }

    // With a foundation set, the context reads both sets (the page's keys are
    // unchanged; the foundation keys are added beside them), so the card's
    // nodes and the page's nodes share one context.
    const withFoundation = foundationOrNull(parameters, foundation.set, useExample, foundation.series);
    const ctx = createContext(withFoundation?.parameters ?? parameters);

    const smallSchoolName = textField('small-school-name');
    const smallSchoolEnrollment = numberField('small-school-enrollment');

    const districtEstimates = districtInputEstimates(estimates);
    const membership = computeWeightedMembership(ctx, {
      entity: 'ud/illustrative',
      adm_years: [
        {
          fiscal_year: earlierYear,
          prekindergarten: numberField('prek-1'),
          kindergarten_through_5: numberField('k5-1'),
          grades_6_through_8: numberField('g68-1'),
          grades_9_through_12: numberField('g912-1'),
          estimates: bandEstimates('1'),
          // FY2026 (adjusted): each year carries its own counts, and the engine
          // averages them (demographic_count_method 'two_year').
          ...(adjusted ? { poverty_185_fpl: numberField('econ-prior'), english_learners: numberField('el-prior') } : {}),
        },
        {
          fiscal_year: laterYear,
          prekindergarten: numberField('prek-2'),
          kindergarten_through_5: numberField('k5-2'),
          grades_6_through_8: numberField('g68-2'),
          grades_9_through_12: numberField('g912-2'),
          estimates: bandEstimates('2'),
          ...(adjusted ? { poverty_185_fpl: numberField('econ'), english_learners: numberField('el') } : {}),
        },
      ],
      state_placed_fte: numberField('state-placed'),
      poverty_185_fpl: numberField('econ'),
      english_learners: numberField('el'),
      demographic_count_method: 'two_year',
      persons_per_square_mile: numberField('density'),
      estimates: districtEstimates.membership,
      // Only consult last year's figure where the floor is in force; in other
      // years it plays no part and the field is hidden, so we do not read it.
      prior_year_weighted_membership: floorApplies ? numberField('prior-year-membership') : null,
      // A school with no name is no school. An unnamed row would otherwise
      // become a weight applied to an anonymous entity in the walkthrough.
      small_schools:
        smallSchoolName !== null && smallSchoolName !== ''
          ? [{ name: smallSchoolName, average_two_year_enrollment: smallSchoolEnrollment }]
          : [],
      source: 'figures entered by you in this form',
    });

    if (studentSummary) renderStudentSummary(membership, studentSummary);

    const spendingEstimate = estimates.get('spending');
    const spending = tag(
      ctx,
      input(ctx, 'Education spending', numberField('spending'), 'usd', {
        source: 'figures entered by you in this form',
        ...(spendingEstimate !== undefined ? { estimate: spendingEstimate } : {}),
      }),
      SPENDING_INPUT_TAG,
    );
    const perPupil = perWeightedPupil(ctx, spending, membership.total);
    const rate = townRate(
      ctx,
      perPupil,
      {
        town: 'your town',
        cla: numberField('cla'),
        cla_source: 'figure entered by you in this form',
        cla_estimate: districtEstimates.cla,
      },
      // The Secretary of Education's statewide average determination, not a
      // figure the user is supposing about their own district. When the selected
      // year has it on file the field is pre-filled from that published input
      // (see applyStatewidePrefill); otherwise it is blank, which is null, which
      // surfaces as a missing_input blocker in excessSpending rather than a
      // fabricated statewide number.
      numberField('statewide-avg'),
      // Act 183 adjustments to the excess spending comparison. Blank means the
      // district has none, so the comparison is just its per pupil spending.
      {
        capitalReserveFivePlusYears: numberField('capital-reserve'),
        bondExclusionPreJuly2024: numberField('bond-exclusion'),
        weightedMembership: membership.total,
      },
      // The Act 84 transition decrease. Read only in years whose parameter file
      // carries the transition; blank there is "not supplied", which makes the
      // rate not computable rather than silently assuming no decrease.
      { fy2025RateDecrease: numberField('act84-decrease'), source: 'figure entered by you in this form' },
    );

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
    for (const [label, node] of results) {
      dl.append(el('dt', undefined, label));
      const dd = el('dd');
      dd.append(document.createTextNode(formatValue(node.value, node.unit) + ' '));
      dd.append(el('span', `tag ${statusClass(node)}`, statusLabel(node)));
      const factBand = formatRange(node.range, node.unit);
      if (factBand) dd.append(el('span', 'fact-range', ` (range ${factBand})`));
      if (node === membership.total && aoeWeightedAdm.loaded && adjusted) {
        // AOE's published figure used one year of counts, so it is not expected to match here.
        const published = aoeWeightedAdm.published;
        const text =
          published === null
            ? 'The State used one year of counts, so its own figure would not match this one.'
            : `The State's figure was ${published.toLocaleString('en-US')}, worked out with one year of counts.`;
        dd.append(el('small', 'adm-source', ` ${text}`));
      } else if (node === membership.total && aoeWeightedAdm.loaded) {
        const compare = weightedAdmComparison(node.value, aoeWeightedAdm.published);
        dd.append(el('small', 'adm-source', ` ${compare.text}`));
      }
      dl.append(dd);
    }
    summary.append(dl);

    if (!resultViewedSent && rate.billedRate.value !== null) {
      resultViewedSent = true;
      const properties: PostHogProperties = {
        source: useExample ? 'example' : scenarioSource,
        has_estimates: estimates.size > 0,
      };
      if (!useExample) properties.fiscal_year = selectedYear;
      if (adjusted) properties.adjusted = true;
      capture('model_result_viewed', properties);
    }

    // The compare card: the foundation formula on the page's own nodes and the card's three boxes.
    // Nothing above reads it, so no current-law number changes with it.
    const compare =
      withFoundation === null
        ? null
        : buildFoundation(ctx, {
            longTermMembership: membership.longTermMembership,
            prekindergartenMembership: membership.prekindergartenMembership,
            povertyCount: membership.povertyCount,
            englishLearnerCount: membership.englishLearnerCount,
            spending,
            claDivisor: rate.claDivisor,
            currentEqualizedRate: rate.equalizedRate,
            currentBilledRate: rate.billedRate,
            boxes: foundationBoxValues(textField, homesteadBaseRate(parameters)),
            series: withFoundation.series,
          });

    hooks.onResult?.({
      ctx,
      roots: [
        membership.total,
        membership.enteredHeadcountBothYears,
        membership.gradeWeightTotal,
        membership.demographicWeightTotal,
        membership.allWeightsTotal,
        rate.billedRate,
      ],
      billed: rate.billedRate,
      compare,
    });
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
      lastFoundationRateAutofill = result.autofilled;
    }
  };
  /** Every box the selected year fills: the statewide average and the card's statewide rate. */
  const applyYearPrefills = (): void => {
    applyStatewidePrefill();
    applyFoundationRatePrefill();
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
  const DISTRICT_INPUT_IDS: readonly string[] = ['econ', 'el', 'econ-prior', 'el-prior', 'density', 'cla'];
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
      // The field id names a form box (e.g. "spending"), never its value.
      capture('estimate_suggestion_toggled', {
        field: id,
        checked: check.checked,
        lower_limit: use?.lowerLimit === true,
      });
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
    // AOE's own counts replace the lunch-count suggestion in FY2026 and
    // FY2026 (adjusted); the older-year boxes are used only when adjusted.
    const notAdjusted: InputPlan = { kind: 'refuse', reason: 'This box is used only in the adjusted FY2026 option.' };
    const plans: Record<string, InputPlan> = {
      ...planDistrictInputs(entity, combinerData),
      'econ-prior': notAdjusted,
      'el-prior': notAdjusted,
      ...planAoeCounts(entity, parseMode(modeSelect?.value), aoeCounts, {
        sus: combinerData.sus,
        nameOf: (slug) => labels[slug]?.name ?? combinerData.towns[slug]?.label ?? slug,
      }),
    };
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
    const entity = loadEntity?.value ?? '';
    const plan = planAdmPrefill(
      entity,
      loadYear?.value ?? '',
      entities[entity],
      sets.map((s) => s.fiscal_year),
      spendingByEntity[entity],
    );
    if (loadStatus) loadStatus.textContent = plan.kind === 'no-parameters' ? plan.message : '';
    admPlan = plan;
    if (plan.kind !== 'fill') {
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
    const aoeRow = plan.spending;
    aoeWeightedAdm = {
      loaded: true,
      published: aoeRow && aoeRow.pupil_measure === 'long_term_weighted_adm' ? aoeRow.pupils : null,
    };
    scenarioSource = 'prefill';
    recompute();
    capture('district_prefill_applied', { fiscal_year: Number(plan.mode), adjusted: nextMode.endsWith('-adjusted') });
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
  loadEntity?.addEventListener('change', () => {
    if (!loadYear) return;
    loadYear.replaceChildren(new Option('— none —', ''));
    const years = new Set([
      ...Object.keys(entities[loadEntity.value] ?? {}),
      ...Object.keys(spendingByEntity[loadEntity.value] ?? {}),
    ]);
    for (const y of [...years].sort()) loadYear.append(new Option(`FY${y}`, y));
    applyAdmPrefill();
  });
  loadYear?.addEventListener('change', applyAdmPrefill);

  // A Start card starts from a clean slate: no district picked, none of its
  // notes, suggestions or estimates left, and a later year change refills nothing.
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
    admPlan = { kind: 'none' };
    districtPlans = null;
    aoeWeightedAdm = { loaded: false, published: null };
    refreshBlockedNote();
    return loaded;
  };

  document.getElementById('scenario-form')?.addEventListener('input', recompute);
  // The compare card's three boxes sit outside the form, so each tells the tool
  // itself. The card's year slider does not: it only redraws the card.
  for (const id of EXTRA_BOXES) {
    document.getElementById(id)?.addEventListener('input', recompute);
  }
  modeSelect?.addEventListener('change', () => {
    // The compare card clears first; recompute() draws it again for the new mode, or leaves it clear.
    hooks.onClear?.();
    applyYearPrefills();
    // The poverty and English learner suggestions depend on the mode (AOE
    // counts in FY2026 and FY2026 adjusted), so a loaded district's are redone.
    // Numbers the reader typed stay (see fieldAction).
    if (admPlan?.kind === 'fill' && loadEntity?.value) applyDistrictInputs(loadEntity.value);
    recompute();
    const mode = parseMode(modeSelect.value);
    const properties: PostHogProperties =
      mode.kind === 'example'
        ? { mode: 'example' }
        : { mode: 'live', fiscal_year: mode.year, adjusted: mode.adjusted };
    capture('parameter_mode_selected', properties);
  });

  // Build a link that reproduces the current form and copy it to the clipboard.
  // The address bar is left untouched while editing; the link is produced only
  // on click. When the clipboard API is unavailable (insecure context, denied
  // permission) the URL is shown in the status line so it can be copied by hand.
  const shareButton = document.getElementById('share-link');
  const shareStatus = document.getElementById('share-status');
  shareButton?.addEventListener('click', () => {
    const base = window.location.origin + window.location.pathname;
    const lowerLimitIds = new Set([...estimates].filter(([, e]) => e.lowerLimit).map(([id]) => id));
    const url = shareUrl(base, readScenario(), new Set(estimates.keys()), lowerLimitIds);
    const clipboard = navigator.clipboard;
    if (clipboard) {
      clipboard.writeText(url).then(
        () => {
          if (shareStatus) shareStatus.textContent = 'Link copied to clipboard';
          capture('scenario_link_shared', { delivery: 'clipboard' });
        },
        () => {
          if (shareStatus) shareStatus.textContent = url;
          capture('scenario_link_shared', { delivery: 'manual' });
        },
      );
    } else if (shareStatus) {
      shareStatus.textContent = url;
      capture('scenario_link_shared', { delivery: 'manual' });
    }
  });

  // A shared link carries a scenario in the query string. Apply it after the
  // picker options exist (so the mode <select> can adopt the shared year) and
  // before applyStatewidePrefill (so a statewide-average carried in the link
  // counts as user-entered and the prefill leaves it alone). Fields the link
  // omits keep their HTML defaults.
  const sharedScenario = decodeScenario(window.location.search);
  applyScenario(sharedScenario);
  if (Object.keys(sharedScenario).length > 0) {
    scenarioSource = 'shared_link';
    capture('shared_link_opened', {
      field_count: Object.keys(sharedScenario).length,
      estimate_count: decodeEstimated(window.location.search).size,
    });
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
  return { resetDistrict };
}
