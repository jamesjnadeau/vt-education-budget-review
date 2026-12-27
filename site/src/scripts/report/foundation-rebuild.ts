/**
 * Rebuild a /model/foundation/ what-if from its link, with no DOM: the
 * foundation report page's math.
 *
 * `openedFoundation` repeats what the island does on load (model-tool.ts): the
 * link's boxes (`decodeScenario`), its mode when the page offers it (else the
 * default year, `defaultLiveYear`), the estimates the link marks (`est`,
 * `est_low`), then the two year prefills into blank boxes (the statewide
 * average and the card's statewide rate, through `nextStatewideAverage`). A
 * change to those rules in the island must change this file too.
 * `rebuildFoundation` then runs `computeModel`, the function the island runs,
 * with the State's parts for the link's district where the island would load
 * them on opening the link (`sharedDistrictOpen` there, `stateLoadFromTable`
 * here; plan 2026-12-20-model-matches-state, Task 9).
 */
import type { InputEstimate } from '@vt-budget/model';

import { liveModeOptions, parseMode, type Mode } from '../adjusted-mode.ts';
import type { CombinerData, DistrictDensitySource } from '../combiner-view.ts';
import { densitySourceFor, refreshLegacyDensity } from '../district-density.ts';
import { computeModel, parametersFor, type ModelComputed } from '../model-compute.ts';
import {
  defaultLiveYear,
  exampleParameters,
  liveSets,
  publishedStatewideAverage,
  yearBaseRate,
  yearYield,
  type FoundationData,
  type RawParameterSet,
} from '../model-tool.ts';
import { LOWER_LIMIT_PARAM, SHARE_DISTRICT_ID, SHARE_PROJECTION_ID, decodeEstimated, decodeScenario, withoutDistrict, type Scenario } from '../share-link.ts';
import {
  linkedTownPick,
  sharedTownNote,
  stateLoadFromTable,
  stateRateLine,
  type SharedTownNote,
  type StateDistrictTable,
  type StateRateLine,
} from '../state-parts.ts';
import { districtOffer, type TownProjections } from '../student-projection.ts';
import { nextStatewideAverage } from '../statewide-average.ts';
import { decodeReportExtras } from './report-links.ts';

const MODE_ID = 'parameter-mode';

/** The page's year options, by value, as its picker lists them (`liveModeOptions`, then the example). */
function modeValues(sets: readonly RawParameterSet[]): Set<string> {
  const live = liveSets([...sets]);
  return new Set([...liveModeOptions(live.map((s) => ({ fiscal_year: s.fiscal_year, label: '' }))).map((o) => o.value), 'example']);
}

/** Put a prefill into a box: a blank result clears it. A box it fills is a State figure. */
function setBox(scenario: Scenario, id: string, field: string, filled: Set<string>): void {
  if (field === '') delete scenario[id];
  else {
    scenario[id] = field;
    filled.add(id);
  }
}

/** The boxes, mode and estimates the page holds after opening `query`, with no typing. */
export function openedFoundation(
  query: string,
  sets: readonly RawParameterSet[],
  foundation: FoundationData,
): { mode: Mode; scenario: Scenario; estimates: Map<string, InputEstimate>; filled: Set<string> } {
  const scenario = decodeScenario(query);
  const linked = scenario[MODE_ID];
  const opening = defaultLiveYear(liveSets([...sets]));
  const value = linked !== undefined && modeValues(sets).has(linked) ? linked : opening === null ? undefined : String(opening);
  if (value === undefined) delete scenario[MODE_ID];
  else scenario[MODE_ID] = value;
  const mode = parseMode(value);

  // A field the link marks as an estimate stays one (model-tool.ts, after applyScenario).
  const estimates = new Map<string, InputEstimate>();
  for (const id of decodeEstimated(query)) estimates.set(id, { how: 'a suggestion carried in the shared link' });
  for (const id of decodeEstimated(query, LOWER_LIMIT_PARAM)) {
    estimates.set(id, { how: 'a lower limit carried in the shared link', lowerLimit: true });
  }

  // applyYearPrefills(): the statewide average, then the card's statewide rate (only where the card can show).
  const published =
    mode.kind === 'example'
      ? (exampleParameters().inputs.get('statewide_average_per_pupil')?.value ?? null)
      : publishedStatewideAverage(sets.find((s) => s.fiscal_year === mode.year));
  const filled = new Set<string>();
  const average = nextStatewideAverage(published, scenario['statewide-avg'] ?? '', null);
  if (average !== null) setBox(scenario, 'statewide-avg', average.field, filled);
  if (mode.kind === 'example' || foundation.set !== null) {
    const rate = nextStatewideAverage(yearBaseRate(mode, sets), scenario['foundation-rate'] ?? '', null);
    if (rate !== null) setBox(scenario, 'foundation-rate', rate.field, filled);
    const yieldStart = nextStatewideAverage(yearYield(mode, sets), scenario['foundation-yield'] ?? '', null);
    if (yieldStart !== null) setBox(scenario, 'foundation-yield', yieldStart.field, filled);
  }
  return { mode, scenario, estimates, filled };
}

