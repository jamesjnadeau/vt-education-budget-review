/**
 * The town projection as the town pages read it: each town's projected students
 * and likely range. A town's own count is the sum of its rows in AOE's FY2026
 * calculator, which is also what its growth is measured from.
 *
 * Separate from `town-projections.json` (site-data.ts), which the two tools load
 * in the reader's browser; this file is only read when the pages are built.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { PATHS } from '../paths.ts';

/** The State hides any count under 11, and a projection of so few students says nothing. */
export const TOO_FEW_BELOW = 11;

export interface TownOutlookEntry {
  /** AOE's long-term count for `from_year`: the average of two school years. */
  readonly students: number;
  /** Other places projected with this one, so they share its rate of change. */
  readonly with: readonly string[];
  readonly by_year: Readonly<Record<string, { readonly mid: number; readonly low: number; readonly high: number }>>;
}

export interface TownOutlookData {
  readonly from_year: number;
  readonly years: readonly number[];
  readonly too_few_below: number;
  /** Towns with students, but fewer than that. */
  readonly too_few: readonly string[];
  readonly towns: Readonly<Record<string, TownOutlookEntry>>;
}

/** The parts of each file this reads. */
export interface TownOutlookInputs {
  readonly projections: {
    readonly start: { readonly fiscal_year: number };
    readonly compared_with_fiscal_year: number;
    readonly years: readonly number[];
    readonly units: ReadonlyArray<{
      readonly towns: readonly string[];
      readonly growth: Readonly<Record<string, { readonly mid: number; readonly low_births: number; readonly high_births: number }>>;
    }>;
    readonly not_projected: ReadonlyArray<{ readonly town: string }>;
    readonly ranges: ReadonlyArray<{ readonly below: number | null; readonly by_years_ahead: readonly number[] }>;
  };
  readonly fy2026: { readonly districts: ReadonlyArray<{ readonly rows: ReadonlyArray<{ readonly town_entity: string | null; readonly lt_adm: number }> }> };
}

const round = (n: number): number => Number(n.toFixed(4));

export function buildTownOutlook({ projections, fy2026 }: TownOutlookInputs): TownOutlookData {
  const counts = new Map<string, number>();
  for (const row of fy2026.districts.flatMap((d) => d.rows)) {
    if (row.town_entity !== null) counts.set(row.town_entity, (counts.get(row.town_entity) ?? 0) + row.lt_adm);
  }
  const towns: Record<string, TownOutlookEntry> = {};
  const tooFew: string[] = [];
  for (const unit of projections.units) {
    for (const slug of unit.towns) {
      const students = counts.get(slug) ?? 0;
      if (students < TOO_FEW_BELOW) {
        tooFew.push(slug);
        continue;
      }
      const misses = projections.ranges.find((r) => r.below === null || students < r.below)?.by_years_ahead;
      towns[slug] = {
        students: round(students),
        with: unit.towns.filter((t) => t !== slug),
        by_year: Object.fromEntries(
          projections.years.map((year) => {
            const g = unit.growth[year];
            const miss = misses?.[year - projections.start.fiscal_year - 1];
            if (g === undefined || miss === undefined) throw new Error(`${slug}: no growth or past miss for FY${year}. Run npm run project:towns.`);
            return [year, { mid: round(students * g.mid), low: round(students * g.low_births * (1 - miss)), high: round(students * g.high_births * (1 + miss)) }];
          }),
        ),
      };
    }
  }
  for (const { town } of projections.not_projected) {
    const students = counts.get(town) ?? 0;
    if (students > 0 && students < TOO_FEW_BELOW) tooFew.push(town);
  }
  return {
    from_year: projections.compared_with_fiscal_year,
    years: projections.years,
    too_few_below: TOO_FEW_BELOW,
    too_few: tooFew.sort(),
    towns,
  };
}

export function buildTownOutlookFromFiles(): TownOutlookData {
  const read = <T>(...path: string[]): T => parseYaml(readFileSync(join(...path), 'utf8')) as T;
  return buildTownOutlook({
    projections: read(PATHS.derived, 'town-projections', 'vt-town-projections.yaml'),
    fy2026: read(PATHS.warehouse, 'aoe-weighting', 'fy2026.yaml'),
  });
}
