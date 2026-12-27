/**
 * The town projection as the site reads it: projected students by school
 * district. A district's towns are the rows of AOE's FY2026 calculator, which
 * is also what town growth is measured from, so a district's projected count is
 * its rows' students times each town's growth, added up.
 *
 * `base` is AOE's published long-term count for a budget year. The pages divide
 * by the one for the year loaded, so a factor never mixes two years' counts.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { PATHS } from '../paths.ts';

export type BaseYear = '2025' | '2026' | '2027';

export interface DistrictProjection {
  /** AOE's long-term count by budget year; null when it withheld or did not list one. */
  readonly base: Readonly<Record<BaseYear, number | null>>;
  /** By fiscal year. `low` and `high` are births running 10% lower or higher. */
  readonly students: Readonly<Record<string, { readonly mid: number; readonly low: number; readonly high: number }>>;
}

export interface TownProjectionsData {
  readonly start: { readonly fiscal_year: number; readonly status: string };
  readonly years: readonly number[];
  readonly districts: Readonly<Record<string, DistrictProjection>>;
  readonly ranges: ReadonlyArray<{ readonly below: number | null; readonly by_years_ahead: readonly number[] }>;
}

interface Growth {
  readonly mid: number;
  readonly low_births: number;
  readonly high_births: number;
}

/** The parts of each file this reads. */
export interface SiteDataInputs {
  readonly projections: {
    readonly start: { readonly fiscal_year: number; readonly status: string };
    readonly years: readonly number[];
    readonly units: ReadonlyArray<{ readonly towns: readonly string[]; readonly growth: Readonly<Record<string, Growth>> }>;
    readonly ranges: ReadonlyArray<{ readonly below: number | null; readonly by_years_ahead: readonly number[] }>;
    readonly not_projected: ReadonlyArray<{ readonly town: string }>;
  };
  readonly fy2025: { readonly districts: ReadonlyArray<{ readonly entity: string; readonly lt_adm: unknown }> };
  readonly fy2026: {
    readonly districts: ReadonlyArray<{
      readonly entity: string;
      readonly rows: ReadonlyArray<{ readonly town_entity: string | null; readonly lt_adm: number }>;
    }>;
  };
  readonly fy2027: { readonly districts: ReadonlyArray<{ readonly entity: string; readonly two_year_adm: unknown }> };
}

const round = (n: number): number => Number(n.toFixed(4));
/** A withheld count is an object in the record, not a number. */
const published = (n: unknown): number | null => (typeof n === 'number' ? n : null);

export function buildTownProjectionsData(inputs: SiteDataInputs): TownProjectionsData {
  const { projections } = inputs;
  const growthOf = new Map(projections.units.flatMap((u) => u.towns.map((town) => [town, u.growth] as const)));
  const notProjected = new Set(projections.not_projected.map((x) => x.town));
  const fy2025 = new Map(inputs.fy2025.districts.map((d) => [d.entity, published(d.lt_adm)]));
  const fy2027 = new Map(inputs.fy2027.districts.map((d) => [d.entity, published(d.two_year_adm)]));

  const districts: Record<string, DistrictProjection> = {};
  for (const d of inputs.fy2026.districts) {
    const rows = d.rows.filter((r) => r.lt_adm > 0);
    for (const r of rows) {
      if (r.town_entity === null || (!growthOf.has(r.town_entity) && !notProjected.has(r.town_entity))) {
        throw new Error(`${d.entity}: "${r.town_entity}" has students but is not in the town projection. Run npm run project:towns.`);
      }
    }
    // One town we cannot project and the district's total would be a guess: leave it out.
    if (rows.length === 0 || rows.some((r) => !growthOf.has(r.town_entity as string))) continue;
    const students = (year: number, birthCase: keyof Growth): number =>
      round(rows.reduce((n, r) => n + r.lt_adm * (growthOf.get(r.town_entity as string)?.[year] as Growth)[birthCase], 0));
    districts[d.entity] = {
      base: {
        '2025': fy2025.get(d.entity) ?? null,
        '2026': round(rows.reduce((n, r) => n + r.lt_adm, 0)),
        '2027': fy2027.get(d.entity) ?? null,
      },
      students: Object.fromEntries(
        projections.years.map((y) => [y, { mid: students(y, 'mid'), low: students(y, 'low_births'), high: students(y, 'high_births') }]),
      ),
    };
  }
  return {
    start: { fiscal_year: projections.start.fiscal_year, status: projections.start.status },
    years: projections.years,
    districts,
    ranges: projections.ranges.map((r) => ({ below: r.below, by_years_ahead: r.by_years_ahead })),
  };
}

export function buildTownProjectionsFromFiles(): TownProjectionsData {
  const read = <T>(...path: string[]): T => parseYaml(readFileSync(join(...path), 'utf8')) as T;
  const weighting = <T>(year: number): T => read<T>(PATHS.warehouse, 'aoe-weighting', `fy${year}.yaml`);
  return buildTownProjectionsData({
    projections: read(PATHS.derived, 'town-projections', 'vt-town-projections.yaml'),
    fy2025: weighting(2025),
    fy2026: weighting(2026),
    fy2027: weighting(2027),
  });
}
