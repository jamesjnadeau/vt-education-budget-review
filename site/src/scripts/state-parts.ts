/**
 * Which parts of a loaded FY2026 district's weighted pupil count are AOE's own figures
 * (plan 2026-12-20-model-matches-state, Task 5; spec §3).
 *
 * A district load records AOE's published parts (`statePartsFor`) and what the load wrote into
 * the boxes that feed the count (`districtLoadValues`, `stateLoadFor`). On each run the page asks
 * which of those boxes the reader has edited since (`editedBoxes`), and `membershipParts` turns
 * that into the engine's `long_term` and `published_weights`: an edited box switches only the
 * part of the count it feeds to the page's own arithmetic.
 *
 * This is pure: no DOM. `computeModel` and its test mirror call it; the island keeps the
 * `StateLoad` (Task 6).
 */

import { formatValue, type MembershipInput, type ParameterSet, type PublishedWeights } from '@vt-budget/model';

import { act84Fill, bandFill, planAdmPrefill, spendingFill, type PrefillPlan } from './adm-prefill.ts';
import type { Mode } from './adjusted-mode.ts';
import { planAoeCounts, type AoeCountsData } from './aoe-count-plans.ts';
import { encodeCombiner } from './combiner-share.ts';
import { isListed, nameOf, type CombinerData } from './combiner-view.ts';
import { districtDensityText, legacyCensusDensity, refreshLegacyDensity } from './district-density.ts';
import { claSelectOptions, fieldAction, planDistrictInputs, type InputPlan, type SelectOption } from './district-inputs.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { fy2025SpendingFill } from './foundation-prefill.ts';
import type { BoxReader, ModelComputed } from './model-compute.ts';
import type { ResolvedAdmData } from './model-tool.ts';
import { SHARE_DISTRICT_ID, SHARE_FIELDS, withoutDistrict, type Scenario } from './share-link.ts';
import { rowId, rowNumbers } from './small-school-rows.ts';

/**
 * A part of the count that is AOE's or the page's. `counts` is the long-term membership and the
 * three grade amounts, which always switch together (a published grade amount needs AOE's counts).
 */
export type StatePart = 'counts' | 'poverty' | 'english' | 'sparsity' | 'small_school';

/** AOE's published FY2026 parts for one district (combiner.json `adm_long_term`, `aoe_weights`). */
export interface StateParts {
  readonly entity: string;
  readonly fiscal_year: 2026;
  readonly long_term: NonNullable<MembershipInput['long_term']>;
  readonly weights: PublishedWeights;
}

/** A district load's parts and what the load wrote into the count's boxes (box id → text). */
export interface StateLoad {
  readonly parts: StateParts;
  readonly loaded: ReadonlyMap<string, string>;
}

/** The only year AOE's parts are published for. */
const STATE_YEAR = 2026;

/** The engine's band key → the form's box prefix. */
const BAND_FIELD: ReadonlyArray<readonly [string, string]> = [
  ['prekindergarten', 'prek'],
  ['kindergarten_through_5', 'k5'],
  ['grades_6_through_8', 'g68'],
  ['grades_9_through_12', 'g912'],
];

/** The 8 grade-band boxes: the earlier year (slot 1), then the later year (slot 2). */
export const BAND_BOXES: readonly string[] = (['1', '2'] as const).flatMap((slot) => BAND_FIELD.map(([, prefix]) => `${prefix}-${slot}`));

/** Every small-school row's name box, then its enrollment box (rows 1..10): any edit here switches the school part. */
const SCHOOL_BOXES: readonly string[] = rowNumbers().flatMap((n) => [rowId('small-school-name', n), rowId('small-school-enrollment', n)]);

/** Every box that feeds the weighted count: an edit here may switch a part to the page's arithmetic. */
export const STATE_PART_BOXES: readonly string[] = [
  ...BAND_BOXES,
  'state-placed',
  'econ',
  'el',
  'econ-prior',
  'el-prior',
  'density',
  ...SCHOOL_BOXES,
];

/**
 * The district-input boxes a load fills and an FY2026 plain <-> adjusted switch refills
 * (`applyDistrictInputs` in model-tool.ts, which imports this list).
 */
export const DISTRICT_INPUT_IDS: readonly string[] = ['econ', 'el', 'econ-prior', 'el-prior', 'density', 'cla'];

/**
 * AOE's published parts for `entity` in `mode`, or null: only a district (not an `su/` slug)
 * with both long-term counts and weighted amounts in the FY2026 data, in FY2026 plain or adjusted
 * mode. The example and "Type my own" (no entity) never get them.
 */
export function statePartsFor(
  entity: string,
  mode: Mode,
  data: Pick<CombinerData, 'fiscal_year' | 'districts'>,
): StateParts | null {
  if (mode.kind !== 'live' || mode.year !== STATE_YEAR || data.fiscal_year !== STATE_YEAR) return null;
  if (entity === '' || entity.startsWith('su/')) return null;
  const district = data.districts[entity];
  const lt = district?.adm_long_term;
  const weights = district?.aoe_weights;
  if (!lt || !weights || lt.fiscal_year !== STATE_YEAR) return null;
  return {
    entity,
    fiscal_year: STATE_YEAR,
    long_term: { bands: { ...lt.bands }, source: lt.source, includes_state_placed: lt.includes_state_placed },
    weights,
  };
}

