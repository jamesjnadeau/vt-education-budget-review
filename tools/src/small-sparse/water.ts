/**
 * Land + water density beside the land-only one on the small/sparse table.
 *
 * Informational only. The sparse test (16 V.S.A. § 4019(a), "persons per
 * square mile residing within the land area") runs on land, and nothing here
 * feeds it: the screen still reads `landAreaSqMi` alone (see the golden
 * model/goldens/small-sparse/land-versus-total-area.yaml). This shows what the
 * screen's own population (AOE's July 1, 2024 figure) gives when lakes and
 * ponds inside town lines are counted, the
 * way the Agency of Education measures districts for the FY2026 sparsity
 * weights (/methodology/sparsity-weights/).
 */

import { sparsityArea } from '@vt-budget/model';

/** People over land + water (through `sparsityArea`), or null when any input is missing. */
export function densityWithWater(population: number | null, landSqMi: number | null, waterSqMi: number | null): number | null {
  if (population === null || landSqMi === null || waterSqMi === null) return null;
  const area = sparsityArea({ land_sq_mi: landSqMi, water_sq_mi: waterSqMi });
  return area > 0 ? population / area : null;
}

export interface WaterCrossing {
  readonly town: string;
  readonly density_land: number;
  readonly density_land_and_water: number;
  /** School names in the table that stand in the town, sorted. */
  readonly schools: readonly string[];
}

export interface WaterComparison {
  readonly cutoff: number;
  /** Towns with a school whose land density is at or over the cutoff and whose land + water density is under it. */
  readonly towns: readonly WaterCrossing[];
  /** Schools in those towns. */
  readonly schools: number;
  /** Towns with a school that have both densities. */
  readonly towns_compared: number;
}

/**
 * Which towns would come out on the other side of the cutoff if water were
 * counted. Water only adds area, so a town can only move from "55 or more" to
 * "under 55", never back.
 */
export function waterComparison(
  rows: ReadonlyArray<{ name: string; municipality: string | null; density: number | null; density_land_and_water: number | null }>,
  cutoff: number,
): WaterComparison {
  const byTown = new Map<string, { land: number; water: number; schools: string[] }>();
  for (const r of rows) {
    if (r.municipality === null || r.density === null || r.density_land_and_water === null) continue;
    const t = byTown.get(r.municipality) ?? { land: r.density, water: r.density_land_and_water, schools: [] };
    t.schools.push(r.name);
    byTown.set(r.municipality, t);
  }
  const towns = [...byTown.entries()]
    .filter(([, t]) => t.land >= cutoff && t.water < cutoff)
    .map(([town, t]) => ({
      town,
      density_land: t.land,
      density_land_and_water: t.water,
      schools: [...t.schools].sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => a.town.localeCompare(b.town));
  return {
    cutoff,
    towns,
    schools: towns.reduce((a, t) => a + t.schools.length, 0),
    towns_compared: byTown.size,
  };
}
