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

import { combinedDensity, nameOf, type CombinerData, type DistrictDensitySource } from './combiner-view.ts';
import type { InputPlan } from './district-inputs.ts';
import type { Scenario } from './share-link.ts';
// A function used only when called, so the import cycle (state-parts -> district-inputs -> here) is harmless.
import { sameBoxValue } from './state-parts.ts';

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
  let text =
    `It uses the Census estimate of people on July 1, ${source.population_year}, from the Agency of Education’s 2025 sparsity file. ` +
    'The area is measured the way the Agency of Education does, including lake water.';
  if (source.population_year < source.census_vintage) text += ` The Census has since revised its ${source.population_year} estimates a little.`;
  return text;
}

/**
 * The density box's plan for `entity` in `fiscalYear`: the State's figure, ticked, with its note; or
 * a refusal that says why there is none (no towns, a town the file lacks, no figure for the year).
 */
export function districtDensityPlan(entity: string, data: CombinerData, fiscalYear: number): InputPlan {
  const district = data.districts[entity];
  if (district === undefined || district.towns.length === 0) return { kind: 'refuse', reason: DENSITY_NOT_PUBLISHED };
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
export function districtDensityText(entity: string, data: CombinerData, fiscalYear: number): string {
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
 * (blank if absent) is the old load's (`legacy`, by `sameBoxValue`), it becomes what a load fills
 * now (`fresh`; left out when blank), so the box opens as loaded, not typed. Any other density is the
 * sharer's own and the scenario is returned unchanged.
 */
export function refreshLegacyDensity(scenario: Scenario, legacy: string, fresh: string): Scenario {
  if (!sameBoxValue(scenario['density'] ?? '', legacy)) return scenario;
  const { density: _old, ...rest } = scenario;
  return fresh.trim() === '' ? rest : { ...rest, density: fresh };
}