/** What `districtLoadValues` reads: the data the island already holds. */
export interface DistrictLoadData {
  readonly resolved: ResolvedAdmData;
  readonly combiner: CombinerData;
  readonly aoeCounts: AoeCountsData | null;
  /** The page's live parameter sets (`liveSets(liveParameters)`, the island's `sets`). */
  readonly sets: readonly RawParameterSet[];
}

/**
 * The district inputs' plans for `entity` loaded for `loadedYear`, in `mode` (what `applyDistrictInputs`
 * in model-tool.ts writes, and `districtLoadValues` reads): the four inputs, the older-year counts
 * (refused outside adjusted FY2026) and AOE's own counts where they apply. The density box uses the
 * mode's year; in the example it keeps the loaded year's figure (owner's decision 2026-12-21, review
 * 1a), so the example still has a density after a load.
 */
export function districtInputPlans(
  entity: string,
  mode: Mode,
  loadedYear: number | null,
  combiner: CombinerData,
  aoeCounts: AoeCountsData | null,
  nameOfSlug: (slug: string) => string = (slug) => slug,
): Record<string, InputPlan> {
  const notAdjusted: InputPlan = { kind: 'refuse', reason: 'This box is used only in the adjusted FY2026 option.' };
  const densityYear = mode.kind === 'live' ? mode.year : loadedYear;
  return {
    ...planDistrictInputs(entity, combiner, densityYear),
    'econ-prior': notAdjusted,
    'el-prior': notAdjusted,
    ...planAoeCounts(entity, mode, aoeCounts, { sus: combiner.sus, nameOf: nameOfSlug }),
  };
}

/** The text a district input's box holds after a fresh load: a ticked suggestion, else blank. */
function inputText(plan: InputPlan): string {
  const action = fieldAction(plan, false);
  return action.kind === 'suggest' && action.tick ? String(action.value) : '';
}

/**
 * Every box a fresh load of `entity` for `mode`'s year writes, with `''` for a box it blanks; null
 * when the load fills nothing (`planAdmPrefill` gives no `fill`), and for the example. Mirrors
 * `applyAdmPrefill` and `applyDistrictInputs` in model-tool.ts with nothing typed beforehand:
 * the same helpers, ticked suggestions only, the older-year counts refused outside adjusted mode.
 * State-placed and the two small-school boxes are never written, so they are absent.
 */
export function districtLoadValues(entity: string, mode: Mode, data: DistrictLoadData): Record<string, string> | null {
  if (mode.kind !== 'live') return null;
  const plan = planAdmPrefill(
    entity,
    String(mode.year),
    data.resolved.entities?.[entity],
    data.sets.map((s) => s.fiscal_year),
    data.resolved.spending?.[entity],
  );
  if (plan.kind !== 'fill') return null;
  const fy = Number(plan.mode);
  const out: Record<string, string> = {};

  for (const [slot, row] of [['1', plan.earlier], ['2', plan.later]] as const) {
    for (const [band, prefix] of BAND_FIELD) out[`${prefix}-${slot}`] = bandFill(row?.[band]).value;
  }
  out.spending = spendingFill(plan.spending, plan.spendingHistory, fy).value;
  out['fy2025-spending'] = fy2025SpendingFill(data.resolved.spending?.[entity]?.['2025']).value;
  const transitionApplies =
    data.sets.find((s) => s.fiscal_year === fy)?.parameters.some((p) => p.key === 'tax.transition.phase_out_share') ?? false;
  out['act84-decrease'] = act84Fill(data.resolved.act84?.[entity], transitionApplies, fy).value;

  // As applyDistrictInputs: AOE's own counts replace the lunch-count suggestion in FY2026 and
  // FY2026 (adjusted). `nameOf` only changes notes, never values.
  const plans = districtInputPlans(entity, mode, fy, data.combiner, data.aoeCounts);
  for (const id of DISTRICT_INPUT_IDS) {
    const p = plans[id];
    if (p) out[id] = inputText(p);
  }
  return out;
}

