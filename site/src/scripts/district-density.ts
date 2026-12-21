/**
 * The density box's start for a district loaded on /model/ and /model/foundation/ (plan
 * 2026-12-21-model-aoe-density, P2): the State's figure for the fiscal year in effect, as
 * combiner.json holds it (`districts[*].state_density_by_year`, `district_density_sources`; P1).
 * FY2025-FY2027 come from the Agency of Education's 2025 sparsity file at July 1 of fiscal year − 3
 * over land plus water, FY2028 from AOE's own district figure in its preliminary calculator. A year
 * with no figure gives nothing, never another year's figure.
 *
 * The figure stays a ticked estimate in every year (decision Q6), not the State's reported count.
 *
 * This is pure: no DOM.
 */

import { sparsityBand, type ParameterSet } from '@vt-budget/model';

import { combinedDensity, nameOf, type CombinerData, type DistrictDensitySource } from './combiner-view.ts';
import type { InputPlan } from './district-inputs.ts';
import type { ModelComputed } from './model-compute.ts';
import type { Scenario } from './share-link.ts';
// A function used only when called, so the import cycle (state-parts -> district-inputs -> here) is harmless.
import { sameBoxValue, type StateLoad, type StateParts } from './state-parts.ts';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "2026-12-18" → "December 18, 2026" (read as written, no time zone). The text itself when it is not a date. */
export function longDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (m === null) return iso;
  const month = MONTHS[Number(m[2]) - 1];
  if (month === undefined) return iso;
  return `${month} ${Number(m[3])}, ${m[1]}`;
}