export type FoundationRebuild =
  | {
      kind: 'ran';
      mode: Mode;
      scenario: Scenario;
      estimates: Map<string, InputEstimate>;
      /** The boxes the page filled on opening the link (the year's statewide average and rate). */
      filled: Set<string>;
      computed: ModelComputed;
      extras: ReturnType<typeof decodeReportExtras>;
      /**
       * The district the page opened on this link loads (the island's `sharedDistrictOpen`): the
       * link's district when it gets the State's parts here (`stateLoadFromTable`); null otherwise.
       */
      loaded: string | null;
      /** Where the density box's State figure comes from in the run's year (the page's embedded `district_density_sources`); null in the example or with none. */
      densitySource: DistrictDensitySource | null;
    }
  | { kind: 'none'; message: string };

export const NO_CHOICES_MESSAGE = 'This link has no choices in it. Open the page, fill in the steps, then open the report from there.';
export const NO_FILE_MESSAGE = 'No law numbers are on file for this year.';

/**
 * The foundation what-if a link describes, worked out as the page works it out; or why it cannot run.
 * With `stateDistricts` (the report page's build-time table, Task 9), the link's district gets the
 * State's parts by the island's rule (`stateLoadFromTable`): a fresh FY2026 load, so the link's
 * boxes count as edited where they differ from what that load fills. Without it, or for a district
 * or year with no parts, the run is the one before links carried the district. A district alone is
 * not a choice.
 */
export function rebuildFoundation(
  query: string,
  inputs: {
    sets: readonly RawParameterSet[];
    foundation: FoundationData;
    stateDistricts?: StateDistrictTable;
    /** combiner.json's `district_density_sources` (the report page's `__VT_DENSITY_SOURCES__`). */
    densitySources?: CombinerData['district_density_sources'];
    /** town-projections.json, for a link on our projection (`SHARE_PROJECTION_ID`). */
    projections?: TownProjections | null;
  },
): FoundationRebuild {
  if (Object.keys(withoutDistrict(decodeScenario(query))).length === 0) return { kind: 'none', message: NO_CHOICES_MESSAGE };
  const opened = openedFoundation(query, inputs.sets, inputs.foundation);
  const extras = decodeReportExtras(query);
  const parameters = parametersFor(opened.mode, inputs.sets);
  const district = opened.scenario[SHARE_DISTRICT_ID] ?? extras.district;
  const stateLoad = stateLoadFromTable(inputs.stateDistricts, district, opened.mode);
  // An old link's Census density opens as the State's figure, as on the page (sharedDistrictOpen; decision Q4).
  const row = stateLoad === null || district === undefined || district === null ? undefined : inputs.stateDistricts?.[district];
  if (stateLoad !== null && row?.legacy_density !== undefined) {
    // Only a density the link marks as an estimate (a lower limit is not one), as on the page (review 2a).
    const marked = opened.estimates.has('density') && opened.estimates.get('density')?.lowerLimit !== true;
    opened.scenario = refreshLegacyDensity(opened.scenario, row.legacy_density, stateLoad.loaded.get('density') ?? '', marked);
  }
  // As on the page: the district the link names, with counts for the year it opens in; today's counts if we cannot project it.
  const projected = opened.scenario[SHARE_PROJECTION_ID];
  const offer =
    projected === undefined || opened.mode.kind !== 'live'
      ? null
      : districtOffer(inputs.projections ?? null, { district: projected, year: opened.mode.year }, opened.mode, (slug) => slug);
  const computed = computeModel((id) => opened.scenario[id] ?? '', {
    mode: opened.mode,
    parameters,
    foundation: inputs.foundation,
    estimates: opened.estimates,
    stateLoad,
    projection: offer?.ok ? offer : null,
  });
  if (computed === null) return { kind: 'none', message: NO_FILE_MESSAGE };
  const densitySource = densitySourceFor(inputs.densitySources, opened.mode.kind === 'live' ? opened.mode.year : null);
  return { kind: 'ran', ...opened, computed, extras, loaded: stateLoad === null ? null : (district ?? null), densitySource };
}

/**
 * The shared-town note /model/ shows for the page this link opens (`sharedTownNote`, one copy of the
 * rule and the words): the district the open loads (`loaded`) and the town the link's CLA box picks
 * (`linkedTownPick`). `data` is combiner.json, or its `townNoteData` part.
 */
export function rebuiltTownNote(
  rebuilt: Pick<Extract<FoundationRebuild, { kind: 'ran' }>, 'mode' | 'scenario' | 'loaded'>,
  data: CombinerData,
): SharedTownNote | null {
  return sharedTownNote(linkedTownPick(rebuilt.mode, rebuilt.loaded, rebuilt.scenario['cla'] ?? '', data), data);
}

/**
 * The Tax Department's-rate line /model/ shows for the page this link opens (`stateRateLine`, one
 * copy of the rule and the words): the district the open loads, the town the link's CLA box picks,
 * and the billed rate the rebuild works out. `data` is combiner.json, or its `townNoteData` part.
 */
export function rebuiltStateRateLine(
  rebuilt: Pick<Extract<FoundationRebuild, { kind: 'ran' }>, 'mode' | 'scenario' | 'loaded' | 'computed'>,
  data: CombinerData,
): StateRateLine | null {
  const pick = linkedTownPick(rebuilt.mode, rebuilt.loaded, rebuilt.scenario['cla'] ?? '', data);
  return stateRateLine(pick, rebuilt.computed.rate.billedRate.value, data);
}