/** A box's trimmed text as a number, or null when it is blank or not a number (as `boxNumber`). */
function asNumber(text: string): number | null {
  if (text === '') return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/**
 * Whether a box's text is the same as what the load wrote: equal as numbers when both are numbers
 * (`622.310` is `622.31`), otherwise equal as trimmed text. A blank box is never a number.
 */
export function sameBoxValue(text: string, loaded: string): boolean {
  const a = text.trim();
  const b = loaded.trim();
  const na = asNumber(a);
  const nb = asNumber(b);
  if (na !== null && nb !== null) return na === nb;
  return a === b;
}

/** State-placed is never filled by a load, and blank or 0 there adds nobody, so neither is an edit. */
function statePlacedUnset(text: string): boolean {
  const t = text.trim();
  return t === '' || asNumber(t) === 0;
}

/**
 * The boxes in `STATE_PART_BOXES` whose text differs from what the load wrote (`loaded`; a box
 * absent from it compares with blank, so a kept typed box counts as edited). Typing the loaded
 * number back makes a box not edited again. A box missing from the page reads as blank.
 */
export function editedBoxes(read: BoxReader, loaded: ReadonlyMap<string, string>): Set<string> {
  const out = new Set<string>();
  for (const id of STATE_PART_BOXES) {
    const text = read(id) ?? '';
    if (id === 'state-placed' && statePlacedUnset(text)) continue;
    if (!sameBoxValue(text, loaded.get(id) ?? '')) out.add(id);
  }
  return out;
}

/** What the engine is given for the count, and which parts are the page's own arithmetic. */
export interface PartsChoice {
  // Never undefined (unlike the optional MembershipInput field), so the choice spreads into a
  // MembershipInput under exactOptionalPropertyTypes.
  readonly long_term: NonNullable<MembershipInput['long_term']> | null;
  readonly published_weights: PublishedWeights | null;
  readonly computed: ReadonlySet<StatePart>;
}

const COUNT_BOXES: ReadonlySet<string> = new Set([...BAND_BOXES, 'state-placed']);

/**
 * The engine's `long_term` and `published_weights` for AOE's `parts` once the reader has edited
 * `edited` (spec §3 table):
 * - a band box or State-placed: the boxes' counts, the three grade amounts and sparsity;
 * - density: sparsity and small school (the engine takes a published small-school amount as
 *   given, with no density check, so it must be worked out once the density is the reader's);
 * - econ / el: poverty / English learners; in adjusted mode both are always worked out (the
 *   engine refuses a published amount beside per-year counts);
 * - a small-school box: small school;
 * - any other box: nothing.
 * A part AOE left blank is worked out too. `computed` names every part worked out; with all of
 * them, no published weights are passed.
 */
export function membershipParts(parts: StateParts, edited: ReadonlySet<string>, adjusted: boolean): PartsChoice {
  const w = parts.weights;
  const countsEdited = [...edited].some((id) => COUNT_BOXES.has(id));
  const densityEdited = edited.has('density');
  const schoolEdited = [...edited].some((id) => SCHOOL_BOXES.includes(id));

  const keep = (value: number | null, switched: boolean): number | null => (switched ? null : value);
  const weights: PublishedWeights = {
    ...w,
    grade: {
      prekindergarten: keep(w.grade.prekindergarten, countsEdited),
      grades_6_through_8: keep(w.grade.grades_6_through_8, countsEdited),
      grades_9_through_12: keep(w.grade.grades_9_through_12, countsEdited),
    },
    poverty: keep(w.poverty, adjusted || edited.has('econ')),
    english_learner: keep(w.english_learner, adjusted || edited.has('el')),
    sparsity: keep(w.sparsity, countsEdited || densityEdited),
    small_school: keep(w.small_school, densityEdited || schoolEdited),
  };

  const computed = new Set<StatePart>();
  const g = weights.grade;
  if (countsEdited || g.prekindergarten === null || g.grades_6_through_8 === null || g.grades_9_through_12 === null) {
    computed.add('counts');
  }
  if (weights.poverty === null) computed.add('poverty');
  if (weights.english_learner === null) computed.add('english');
  if (weights.sparsity === null) computed.add('sparsity');
  if (weights.small_school === null) computed.add('small_school');

  const every = computed.size === 5;
  return {
    long_term: countsEdited ? null : parts.long_term,
    published_weights: every ? null : weights,
    computed,
  };
}

/**
 * The State load a run uses (`computeModel` and its test mirror): only in a live mode of the
 * load's own year, computed on the FY2026 parameter file. A load kept from another year
 * (FY2026 → FY2027 → FY2026 with no new load) is ignored, as is any load in the example.
 */
export function stateLoadInEffect(
  stateLoad: StateLoad | null | undefined,
  mode: Mode,
  parameters: Pick<ParameterSet, 'fiscal_year'>,
): StateLoad | null {
  if (stateLoad === null || stateLoad === undefined) return null;
  if (mode.kind !== 'live' || mode.year !== stateLoad.parts.fiscal_year || parameters.fiscal_year !== STATE_YEAR) return null;
  return stateLoad;
}

/**
 * The `StateLoad` a district load records: AOE's parts plus what the load wrote into the count's
 * boxes, minus `kept` (boxes the reader typed before the load, which the load left alone; absent
 * from `loaded`, they count as edited). Null where there are no published parts or no load.
 */
export function stateLoadFor(entity: string, mode: Mode, data: DistrictLoadData, kept: ReadonlySet<string>): StateLoad | null {
  const parts = statePartsFor(entity, mode, data.combiner);
  if (parts === null) return null;
  const values = districtLoadValues(entity, mode, data);
  if (values === null) return null;
  const loaded = new Map<string, string>();
  for (const id of STATE_PART_BOXES) {
    const value = values[id];
    if (value !== undefined && !kept.has(id)) loaded.set(id, value);
  }
  return { parts, loaded };
}

/**
 * The `StateLoad` after the reader switches FY2026 plain ↔ adjusted with a district loaded. The
 * switch re-runs only the district inputs (`applyDistrictInputs`), which refill every such box the
 * reader has not typed in (`typed`, the island's `userEditedAdm`): last year's poverty and EL boxes
 * go '' ↔ 548.25. Those boxes take what the switch wrote; every other box keeps what the load
 * recorded, so a box typed since the load still reads as edited until it is typed back. Null when
 * there was no load (a trip through another year cleared it), for another entity, or when the new
 * mode has no published parts.
 */
export function stateLoadAfterModeSwitch(
  previous: StateLoad | null,
  entity: string,
  mode: Mode,
  data: DistrictLoadData,
  typed: ReadonlySet<string>,
): StateLoad | null {
  if (previous === null || previous.parts.entity !== entity) return null;
  const fresh = stateLoadFor(entity, mode, data, new Set());
  if (fresh === null) return null;
  const loaded = new Map<string, string>();
  for (const id of STATE_PART_BOXES) {
    const refilled = DISTRICT_INPUT_IDS.includes(id) && !typed.has(id);
    const value = refilled ? fresh.loaded.get(id) : previous.loaded.get(id);
    if (value !== undefined) loaded.set(id, value);
  }
  return { parts: fresh.parts, loaded };
}

// --- Shared links and the foundation report (Task 9; owner's decision Q3) ------------------------

/**
 * AOE's weighted count beside a load's result (`aoeWeightedAdm` in model-tool.ts): the load's
 * year, and the spending row's pupils when AOE counted them as long-term weighted pupils. With no
 * such figure, the weighting file's LTWADM of the parts the load used (`parts`, same year), so the
 * comparison line never says AOE has published none while the page uses AOE's parts (final review
 * M1: Ferdinand and Somerset have no spending row).
 */
export function aoeWeightedAdmOf(
  plan: Extract<PrefillPlan, { kind: 'fill' }>,
  parts: StateParts | null = null,
): { year: number; published: number | null } {
  const row = plan.spending;
  const year = Number(plan.mode);
  const fromSpending = row && row.pupil_measure === 'long_term_weighted_adm' ? row.pupils : null;
  const fromParts = parts !== null && parts.fiscal_year === year ? parts.weights.ltwadm : null;
  return { year, published: fromSpending ?? fromParts };
}

/** What a shared /model/ link's district does on open, when it has the State's parts. */
export interface SharedDistrictOpen {
  readonly entity: string;
  /** The load-year picker's value (the year's text, as the picker lists it). */
  readonly loadYear: string;
  /** The State load of a fresh load with nothing typed: the link's boxes count as edited where they differ. */
  readonly stateLoad: StateLoad;
  readonly aoeWeightedAdm: { year: number; published: number | null };
  /**
   * The shared boxes (`SHARE_FIELDS`, not the two pickers) the link leaves out. A link leaves out
   * only blank boxes, so these were blank on the sharer's page and are blanked on open, as the
   * report page reads them; otherwise the page's sample numbers (grade boxes 10, 100, …; spending
   * 3,370,000) would stay, and in the grade boxes count as edited.
   */
  readonly blank: readonly string[];
  /** The load plan the pickers would give for FY2026 (the island's `admPlan`), so a later mode switch refills as after a load. */
  readonly plan: Extract<PrefillPlan, { kind: 'fill' }>;
  /**
   * The boxes the island treats as typed (`userEditedAdm`): of the boxes a load fills
   * (`LOAD_TYPED_BOXES`), those whose text in the link differs from a fresh load's (the edited rule,
   * `sameBoxValue`; a left-out box is blank). A later mode switch or reload keeps them, as it keeps
   * what the sharer typed. A choose-your-town CLA that is one of the towns' is the picker's, not typed.
   */
  readonly typed: ReadonlySet<string>;
  /** The CLA town picker for a choose-your-town district: the towns a load lists and the one the link's CLA picks (else ''); null otherwise. */
  readonly claTown: { readonly options: readonly SelectOption[]; readonly value: string } | null;
  /**
   * The text the island writes into the density box, or null to keep the link's: a link made before
   * the box took the State's figure carries the old Census figure (or no density where that was
   * blank), which opens as the State's figure a load fills now, not as typed (plan
   * 2026-12-21-model-aoe-density, Task 2.4; decision Q4).
   */
  readonly densityRefresh: string | null;
  /** The note the island writes under the density box with `densityRefresh` (as a load writes it); null when there is no refresh. */
  readonly densityRefreshNote: string | null;
}

/** Every box a district load writes, and so every box the island tracks as typed (`userEditedAdm`). */
export const LOAD_TYPED_BOXES: readonly string[] = [...BAND_BOXES, 'spending', 'act84-decrease', 'fy2025-spending', ...DISTRICT_INPUT_IDS];

/**
 * What opening a shared link (`scenario`, decoded) does with its district (`load-entity`): only a
 * district that is a picker option (`options`) and has the State's parts in `mode` (the mode the
 * link opened in) is loaded, as a fresh FY2026 load with nothing typed, so the link's boxes count as
 * edited where they differ from what that load fills. Null otherwise: the link then opens as it did
 * before links carried the district (no district picked, no State figures). `estimated` is the boxes
 * the link marks as estimates (`decodeEstimated`): an old Census density is refreshed only when marked.
 */
export function sharedDistrictOpen(
  scenario: Scenario,
  options: ReadonlySet<string>,
  mode: Mode,
  data: DistrictLoadData,
  estimated: ReadonlySet<string> = new Set(),
): SharedDistrictOpen | null {
  const linked = scenario[SHARE_DISTRICT_ID];
  if (linked === undefined || !options.has(linked)) return null;
  const stateLoad = stateLoadFor(linked, mode, data, new Set());
  if (stateLoad === null) return null;
  const plan = planAdmPrefill(
    linked,
    String(STATE_YEAR),
    data.resolved.entities?.[linked],
    data.sets.map((s) => s.fiscal_year),
    data.resolved.spending?.[linked],
  );
  if (plan.kind !== 'fill') return null;
  const fresh = districtLoadValues(linked, mode, data) ?? {};
  // An old link's Census density opens as the State's figure (decision Q4); the rest is the link's.
  const opened = refreshLegacyDensity(scenario, legacyCensusDensity(linked, data.combiner), fresh['density'] ?? '', estimated.has('density'));
  const densityRefresh = opened['density'] === scenario['density'] ? null : (opened['density'] ?? '');
  const densityRefreshNote = densityRefresh === null ? null : districtDensityText(linked, data.combiner, Number(plan.mode));
  const blank = SHARE_FIELDS.map((f) => f.id).filter((id) => id !== 'parameter-mode' && id !== SHARE_DISTRICT_ID && opened[id] === undefined);

  const claPlan = planDistrictInputs(linked, data.combiner).cla;
  const townOptions = claSelectOptions(claPlan);
  const pick = linkTownPick(linked, scenario['cla'] ?? '', data.combiner);
  const picked = pick > 0 ? townOptions[pick] : undefined;
  const claTown = claPlan.kind === 'choose' ? { options: townOptions, value: picked?.value ?? '' } : null;
  const typed = new Set(
    LOAD_TYPED_BOXES.filter((id) => {
      if (id === 'cla' && picked !== undefined) return false;
      return !sameBoxValue(opened[id] ?? '', fresh[id] ?? '');
    }),
  );
  return { entity: linked, loadYear: plan.mode, stateLoad, aoeWeightedAdm: aoeWeightedAdmOf(plan, stateLoad.parts), blank, plan, typed, claTown, densityRefresh, densityRefreshNote };
}

/** What a shared link counts as its fields (`shared_link_opened.field_count`): the district only when the link adopted it. */
export function sharedLinkFields(linked: Scenario, adopted: boolean): Scenario {
  return adopted ? linked : withoutDistrict(linked);
}

/**
 * The scenario a share or report link carries (Task 9 fix round 1, controller ruling on I1): the
 * page's boxes, with its district only while a State load is in effect (`stateLoadInEffect`, the
 * rule `computeModel` uses). After a year trip clears the State load, the link has no district,
 * so it opens on the sharer's own boxes and count, and the report built from it shows them too.
 */
export function linkScenario(scenario: Scenario, stateLoad: StateLoad | null, mode: Mode): Scenario {
  const active = stateLoadInEffect(stateLoad, mode, { fiscal_year: mode.kind === 'live' ? mode.year : -1 }) !== null;
  return active ? scenario : withoutDistrict(scenario);
}

/**
 * The foundation report page's build-time table: for each district with the State's parts, the
 * parts and what a fresh FY2026 load fills into the count's boxes (`STATE_PART_BOXES`) in the plain
 * and the adjusted option. The report has no district data of its own, so it reads this.
 */
export type StateDistrictTable = Record<
  string,
  {
    parts: StateParts;
    loaded: { plain: Record<string, string>; adjusted: Record<string, string> };
    /**
     * The density a load filled before the box took the State's figure (`legacyCensusDensity`), so the
     * report opens an old link as the island does (plan 2026-12-21-model-aoe-density, Task 2.4).
     * Absent in a table built before then: no refresh.
     */
    legacy_density?: string;
  }
>;

const PLAIN_STATE_YEAR: Mode = { kind: 'live', year: STATE_YEAR, adjusted: false };
const ADJUSTED_STATE_YEAR: Mode = { kind: 'live', year: STATE_YEAR, adjusted: true };

/** Every district `statePartsFor` accepts in FY2026 (and a load fills), in slug order. */
export function stateDistrictTable(data: DistrictLoadData): StateDistrictTable {
  const table: StateDistrictTable = {};
  for (const entity of Object.keys(data.combiner.districts).sort()) {
    const plain = stateLoadFor(entity, PLAIN_STATE_YEAR, data, new Set());
    const adjusted = stateLoadFor(entity, ADJUSTED_STATE_YEAR, data, new Set());
    if (plain === null || adjusted === null) continue;
    table[entity] = {
      parts: plain.parts,
      loaded: { plain: Object.fromEntries(plain.loaded), adjusted: Object.fromEntries(adjusted.loaded) },
      legacy_density: legacyCensusDensity(entity, data.combiner),
    };
  }
  return table;
}

/**
 * The report's State load for the link's district (`entity`), by the island's rule: a fresh load in
 * an FY2026 live mode, from `table`. Null with no table, no district, another year or the example,
 * an `su/` slug, or a district the table does not hold (a name only on Object's prototype included).
 */
export function stateLoadFromTable(table: StateDistrictTable | undefined, entity: string | null | undefined, mode: Mode): StateLoad | null {
  if (table === undefined || entity === null || entity === undefined || entity === '' || entity.startsWith('su/')) return null;
  if (mode.kind !== 'live' || mode.year !== STATE_YEAR) return null;
  if (!Object.prototype.hasOwnProperty.call(table, entity)) return null;
  const row = table[entity];
  if (row === undefined) return null;
  return { parts: row.parts, loaded: new Map(Object.entries(mode.adjusted ? row.loaded.adjusted : row.loaded.plain)) };
}

// --- The Result step's lines and the old comparison lines (Task 8; spec §3 "Labelling") ---------

/** A run's State figures: which parts the page worked out (`ModelComputed.state`); null when none are in use. */
type RunState = ModelComputed['state'];

/** Each part in plain words, for the Result step's line. */
export const PART_WORDS: Readonly<Record<StatePart, string>> = {
  counts: 'the student counts',
  poverty: 'the extra for low-income homes',
  english: 'the extra for English learners',
  sparsity: 'the extra for sparse areas',
  small_school: 'the extra for small schools',
};

/** The order the line names the parts in, whatever order they were switched in. */
const PART_ORDER: readonly StatePart[] = ['counts', 'poverty', 'english', 'sparsity', 'small_school'];

/** "a", "a and b", "a, b and c". */
function listWords(words: readonly string[]): string {
  if (words.length < 2) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** The plain words for `parts`, in `PART_ORDER`. */
function partWords(parts: ReadonlySet<StatePart>): string[] {
  return PART_ORDER.filter((p) => parts.has(p)).map((p) => PART_WORDS[p]);
}

/** The Result step's line while every part of the count is the State's (plain mode). It says nothing about the rate. */
export const STATE_COUNT_LINE = 'This uses the State’s own weighted pupil count for FY2026.';

/**
 * Whether some part of the count is still the State's (Task 9 fix round 1, I3): State figures are
 * in use and the page has not worked out all 5 parts. The Result step's line and the report's
 * source line both show only while this is true, so the page and the report cannot drift.
 */
export function someStatePart(state: RunState): boolean {
  if (state === null) return false;
  return !PART_ORDER.every((p) => state.computed.has(p));
}

/**
 * The parts of the count that are still AOE's, in the Result line's words and order (`PART_WORDS`,
 * "a, b and c"); null when none is (`someStatePart` false). The report's source line names AOE's
 * file only for these when some parts are the reader's (final review I1).
 */
export function stateSourceParts(state: RunState): string | null {
  if (state === null || !someStatePart(state)) return null;
  return listWords(PART_ORDER.filter((p) => !state.computed.has(p)).map((p) => PART_WORDS[p]));
}

/**
 * The Result step's line about the State's figures, built from the parts the page worked out
 * (`state.computed`), never from which boxes were typed in. Null when no State figures are in use,
 * and once every part is the page's (`someStatePart`; the old comparison line then shows instead).
 * - plain, nothing worked out: the State's own count (`STATE_COUNT_LINE`), no claim about the rate;
 * - plain, some parts: names them ("That part now uses your numbers." for one part, "Those parts …" for more);
 * - adjusted: poverty and English learners are always the page's two-year averages, and any other
 *   part worked out gets one more sentence.
 * A match means the same as the State's figures; nothing here says what the law says.
 */
export function stateFiguresLine(state: RunState, adjusted: boolean): string | null {
  if (state === null || !someStatePart(state)) return null;
  const computed = state.computed;
  if (adjusted) {
    const others = new Set([...computed].filter((p) => p !== 'poverty' && p !== 'english'));
    const base =
      'This uses the State’s own figures, except the counts of students in low-income homes and English learners. ' +
      'Those are averaged over two years from your boxes.';
    return others.size === 0 ? base : `${base} It also uses your numbers for ${listWords(partWords(others))}.`;
  }
  // No claim about the rate (controller ruling on Task 8): edited spending or CLA, a CLA not yet
  // picked, or a district whose billed rate differs all keep the State's count, but not its rate.
  if (computed.size === 0) return STATE_COUNT_LINE;
  // Never "you changed" (review I1): one box can switch two parts (a band box: counts and sparsity;
  // density: sparsity and small school), so the line says only which parts now use the reader's numbers.
  const tail = computed.size === 1 ? 'That part now uses your numbers.' : 'Those parts now use your numbers.';
  return `This uses the State’s own figures, except for ${listWords(partWords(computed))}. ${tail}`;
}

/**
 * Whether the old comparison line shows beside the weighted count. Adjusted: always (its own line,
 * "The State's figure was X, worked out with one year of counts."). Plain ("AOE publishes X. This
 * page counts Y."): unless every part is the State's, when the State's-figures line says it.
 */
export function showAdmComparison(state: RunState, adjusted: boolean): boolean {
  if (adjusted) return true;
  return !(state?.fully ?? false);
}

/** The plain-mode note that the State's FY2026 count used one year of the poverty and EL counts. */
export const LTWADM_NOTE = {
  text: 'The State’s FY2026 count used only one year of numbers for students in low-income homes and English learners.',
  link: 'Read why',
  path: '/ltwadm-error/',
} as const;

/**
 * The adjusted mode's old comparison line beside the weighted count: AOE's figure used one year of
 * counts, so it is not expected to match here. `published` null when AOE has none.
 */
export function adjustedAdmLine(published: number | null): string {
  return published === null
    ? 'The State used one year of counts, so its own figure would not match this one.'
    : `The State’s figure was ${published.toLocaleString('en-US')}, worked out with one year of counts.`;
}

/** Whether `LTWADM_NOTE` shows: in plain mode, while any part of the count is the State's. */
export function showLtwadmNote(state: RunState, adjusted: boolean): boolean {
  if (adjusted || state === null) return false;
  return !PART_ORDER.every((p) => state.computed.has(p));
}

/**
 * Whether AOE's weighted count from a district load (for `loadedYear`; null when none is loaded)
 * belongs beside this run's count: only in a live mode of that year. A move to another year or to
 * the example keeps the load's boxes but not its year, so its AOE figure no longer applies.
 */
export function aoeFigureApplies(loadedYear: number | null, mode: Mode): boolean {
  return loadedYear !== null && mode.kind === 'live' && mode.year === loadedYear;
}

const BAND_BOX_SET: ReadonlySet<string> = new Set(BAND_BOXES);

/**
 * Whether a box applies for the wizard's blank marks: the 8 grade-band boxes do not while AOE's
 * long-term counts are in use (`ModelResult.stateCounts`), since the count does not read them.
 * Every other box is left to `boxApplies`.
 */
export function bandBoxApplies(id: string, stateCounts: boolean): boolean {
  return !(stateCounts && BAND_BOX_SET.has(id));
}

/** The blocked-bands note (`blockedBandsText`), hidden while AOE's long-term counts are in use. */
export function blockedBandsNote(text: string | null, stateCounts: boolean): string | null {
  return stateCounts ? null : text;
}

/**
 * The note beside the billed rate (Result step and the new-formula card) when the town of the loaded
 * FY2026 district is billed by more than one district on the State's books (`stateDistrictsOf`:
 * AOE's weighting file, not the registry's membership in `towns[town].districts`). The
 * page's rate is this district's alone; the town's billed rate mixes in its other districts, so the
 * note says that and links to Combine districts. It names no number as the town's rate.
 * `link` is the link's words; `lead` the words before it; `path` is from the site root (the island
 * adds the base), with the loaded district picked when Combine districts lists it.
 */
export interface SharedTownNote {
  readonly text: string;
  readonly lead: string;
  readonly link: string;
  readonly path: string;
}

/** What the page has loaded and picked, for `sharedTownNote`. */
export interface SharedTownPick {
  /** The mode in effect for this run. */
  readonly mode: Mode;
  /** The district a load filled the page from, and its budget year; null when none is loaded. */
  readonly loaded: { readonly entity: string; readonly year: number } | null;
  /**
   * The CLA town picker's selected index (`claSelectOptions` order: 0 is "Pick your town"), or -1
   * when the picker is hidden. A district with one town needs no pick.
   */
  readonly townPick: number;
}

/**
 * The town a loaded district's rate is for: its only town, or the town picked in the CLA town
 * picker (its options are `claSelectOptions(planDistrictInputs(entity, data).cla)`); null when the
 * district is unknown or no town is picked.
 */
export function loadedTown(entity: string, townPick: number, data: CombinerData): string | null {
  const towns = data.districts[entity]?.towns ?? [];
  if (towns.length === 1) return towns[0] as string;
  if (towns.length === 0 || townPick < 1) return null;
  const plan = planDistrictInputs(entity, data).cla;
  if (plan.kind !== 'choose') return null;
  return plan.choices[townPick - 1]?.town ?? null;
}

/**
 * The districts the State's FY2026 books bill `town` through (combiner.json
 * `towns[town].state_districts`, from AOE's weighting file town table); null when AOE lists no row
 * for the town, the town is unknown, or the data predates the field. This, not the registry's
 * membership (`towns[town].districts`), decides whether a town is shared: the registry also lists
 * Norwich in the Dresden interstate union and Fairfield in Maple Run, but the State bills each
 * through one district.
 */
export function stateDistrictsOf(town: string, data: CombinerData): readonly string[] | null {
  if (!Object.prototype.hasOwnProperty.call(data.towns, town)) return null;
  return data.towns[town]?.state_districts ?? null;
}

/** Whether the State's FY2026 books bill `town` through `entity` and no other district. */
export function billedByOneStateDistrict(town: string, entity: string, data: CombinerData): boolean {
  const districts = stateDistrictsOf(town, data);
  return districts !== null && districts.length === 1 && districts[0] === entity;
}

/** Whether a live FY2026 run has a district loaded for FY2026 (the gate both town lines share). */
function loadedForStateYear(pick: SharedTownPick, data: CombinerData): pick is SharedTownPick & { loaded: { entity: string; year: number } } {
  const { mode, loaded } = pick;
  if (mode.kind !== 'live' || mode.year !== STATE_YEAR || data.fiscal_year !== STATE_YEAR) return false;
  return loaded !== null && loaded.year === STATE_YEAR;
}

/**
 * The note for this run, or null: only in a live FY2026 mode (plain or adjusted), for a district
 * loaded for FY2026 whose town (`loadedTown`) the State also bills through other districts
 * (`stateDistrictsOf`). FY2027, FY2025, the example, "Type my own", a district with no town picked,
 * a town the State bills through one district, and a town the State lists no districts for get none.
 */
export function sharedTownNote(pick: SharedTownPick, data: CombinerData): SharedTownNote | null {
  if (!loadedForStateYear(pick, data)) return null;
  const { loaded } = pick;
  const town = loadedTown(loaded.entity, pick.townPick, data);
  if (town === null) return null;
  const districts = stateDistrictsOf(town, data) ?? [];
  if (!districts.includes(loaded.entity)) return null;
  const others = districts.filter((d) => d !== loaded.entity).length;
  if (others === 0) return null;
  const name = nameOf(town, data);
  const also = others === 1 ? 'another school district' : `${others} other school districts`;
  const rest = others === 1 ? 'the other district' : 'the other districts';
  const query = isListed(loaded.entity, data)
    ? `?${encodeCombiner({ year: STATE_YEAR, districts: [loaded.entity], factor: '', act84: '', density: '' })}`
    : '';
  return {
    text:
      `${name} also pays school tax to ${also}. The rate shown here is for this district alone. ` +
      `The rate ${name} pays mixes in ${rest} too.`,
    lead: 'To work with more than one district at a time, use',
    link: 'Combine districts',
    path: `/combiner/${query}`,
  };
}

/**
 * The line beside the billed rate (Result step, the new-formula card, the printable report) that
 * gives the Tax Department's published FY2026 homestead rate for the loaded district's town (owner's
 * decision 2026-12-21). Labelled as the Tax Department's; it never says why the page's rate differs.
 */
export interface StateRateLine {
  readonly text: string;
  /** The Tax Department's published homestead rate for the town (combiner.json `published_homestead_rate`). */
  readonly published: number;
  /** Whether the page's billed rate shows as the same 4-place figure. */
  readonly matches: boolean;
}

/** The words added when the page's billed rate shows as the same figure as the published one. */
export const STATE_RATE_MATCH_WORDS = 'This page’s rate matches it.';

/**
 * The State's-rate line for this run, or null. Only where the published town rate is the same kind
 * of figure as the page's: a live FY2026 mode (plain or adjusted), a district loaded for FY2026,
 * its town (`loadedTown`: its only town or the picked one) billed through that district alone on
 * the State's books (`billedByOneStateDistrict`), and a published rate on file. A town billed by
 * more districts pays a blend, which is not this district's rate, so it gets `sharedTownNote`
 * instead. `billed` is the page's billed homestead rate (null when it shows none); when it shows as
 * the same 4-place figure the line says so, and otherwise adds nothing: the page's rate is right
 * there, and the cause of a gap is not always known.
 */
export function stateRateLine(pick: SharedTownPick, billed: number | null, data: CombinerData): StateRateLine | null {
  if (!loadedForStateYear(pick, data)) return null;
  const { loaded } = pick;
  const town = loadedTown(loaded.entity, pick.townPick, data);
  if (town === null || !billedByOneStateDistrict(town, loaded.entity, data)) return null;
  const published = data.towns[town]?.published_homestead_rate ?? null;
  if (published === null || !Number.isFinite(published)) return null;
  const shown = formatValue(published, 'rate_per_100');
  const matches = billed !== null && Number.isFinite(billed) && formatValue(billed, 'rate_per_100') === shown;
  const text = `The Tax Department’s published rate for ${nameOf(town, data)} is ${shown}.`;
  return { text: matches ? `${text} ${STATE_RATE_MATCH_WORDS}` : text, published, matches };
}

/**
 * The CLA town picker's index a shared link opens on (`sharedDistrictOpen` sets the picker to it, so
 * the island's `townPick` reads it back): for a district that shows the picker, the first town option
 * whose CLA is the link's `cla` box (`sameBoxValue`), else 0 ("Pick your town"); -1 when the district
 * shows no picker (one town, or no CLA published). A link carries the box, not the picker.
 */
export function linkTownPick(entity: string, cla: string, data: CombinerData): number {
  const plan = planDistrictInputs(entity, data).cla;
  if (plan.kind !== 'choose') return -1;
  const options = claSelectOptions(plan);
  if (cla.trim() === '') return 0;
  const at = options.findIndex((o) => o.value !== '' && sameBoxValue(cla, o.value));
  return at < 0 ? 0 : at;
}

/**
 * What `sharedTownNote` reads on a page opened on a shared link. `loaded` is the link's district when
 * the open adopts it (the island's `sharedDistrictOpen`; the report's `rebuildFoundation`), else null:
 * then nothing is loaded. An adopted district is loaded for FY2026, with the town picker on the town
 * the link's `cla` box names (`linkTownPick`).
 */
export function linkedTownPick(mode: Mode, loaded: string | null, cla: string, data: CombinerData): SharedTownPick {
  if (loaded === null) return { mode, loaded: null, townPick: -1 };
  return { mode, loaded: { entity: loaded, year: STATE_YEAR }, townPick: linkTownPick(loaded, cla, data) };
}

/**
 * The part of combiner.json `sharedTownNote`, `stateRateLine` and `linkTownPick` read (districts'
 * names and towns; towns' names, CLAs, published homestead rates, registry and State districts; who
 * Combine districts leaves out), for a page that ships it to the browser (the foundation report).
 * The other figures are blank, so no other use may read it.
 */
export function townNoteData(data: CombinerData): CombinerData {
  const districts: CombinerData['districts'] = {};
  for (const [slug, d] of Object.entries(data.districts)) {
    districts[slug] = {
      entity: d.entity,
      label: d.label,
      su: null,
      towns: d.towns,
      adm_years: null,
      spending: null,
      state_placed_fte: null,
      poverty_185_fpl: null,
      english_learners: null,
      act84_decrease: null,
      blockers: [],
    };
  }
  const towns: CombinerData['towns'] = {};
  for (const [slug, t] of Object.entries(data.towns)) {
    towns[slug] = {
      label: t.label,
      cla: t.cla,
      cla_source: null,
      published_homestead_rate: t.published_homestead_rate,
      districts: t.districts,
      ...(t.state_districts === undefined ? {} : { state_districts: t.state_districts }),
    };
  }
  return {
    fiscal_year: data.fiscal_year,
    districts,
    towns,
    sus: {},
    groupings: [],
    ...(data.not_listed === undefined ? {} : { not_listed: data.not_listed.map((n) => ({ entity: n.entity, why: '' })) }),
  };
}