/** "A", "A and B", "A, B and C". */
function andList(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The box's reason for a district with no towns (the 27 supervisory unions; decision Q7). */
export const DENSITY_NOT_PUBLISHED = 'The population density for this district is not published.';

/** The box's reason with no tax year picked (the example). */
export const DENSITY_PICK_A_YEAR = 'Pick a tax year and this box can start from the State’s figure.';

function noFigure(fiscalYear: number): string {
  return `The Agency of Education’s files have no figure for this district for FY${fiscalYear}, so nothing is filled in. Enter your own estimate or leave it blank.`;
}

/** Where the figure comes from, in the note's words (after the figure's own sentence). */
function sourceWords(source: DistrictDensitySource): string {
  if (source.kind === 'weighting_calculator') {
    return (
      `It is the Agency of Education’s own figure, from its FY${source.fiscal_year} calculator, which is not final yet (data as of ${longDate(source.data_as_of)}). ` +
      'The area includes lake water.'
    );
  }
  // The release the file's estimates come from (owner's decision 2026-12-21, review 3a): said in
  // every sparsity-file year, as the Census publishes newer releases that differ a little.
  return (
    `It uses the Census estimate of people on July 1, ${source.population_year}, from the Agency of Education’s 2025 sparsity file. ` +
    `That estimate is from the Census’s ${source.census_vintage} release (Vintage ${source.census_vintage}). Later releases differ a little. ` +
    'The area is measured the way the Agency of Education does, including lake water.'
  );
}

/**
 * The density box's plan for `entity` in `fiscalYear`: the State's figure, ticked, with its note; or
 * a refusal that says why there is none (no towns, no year picked, a town the file lacks, no figure
 * for the year). The one place the box's plan checks for towns (`planDistrictInputs` calls it).
 */
export function districtDensityPlan(entity: string, data: CombinerData, fiscalYear: number | null): InputPlan {
  const district = data.districts[entity];
  if (district === undefined || district.towns.length === 0) return { kind: 'refuse', reason: DENSITY_NOT_PUBLISHED };
  if (fiscalYear === null) return { kind: 'refuse', reason: DENSITY_PICK_A_YEAR };
  const key = String(fiscalYear);
  const entry = Object.prototype.hasOwnProperty.call(district.state_density_by_year ?? {}, key) ? district.state_density_by_year?.[key] : undefined;
  const source = Object.prototype.hasOwnProperty.call(data.district_density_sources ?? {}, key) ? data.district_density_sources?.[key] : undefined;
  if (entry === undefined || source === undefined) return { kind: 'refuse', reason: noFigure(fiscalYear) };
  if (typeof entry.density !== 'number') {
    if (entry.missing.length === 0) return { kind: 'refuse', reason: noFigure(fiscalYear) };
    const names = entry.missing.map((slug) => nameOf(slug, data));
    return {
      kind: 'refuse',
      reason: `The State’s figure for this district is not complete: ${andList(names)} ${names.length === 1 ? 'has' : 'have'} no figure in the Agency of Education’s file, so nothing is filled in. Enter your own estimate or leave it blank.`,
    };
  }
  let note = `The State’s figure for this district: ${entry.density} people per square mile, for FY${fiscalYear}. ${sourceWords(source)}`;
  // One sentence per town, as the combiner's note: a village already shown under its town's name is not named.
  const byTown = new Map<string, string[]>();
  for (const v of entry.villages) {
    const name = nameOf(v.village, data);
    if (name.toLowerCase() === v.town.toLowerCase()) continue;
    const list = byTown.get(v.town) ?? [];
    list.push(name);
    byTown.set(v.town, list);
  }
  for (const [town, names] of [...byTown].sort(([a], [b]) => a.localeCompare(b))) {
    note += ` ${andList(names)} ${names.length === 1 ? 'is' : 'are'} counted as part of ${town}, because the file lists whole towns.`;
  }
  return { kind: 'suggest', value: entry.density, note, tickByDefault: true };
}

/**
 * Where the density box's State figure comes from in a sparsity-file year, for the reports and CSVs of
 * /combiner/ (plan 2026-12-19-combiner-rate-today, P1) and /model/foundation/ (`densitySourceLine`).
 */
export function stateDensitySourceLine(year: number): string {
  return (
    `Agency of Education, Schools Sparsity and Population Density 2025: the Census estimate for July 1, ${year}, ` +
    'over the towns’ area measured the way the Agency of Education does, including lake water (Census 2023 land and water area)'
  );
}

/** The foundation report's source line for the density box, for the year's source (plan 2026-12-21-model-aoe-density, Task 2.3). */
export function densitySourceLine(source: DistrictDensitySource): string {
  if (source.kind === 'sparsity_file') return stateDensitySourceLine(source.population_year);
  return (
    `Agency of Education, FY${source.fiscal_year} LTWADM calculator, not final (data as of ${longDate(source.data_as_of)}): ` +
    'its own population density for the district, with the area including lake water'
  );
}

/** The year's density source in `data`, or null (a key only on Object's prototype is not a year). */
export function densitySourceFor(sources: Readonly<Record<string, DistrictDensitySource | undefined>> | null | undefined, fiscalYear: number | null): DistrictDensitySource | null {
  if (sources === null || sources === undefined || fiscalYear === null) return null;
  const key = String(fiscalYear);
  if (!Object.prototype.hasOwnProperty.call(sources, key)) return null;
  return sources[key] ?? null;
}

/** The line under the density box for `entity` in `fiscalYear`: the plan's note, or its reason. */
export function districtDensityText(entity: string, data: CombinerData, fiscalYear: number | null): string {
  const plan = districtDensityPlan(entity, data, fiscalYear);
  return plan.kind === 'suggest' ? plan.note : plan.kind === 'refuse' ? plan.reason : plan.note;
}

/**
 * The density a district load put in the box before this change: the Census 2020 count over the
 * towns' land area (`combinedDensity`), as text, blank where there was none. An FY2026 link made
 * then carries it (plan 2026-12-21-model-aoe-density, Task 2.4; decision Q4).
 */
export function legacyCensusDensity(entity: string, data: CombinerData): string {
  return String(combinedDensity([entity], data)?.density2020 ?? '');
}

/**
 * An old link's scenario with its density brought up to date (decision Q4): when the link's density
 * is the old load's (`legacy`, by `sameBoxValue`) and the link marks it as an estimate (`estimated`:
 * the page marked its ticked suggestion so), or the link has no density where the old load had none,
 * it becomes what a load fills now (`fresh`; left out when blank), so the box opens as loaded, not
 * typed. Any other density, including the old figure typed (no estimate mark), is the sharer's own
 * and the scenario is returned unchanged (owner's decision 2026-12-21, review 2a).
 */
export function refreshLegacyDensity(scenario: Scenario, legacy: string, fresh: string, estimated: boolean): Scenario {
  const density = (scenario['density'] ?? '').trim();
  const old = density === '' ? legacy.trim() === '' : estimated && sameBoxValue(density, legacy);
  if (!old) return scenario;
  const { density: _old, ...rest } = scenario;
  return fresh.trim() === '' ? rest : { ...rest, density: fresh };
}

/** The note under the density box when the State counted the district in another density group (decision Q5). */
export const DENSITY_BAND_NOTE =
  'The State counted this district in a different density group than this number gives. The page uses the State’s weighted pupil count unless you change this box.';

const SPARSITY_KEYS = ['weights.sparsity.density_under_36', 'weights.sparsity.density_36_to_55', 'weights.sparsity.density_55_to_100'] as const;

/**
 * The band note (plan 2026-12-21-model-aoe-density, Task 2.5; decision Q5), or null: the State's
 * weight is the year's sparsity weight (or 0, no weight) nearest AOE's published sparsity amount over
 * its long-term count; the box's is the weight of the band its number falls in (`sparsityBand`, 0
 * outside every band). A note when the two differ. Null with no published amount, no long-term count,
 * or a box that is not a number.
 */
export function densityBandNote(parts: StateParts, density: string, parameters: ParameterSet): string | null {
  const amount = parts.weights.sparsity;
  const longTerm = Object.values(parts.long_term.bands).reduce<number>((sum, n) => sum + (n ?? 0), 0);
  const text = density.trim();
  const value = text === '' ? Number.NaN : Number(text);
  if (amount === null || !(longTerm > 0) || !Number.isFinite(value)) return null;
  const weightOf = (key: string): number | null => {
    const v = parameters.parameters.get(key)?.value;
    return typeof v === 'number' ? v : null;
  };
  const weights = [0, ...SPARSITY_KEYS.map(weightOf).filter((w): w is number => w !== null)];
  const share = amount / longTerm;
  const state = weights.reduce((best, w) => (Math.abs(w - share) < Math.abs(best - share) ? w : best));
  const band = sparsityBand(value);
  const box = band === null ? 0 : weightOf(band);
  if (box === null) return null;
  return box === state ? null : DENSITY_BAND_NOTE;
}

/**
 * The band note for a run on the page: only while the State's sparsity amount is in use (a State load
 * in effect with the density box as loaded and the counts not edited; `computed.state` says so), else
 * null, so the note's "unless you change this box" is always true.
 */
export function runDensityBandNote(
  computed: Pick<ModelComputed, 'state' | 'parameters'> | null,
  stateLoad: StateLoad | null,
  density: string,
): string | null {
  if (computed === null || computed.state === null || stateLoad === null) return null;
  if (computed.state.computed.has('sparsity')) return null;
  return densityBandNote(stateLoad.parts, density, computed.parameters);
}
