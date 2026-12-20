/**
 * The FY2026 sparsity weights table on /methodology/sparsity-weights/: one
 * display row per district, built from site/src/generated/sparsity-weights.json
 * (tools/src/aoe/sparsity/weights-table.ts). The page and its CSV both go
 * through `displayRows`, so every CSV cell equals what the table shows.
 */

export interface WeightRowData {
  district: string;
  towns: readonly string[];
  population: number;
  land_sq_mi: number;
  water_sq_mi: number;
  density_land: number;
  density_land_and_water: number;
  weight_land: number;
  weight_land_and_water: number;
  weight_state: number;
  differs: boolean;
  note: string;
}

export interface WeightDisplayRow {
  slug: string;
  district: string;
  towns: string;
  population: string;
  /** Population with no thousands separator, for the CSV. */
  populationPlain: string;
  land: string;
  water: string;
  densityLand: string;
  densityWater: string;
  weightLand: string;
  weightWater: string;
  weightState: string;
  differs: boolean;
  note: string;
}

/** A sparsity weight as the law writes it: 0.15, 0.12, 0.07, and 0 for none. */
export function formatWeight(w: number): string {
  return w === 0 ? '0' : w.toFixed(2);
}

const one = (n: number) => n.toFixed(1);
/** Registry names can hold a doubled space ("Mountain Views  School District"); the page shows one, so the CSV does too. */
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();

export function displayRows(rows: readonly WeightRowData[], name: (slug: string) => string): WeightDisplayRow[] {
  return rows
    .map((r) => ({
      slug: r.district,
      district: tidy(name(r.district)),
      towns: r.towns.map((t) => tidy(name(t))).join(', '),
      population: r.population.toLocaleString('en-US'),
      populationPlain: String(r.population),
      land: one(r.land_sq_mi),
      water: one(r.water_sq_mi),
      densityLand: one(r.density_land),
      densityWater: one(r.density_land_and_water),
      weightLand: formatWeight(r.weight_land),
      weightWater: formatWeight(r.weight_land_and_water),
      weightState: formatWeight(r.weight_state),
      differs: r.differs,
      note: r.note,
    }))
    .sort((a, b) => a.district.localeCompare(b.district) || a.slug.localeCompare(b.slug));
}
