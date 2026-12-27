/**
 * Rebuild a combiner what-if from its link, with no DOM: the report page's math.
 *
 * `openedCombinerState` repeats the combiner island's load order and fill rules
 * (combiner-tool.ts: `DEFAULTS`, `applyState`, the statewide average and rate
 * prefills, `renderDensity`, `renderAct84`, `renderSubgroupEstimates`, `renderFy2025`) so the
 * boxes hold what the page holds after opening the same link with no typing.
 * The island keeps its own copy of those rules; a change to a fill rule there
 * must change this file too (combiner-rebuild.test.ts pins each fill to the
 * island's own helper).
 *
 * `rebuildCombiner` then runs the same pure code the island runs:
 * `planCombiner` -> `runCombiner` -> `pickerTowns` -> `foundationForTowns`.
 */
import { runCombiner, type CombinerResult, type DeflatorRecord } from '@vt-budget/model';

import type { PrefillSpending } from '../adm-prefill.ts';
import { combinerFy2025, foundationForTowns, type CombinerFoundation } from '../combiner-foundation.ts';
import { combinerBoxValues, fy2025Fill, linkedFy2025 } from '../combiner-result.ts';
import { decodeCombiner, linkTicks, type CombinerShareState } from '../combiner-share.ts';
import { pickerTowns, type CombinerPickerTown } from '../combiner-strips.ts';
import {
  MIN_DISTRICTS_MESSAGE,
  combinedSubgroupEstimate,
  modeOf,
  planCombiner,
  pooledAct84Start,
  readyPicks,
  stateDensity,
  type CombinerData,
  type CombinerPlan,
} from '../combiner-view.ts';
import { foundationOrNull, foundationSetOf, toParameterSet, type RawParameterSet } from '../foundation-params.ts';
import { homesteadBaseRate, liveSets, publishedStatewideAverage } from '../model-tool.ts';
import { offerProjection, type TownProjections } from '../student-projection.ts';
import { nextStatewideAverage } from '../statewide-average.ts';

/** FY2025 spending by district and year, as the combiner page hands it in. */
export type CombinerSpending = Readonly<Record<string, Readonly<Record<string, PrefillSpending>>>>;

/** What the page fills boxes from: the year's published statewide average, its base rate, FY2025 spending. */
export interface CombinerStarts {
  publishedAverage: number | null;
  baseRate: number | null;
  spending: CombinerSpending;
}

/**
 * The page's starting values for blank boxes (combiner-tool.ts `DEFAULTS`). The Act 84 box follows the picks
 * instead (`pooledAct84Start`, Act 84 Sec. 3(g)(1)), as the density box does.
 */
const DEFAULTS = { factor: '1' } as const;

/**
 * The boxes as the page holds them after opening `linked` with no typing, in
 * the page's load order: the defaults into blank boxes, then the link, then the
 * statewide average and rate, then the boxes that follow the picks.
 */
export function openedCombinerState(linked: CombinerShareState, data: CombinerData, starts: CombinerStarts): CombinerShareState {
  const ready = readyPicks(linked.districts, data, modeOf(linked));
  const opened: CombinerShareState = { ...linked };
  for (const [key, value] of Object.entries(DEFAULTS) as Array<[keyof typeof DEFAULTS, string]>) {
    if (opened[key].trim() === '') opened[key] = value;
  }
  if (opened.avg.trim() === '') opened.avg = nextStatewideAverage(starts.publishedAverage, '', null)?.field ?? '';
  if ((opened.frate ?? '').trim() === '') opened.frate = nextStatewideAverage(starts.baseRate, '', null)?.field ?? '';
  if (opened.density.trim() === '') opened.density = String(stateDensity(ready, data)?.density ?? '');
  if (opened.act84.trim() === '') opened.act84 = String(pooledAct84Start(ready, data).value);
  if (opened.povertyEstimate) opened.poverty = String(combinedSubgroupEstimate(ready, data, 'frl')?.sum ?? '');
  if (opened.elEstimate) opened.el = String(combinedSubgroupEstimate(ready, data, 'ell')?.sum ?? '');
  // A linked FY2025 figure that is not a number is ignored like a blank (linkedFy2025).
  const fy2025 = linkedFy2025(opened.fy2025);
  opened.fy2025 = fy2025 !== '' ? fy2025 : (fy2025Fill(false, combinerFy2025(ready, starts.spending), ready.length).value ?? '');
  return opened;
}

/** What a link said that the page could not use. */
export interface RebuildNotes {
  unknown: string[];
  ignoredYear: string | null;
}

export type CombinerRebuild =
  | {
      kind: 'ran';
      /** The state as the link carried it. */
      linked: CombinerShareState;
      /** The boxes as the page holds them after opening the link. */
      state: CombinerShareState;
      plan: Extract<CombinerPlan, { kind: 'ready' }>;
      result: CombinerResult;
      towns: CombinerPickerTown[];
      ticks: Set<string>;
      foundation: CombinerFoundation | null;
      set: RawParameterSet;
      foundationSet: RawParameterSet | null;
      starts: CombinerStarts;
      notes: RebuildNotes;
    }
  | { kind: 'none'; message: string; notes: RebuildNotes };

export const NO_YEAR_MESSAGE = 'No law numbers are on file for this year.';

/** The combiner what-if a link describes, worked out as the page works it out; or why it cannot run. */
export function rebuildCombiner(
  query: string,
  inputs: { data: CombinerData; sets: RawParameterSet[]; spending: CombinerSpending; series: DeflatorRecord | null; projections?: TownProjections | null },
): CombinerRebuild {
  const { data, sets, spending, series } = inputs;
  const decoded = decodeCombiner(query, new Set(Object.keys(data.districts)));
  const notes: RebuildNotes = { unknown: decoded.unknown, ignoredYear: decoded.ignoredYear };
  const set = liveSets(sets).find((s) => s.fiscal_year === data.fiscal_year);
  if (set === undefined) return { kind: 'none', message: NO_YEAR_MESSAGE, notes };
  const yearParams = toParameterSet(set);
  const foundationSet = foundationSetOf(sets);
  const params = foundationOrNull(yearParams, foundationSet, false, series, () => {})?.parameters ?? yearParams;
  const starts: CombinerStarts = { publishedAverage: publishedStatewideAverage(set), baseRate: homesteadBaseRate(yearParams), spending };
  const state = openedCombinerState(decoded.state, data, starts);
  const plan = planCombiner(state, data);
  if (plan.kind === 'too_few') return { kind: 'none', message: MIN_DISTRICTS_MESSAGE, notes };
  if (plan.kind === 'input') return { kind: 'none', message: plan.items[0]?.text ?? plan.message, notes };
  const result = runCombiner(params, plan.members, plan.options);
  const towns = pickerTowns(result, data);
  const ticks = linkTicks(decoded.state.towns, towns);
  const box: Record<string, string | undefined> = { 'combiner-fy2025': state.fy2025, 'combiner-frate': state.frate, 'combiner-fyield': state.fyield };
  // As on the page: with no projection for these picks, the link runs on today's counts.
  const offer = state.projected === true ? offerProjection(inputs.projections ?? null, readyPicks(state.districts, data, modeOf(state)), data.fiscal_year, (s) => s) : null;
  const built = foundationForTowns(result, { boxes: combinerBoxValues((id) => box[id] ?? '', starts.baseRate), series, projection: offer?.ok ? offer : null });
  const foundation = built.district === null ? null : built;
  return { kind: 'ran', linked: decoded.state, state, plan, result, towns, ticks, foundation, set, foundationSet, starts, notes };
}
