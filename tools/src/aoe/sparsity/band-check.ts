/**
 * Does the sparsity record reproduce the sparsity bands AOE actually used?
 *
 * For each district in an AOE weighting record: district density = sum of its
 * towns' July 1 population (the year given) / sum of their area, each town
 * counted once (a district holding Barton ID and Orleans ID counts Barton
 * once), banded by § 4010(d)(4) (`sparsityBand` in the engine), compared with
 * the weight AOE applied (`sparsity_weighted / lt_adm` for FY2026, `sparsity /
 * two_year_adm` for FY2027, to the nearest band).
 *
 * Read-only. The tests use it, and so does the FY2026 sparsity weights table
 * (`weights-table.ts`, published at /methodology/sparsity-weights/).
 */

import { sparsityArea, sparsityBand, type SparsityRecord, type SparsityTown } from '@vt-budget/model';

import type { Fy26Record, Fy27Record } from '../weighting/record.ts';

/** The weight each § 4010(d)(4) band carries in FY2026 and FY2027. */
const BAND_WEIGHT: Readonly<Record<string, number>> = {
  'weights.sparsity.density_under_36': 0.15,
  'weights.sparsity.density_36_to_55': 0.12,
  'weights.sparsity.density_55_to_100': 0.07,
};
const WEIGHTS = [0.15, 0.12, 0.07, 0] as const;

/** The FY2026/FY2027 weight a district density falls in (0 at 100 or more). */
export const weightForDensity = (density: number): number => BAND_WEIGHT[sparsityBand(density) ?? ''] ?? 0;
/** The band weight nearest the weight AOE applied (its sparsity amount over its count). */
export const nearestWeight = (implied: number): number =>
  WEIGHTS.reduce((a, b) => (Math.abs(b - implied) < Math.abs(a - implied) ? b : a));

export interface BandCheckOptions {
  /** `land` exists only so a test can show why the record adds water. */
  readonly area?: 'land_plus_water' | 'land';
  /** Required for a FY2027 record, which carries no town lists: the FY2026 record's. */
  readonly towns?: Fy26Record;
}

export interface BandCheckResult {
  readonly compared: number;
  readonly matched: number;
  /** District entities whose band from the record differs from AOE's. */
  readonly misses: string[];
  /** Districts with a town the record does not hold. */
  readonly notCompared: string[];
  /** FY2027 districts AOE suppressed (or with no FY2026 town list). */
  readonly suppressed: string[];
  /** Density of every compared district, by entity. */
  readonly density: Record<string, number>;
  /**
   * What each compared district's density is built from: people (the year
   * given) and land and water area, each municipality counted once; the
   * district's town entities in AOE's row order; and the weight AOE applied.
   */
  readonly parts: Record<
    string,
    { people: number; land_sq_mi: number; water_sq_mi: number; towns: string[]; implied: number }
  >;
}

export function bandCheck(
  record: SparsityRecord,
  weighting: Fy26Record | Fy27Record,
  year: number,
  options: BandCheckOptions = {},
): BandCheckResult {
  if (!record.population_years.includes(year)) {
    throw new Error(`The sparsity record has no July 1, ${year} estimate (it holds ${record.population_years.join(', ')}).`);
  }
  const area = options.area ?? 'land_plus_water';
  const byEntity = new Map(record.towns.map((t) => [t.entity, t]));

  const districts: Array<{ entity: string; towns: string[]; implied: number }> = [];
  const suppressed: string[] = [];
  if (weighting.fiscal_year === 2026) {
    for (const d of (weighting as Fy26Record).districts) {
      const lt = d.rows.reduce((a, r) => a + r.lt_adm, 0);
      if (lt <= 0) continue;
      districts.push({
        entity: d.entity,
        towns: d.rows.map((r) => r.town_entity),
        implied: d.rows.reduce((a, r) => a + r.sparsity_weighted, 0) / lt,
      });
    }
  } else {
    if (!options.towns) throw new Error('A FY2027 band check needs the FY2026 record for district town lists (options.towns).');
    const townsOf = new Map(options.towns.districts.map((d) => [d.entity, d.rows.map((r) => r.town_entity)]));
    for (const d of (weighting as Fy27Record).districts) {
      const towns = townsOf.get(d.entity);
      if (typeof d.two_year_adm !== 'number' || typeof d.sparsity !== 'number' || d.two_year_adm <= 0 || !towns) {
        suppressed.push(d.entity);
        continue;
      }
      districts.push({ entity: d.entity, towns, implied: d.sparsity / d.two_year_adm });
    }
  }

  const key = String(year);
  const misses: string[] = [];
  const notCompared: string[] = [];
  const density: Record<string, number> = {};
  const parts: BandCheckResult['parts'] = {};
  let matched = 0;
  for (const d of districts) {
    const found = d.towns.map((t) => byEntity.get(t));
    if (found.some((t) => t === undefined)) {
      notCompared.push(d.entity);
      continue;
    }
    const once = new Map<string, SparsityTown>();
    for (const t of found as SparsityTown[]) once.set(t.municipality, t);
    const people = [...once.values()].reduce((a, t) => a + (t.population[key] ?? 0), 0);
    const sqMi = [...once.values()].reduce((a, t) => a + (area === 'land' ? t.land_sq_mi : sparsityArea(t)), 0);
    const value = people / sqMi;
    density[d.entity] = value;
    parts[d.entity] = {
      people,
      land_sq_mi: [...once.values()].reduce((a, t) => a + t.land_sq_mi, 0),
      water_sq_mi: [...once.values()].reduce((a, t) => a + t.water_sq_mi, 0),
      towns: [...new Set(d.towns)],
      implied: d.implied,
    };
    if (weightForDensity(value) === nearestWeight(d.implied)) matched++;
    else misses.push(d.entity);
  }
  return { compared: districts.length - notCompared.length, matched, misses, notCompared, suppressed, density, parts };
}
