/**
 * Town population and area for the sparsity weight's population density
 * (16 V.S.A. § 4010(d)(4)), as recorded from the Agency of Education's
 * "Schools Sparsity and Population Density 2025" workbook
 * (`warehouse/aoe-sparsity/sbe-2025.yaml`, written by `npm run sparsity:import`).
 *
 * Pure: types and arithmetic only. Nothing here reads a file.
 */

export interface SparsityTown {
  /** Registry town entity (`town/...`). */
  readonly entity: string;
  /** The municipality's name as the AOE workbook prints it ("Saint Albans City"). */
  readonly municipality: string;
  /** The Census name the workbook carries ("Saint Albans city" is "St. Albans city"). */
  readonly geographic_area: string;
  /** July 1 population estimates, keyed by year ("2023"). */
  readonly population: Readonly<Record<string, number>>;
  readonly land_sq_mi: number;
  readonly water_sq_mi: number;
  /**
   * Set on the six incorporated villages and village school districts the
   * workbook has no row for: the municipality (town) whose whole figures the
   * entry carries. A municipality, not an entity, because the registry has no
   * plain town entity for Barton, Bennington or Bradford.
   */
  readonly part_of?: string;
}

/** A municipality in the workbook that no registry town matches. Kept, never dropped. */
export interface SparsityUnmatched {
  readonly municipality: string;
  readonly geographic_area: string;
  readonly population: Readonly<Record<string, number>>;
  readonly land_sq_mi: number;
  readonly water_sq_mi: number;
  readonly reason: string;
}

export interface SparsityRecord {
  readonly schema_version: '1.0';
  readonly source: string;
  readonly document_date: string;
  readonly census_vintage: number;
  readonly area_measure: 'aland_plus_awater';
  readonly water_source: { readonly file: string; readonly sha256: string; readonly vintage: string };
  readonly population_years: readonly number[];
  readonly towns: readonly SparsityTown[];
  readonly not_matched: readonly SparsityUnmatched[];
}

/**
 * The area a sparsity density divides by: land plus water, in square miles.
 *
 * - 16 V.S.A. § 4010(d)(4)-(5) measures "persons per square mile residing
 *   within the land area of the geographic boundaries of a school district".
 * - AOE's LTWADM calculation guide divides by "VCGI district Area": the
 *   Vermont Center for Geographic Information's town boundaries, which take in
 *   the water inside town lines. With land plus water the AOE workbook
 *   reproduces AOE's FY2026 sparsity band for 121 of 122 districts; with land
 *   alone, 116.
 * - The owner ruled on 2026-12-19 (plan 2026-12-19-combiner-rate-today, Q43)
 *   that the combiner measures the way AOE does. `docs/follow-ups.md` records
 *   the gap with the statute.
 *
 * Every sparsity density goes through this one function, so the measure lives
 * in one place. The small/sparse screen is a different rule and stays on land.
 */
export function sparsityArea(t: { readonly land_sq_mi: number; readonly water_sq_mi: number }): number {
  return t.land_sq_mi + t.water_sq_mi;
}

/** One municipality's population and area, as a density over municipalities sums them. */
export interface MunicipalityPart {
  /** The municipality's name; a village entry carries its town's name (`part_of`). */
  readonly municipality: string;
  readonly population: number;
  readonly land_sq_mi: number;
  readonly water_sq_mi: number;
}

/**
 * A sparsity density over a set of municipalities: each municipality once,
 * population summed over the summed `sparsityArea` (land plus water), rounded
 * to 1 decimal. A village carries its whole town's figures, so Barton ID and
 * Orleans ID with Barton count Barton once; when a name repeats, the last
 * entry wins. Null for no parts or zero area.
 *
 * The rounding is the page's: the density box holds the figure to 1 decimal
 * and the engine bands the box, so 54.96 is 55.0 and takes the 55-and-over
 * weight. `/combiner/`'s pooled density and each district's density per fiscal
 * year (`tools/src/district-density.ts`) both go through this one function.
 */
export function densityOverMunicipalities(parts: ReadonlyArray<MunicipalityPart>): number | null {
  const byMunicipality = new Map<string, { population: number; area: number }>();
  for (const p of parts) byMunicipality.set(p.municipality, { population: p.population, area: sparsityArea(p) });
  let population = 0;
  let area = 0;
  for (const m of byMunicipality.values()) {
    population += m.population;
    area += m.area;
  }
  if (byMunicipality.size === 0 || !(area > 0)) return null;
  return Math.round((population / area) * 10) / 10;
}

/**
 * Which July 1 population estimate a fiscal year's sparsity density uses: the
 * one three years before. AOE's "Calculation Steps for Long Term Weighted
 * Average Daily Membership" (August 22, 2024; intake/aoe-guidance/
 * ltwadm-calculation-steps/, page 2) says: "For FY25 LTW ADM, town populations
 * are census 2020 data updated for 2022." AOE's FY2026 and FY2027 sparsity
 * weights fit the same step (FY2026: July 1, 2023; FY2027: July 1, 2024). If AOE
 * states another rule, this is the one place to change.
 */
export const SPARSITY_YEARS_BEFORE_FISCAL_YEAR = 3;

export function densityYearFor(fiscalYear: number): number {
  return fiscalYear - SPARSITY_YEARS_BEFORE_FISCAL_YEAR;
}
