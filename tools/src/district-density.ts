/**
 * Each district's State population density for every fiscal year `/model/`
 * offers with sparsity weights, for the sparsity weight (16 V.S.A. § 4010(d)(4)).
 * `buildCombinerData` stores the result in `combiner.json`
 * (`districts[*].state_density_by_year`, `district_density_sources`); plan
 * 2026-12-21-model-aoe-density, P1.
 *
 * The rule per fiscal year (owner decisions Q1 and Q2, 2026-12-21):
 * 1. AOE's own district figure, where the year's weighting calculator publishes
 *    one (FY2028's preliminary LTWADM calculator: `persons_per_square_mile`; 0
 *    counts as no figure). The calculator takes incorporated villages out of
 *    their towns, so it names no village.
 * 2. Else AOE's 2025 sparsity file at the July 1 estimate `densityYearFor(fy)`
 *    (fiscal year − 3), each municipality once over land plus water
 *    (`densityOverMunicipalities`). A village carries its whole town's figures
 *    (`part_of`) and is named. A town the file lacks is named and the district
 *    gets no figure.
 * 3. Else nothing: never another year's figure.
 *
 * Pure: the records are passed in already loaded.
 */

import { densityOverMunicipalities, densityYearFor, type MunicipalityPart, type SparsityRecord } from '@vt-budget/model';

/** The fiscal years `/model/` offers with sparsity weights. */
export const DENSITY_FISCAL_YEARS = [2025, 2026, 2027, 2028] as const;

export const SPARSITY_FILE_SOURCE = 'Agency of Education, Schools Sparsity and Population Density 2025';

export interface DistrictDensity {
  /** People per square mile, to 1 decimal; null when a town has no figure. */
  readonly density: number | null;
  /** The municipalities the figure is over, each once. */
  readonly municipalities: number;
  /** Villages counted as their whole town: `village` is the town slug, `town` the municipality name. */
  readonly villages: ReadonlyArray<{ readonly village: string; readonly town: string }>;
  /** Town slugs with no figure in the file. */
  readonly missing: readonly string[];
}

export type DistrictDensitySource =
  | {
      readonly kind: 'sparsity_file';
      readonly fiscal_year: number;
      /** The July 1 estimate's year: `densityYearFor(fiscal_year)`. */
      readonly population_year: number;
      /** The Census estimates series the file carries (Vintage 2024). */
      readonly census_vintage: number;
      readonly source: string;
    }
  | {
      readonly kind: 'weighting_calculator';
      readonly fiscal_year: number;
      /** The calculator's population header ("2025 census"). */
      readonly population_basis: string;
      /** The calculator's "Data as of" date. */
      readonly data_as_of: string;
      readonly source: string;
    };

/** The part of an AOE weighting calculator record (`Fy28Record`) a district density reads. */
export interface DensityCalculator {
  readonly fiscal_year: number;
  readonly status: string;
  readonly data_as_of: string;
  readonly population_basis: string;
  readonly districts: ReadonlyArray<{
    readonly entity: string;
    readonly persons_per_square_mile: number;
    readonly rows: ReadonlyArray<{ readonly town_entity: string }>;
  }>;
}

export interface DistrictDensities {
  /** Keyed by fiscal year; a year has an entry only if at least one district has a figure entry from it. */
  readonly sources: Record<string, DistrictDensitySource>;
  /** District entity -> fiscal year -> its density. A year with no source for the district has no key. */
  readonly byDistrict: Record<string, Record<string, DistrictDensity>>;
}

export function districtDensities(input: {
  readonly districts: ReadonlyArray<{ readonly entity: string; readonly towns: readonly string[] }>;
  readonly sparsity: SparsityRecord | null;
  readonly calculators: ReadonlyArray<DensityCalculator>;
}): DistrictDensities {
  const { sparsity } = input;
  if (sparsity && sparsity.area_measure !== 'aland_plus_awater') {
    throw new Error(`districtDensities: the sparsity record's area is ${sparsity.area_measure}, expected aland_plus_awater`);
  }
  const fileByTown = new Map((sparsity?.towns ?? []).map((t) => [t.entity, t] as const));
  const sources: Record<string, DistrictDensitySource> = {};
  const byDistrict: Record<string, Record<string, DistrictDensity>> = {};
  for (const d of input.districts) byDistrict[d.entity] = {};

  for (const fy of DENSITY_FISCAL_YEARS) {
    const key = String(fy);
    const calculator = input.calculators.find((c) => c.fiscal_year === fy);
    const calculatorRows = new Map((calculator?.districts ?? []).map((r) => [r.entity, r] as const));
    const populationYear = densityYearFor(fy);
    const fileHasYear = sparsity?.population_years.includes(populationYear) ?? false;

    for (const d of input.districts) {
      if (d.towns.length === 0) continue;
      const own = calculatorRows.get(d.entity);
      if (calculator && own && own.persons_per_square_mile > 0) {
        byDistrict[d.entity]![key] = {
          density: own.persons_per_square_mile,
          municipalities: new Set(own.rows.map((r) => r.town_entity)).size,
          villages: [],
          missing: [],
        };
        sources[key] ??= {
          kind: 'weighting_calculator',
          fiscal_year: fy,
          population_basis: calculator.population_basis,
          data_as_of: calculator.data_as_of,
          source: `Agency of Education, FY${fy} LTWADM calculator (${calculator.status})`,
        };
        continue;
      }
      // A district with no calculator figure (FY2028: Ferdinand) falls back to the file only if the file
      // holds July 1 of fiscal year − 3 (2025 for FY2028). Today's file stops at 2024, so it gets nothing;
      // a re-import that adds 2025 would give such districts a file figure for FY2028 (plan rule, Q2).
      if (!sparsity || !fileHasYear) continue;
      const parts: MunicipalityPart[] = [];
      const villages: Array<{ village: string; town: string }> = [];
      const missing: string[] = [];
      for (const slug of [...d.towns].sort()) {
        const t = fileByTown.get(slug);
        const population = t?.population[String(populationYear)];
        if (t === undefined || typeof population !== 'number') {
          missing.push(slug);
          continue;
        }
        parts.push({ municipality: t.municipality, population, land_sq_mi: t.land_sq_mi, water_sq_mi: t.water_sq_mi });
        if (t.part_of) villages.push({ village: slug, town: t.part_of });
      }
      byDistrict[d.entity]![key] = {
        density: missing.length === 0 ? densityOverMunicipalities(parts) : null,
        municipalities: new Set(parts.map((p) => p.municipality)).size,
        villages,
        missing,
      };
      sources[key] ??= {
        kind: 'sparsity_file',
        fiscal_year: fy,
        population_year: populationYear,
        census_vintage: sparsity.census_vintage,
        source: SPARSITY_FILE_SOURCE,
      };
    }
  }
  return { sources, byDistrict };
}
