/**
 * Which population the sparse test reads, and how it compares with the 2020 count.
 *
 * The owner ruled on 2026-12-21 (worksheet D4 (b)) that the sparse-area screen
 * (16 V.S.A. § 4019(a)(4), "fewer than 55 persons" per square mile of land
 * "as of July 1 of the year of determination") reads AOE's State Board
 * sparsity file, July 1, 2024 (warehouse/aoe-sparsity/sbe-2025.yaml), not the
 * 2020 decennial count. Land area stays the Census figure the screen used
 * before. D4 (c): the 2020 count is kept beside it for every school and the
 * schools on opposite sides of the cutoff are listed.
 *
 * A town the AOE file does not hold gets no figure (null), and so a blank
 * sparse test. It never falls back to another series: a table mixing two
 * series in one column would read as one measure.
 */

import type { SparsityRecord } from '@vt-budget/model';

export interface AoePopulation {
  /** The July 1 estimate for the year asked, or null when the file has no entry for the town. */
  readonly population: number | null;
  /** Set when the entry is a village carrying its whole town's figures: that town's name. */
  readonly part_of: string | null;
}

/** The town's July 1 figure for `year` from AOE's sparsity record. Throws when the file does not hold that year. */
export function aoePopulation(record: SparsityRecord, entity: string, year: number): AoePopulation {
  if (!record.population_years.includes(year)) {
    throw new Error(
      `AOE sparsity record ${record.source} holds July 1 populations for ${record.population_years.join(', ')}, not ${year}.`,
    );
  }
  const town = record.towns.find((t) => t.entity === entity);
  if (!town) return { population: null, part_of: null };
  return { population: town.population[String(year)] ?? null, part_of: town.part_of ?? null };
}

export interface SeriesFlip {
  readonly town: string;
  /** People per square mile of land on the screen's figure. */
  readonly density_screen: number;
  /** The same land, 2020 count. */
  readonly density_2020: number;
  /** School names in the table that stand in the town, sorted. */
  readonly schools: readonly string[];
}

export interface SeriesComparison {
  readonly cutoff: number;
  /** Towns with a school that have both densities. */
  readonly towns_compared: number;
  readonly sparse_towns_screen: number;
  readonly sparse_towns_2020: number;
  /** Towns on opposite sides of the cutoff, by slug. */
  readonly flips: readonly SeriesFlip[];
  /** Schools in those towns. */
  readonly schools_flipping: number;
  /** Towns with a school and no screen figure (not in the AOE file), by slug. Their sparse test is blank. */
  readonly towns_without_screen_figure: readonly string[];
  /** Towns with a school and a screen figure but no 2020 count (a place that became its own town after 2020), by slug. Left out of the comparison. */
  readonly towns_without_2020_count: readonly string[];
}

/** Screen figure vs the 2020 count, per town with a school. "Fewer than" the cutoff is sparse. */
export function seriesComparison(
  rows: ReadonlyArray<{ name: string; municipality: string | null; density: number | null; density_decennial_2020: number | null }>,
  cutoff: number,
): SeriesComparison {
  const byTown = new Map<string, { screen: number; d2020: number; schools: string[] }>();
  const without = new Set<string>();
  const withoutDecennial = new Set<string>();
  for (const r of rows) {
    if (r.municipality === null) continue;
    if (r.density === null) {
      without.add(r.municipality);
      continue;
    }
    if (r.density_decennial_2020 === null) {
      withoutDecennial.add(r.municipality);
      continue;
    }
    const t = byTown.get(r.municipality) ?? { screen: r.density, d2020: r.density_decennial_2020, schools: [] };
    t.schools.push(r.name);
    byTown.set(r.municipality, t);
  }
  const towns = [...byTown.entries()];
  const flips = towns
    .filter(([, t]) => t.screen < cutoff !== t.d2020 < cutoff)
    .map(([town, t]) => ({
      town,
      density_screen: t.screen,
      density_2020: t.d2020,
      schools: [...t.schools].sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => a.town.localeCompare(b.town));
  return {
    cutoff,
    towns_compared: towns.length,
    sparse_towns_screen: towns.filter(([, t]) => t.screen < cutoff).length,
    sparse_towns_2020: towns.filter(([, t]) => t.d2020 < cutoff).length,
    flips,
    schools_flipping: flips.reduce((a, f) => a + f.schools.length, 0),
    towns_without_screen_figure: [...without].sort(),
    towns_without_2020_count: [...withoutDecennial].sort(),
  };
}
