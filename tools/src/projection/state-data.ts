/**
 * Vermont's public school students by fiscal year, as the State counts them for
 * funding: the average of two school years. This is the line the statewide
 * projection continues, on /model/foundation/projections/.
 *
 * FY2025 on is AOE's own long-term count. Before that we average AOE's yearly
 * resident counts (school years N-2 and N-1), the same two years the formula uses.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { PATHS } from '../paths.ts';

export interface StateStudents {
  readonly year: number;
  readonly students: number;
  /** True when we averaged two of AOE's yearly counts, false when AOE published the average. */
  readonly averaged_here: boolean;
  readonly preliminary: boolean;
  /** Districts missing from the total because AOE withheld their count. */
  readonly hidden_districts: number;
}

/** File label of the yearly count: `adm24` holds school year 2023. */
const YEARLY_FILES = [20, 21, 22, 23, 24];

const read = <T>(...path: string[]): T => parseYaml(readFileSync(join(PATHS.warehouse, ...path), 'utf8')) as T;
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const round = (n: number): number => Number(n.toFixed(2));

export function buildStateStudentsFromFiles(): StateStudents[] {
  const bySchoolYear = new Map<number, number>();
  for (const label of YEARLY_FILES) {
    const cells = read<{ towns: Array<{ values: unknown[] }> }>('aoe-adm', `adm${label}.yaml`).towns.flatMap((t) => t.values);
    if (!cells.every((c): c is number => typeof c === 'number')) throw new Error(`adm${label}.yaml has a withheld count, so its statewide total is not known`);
    bySchoolYear.set(2000 + label - 1, sum(cells));
  }
  const averaged = [...bySchoolYear.keys()].filter((y) => bySchoolYear.has(y + 1)).map((y) => ({
    year: y + 2,
    students: round(((bySchoolYear.get(y) as number) + (bySchoolYear.get(y + 1) as number)) / 2),
    averaged_here: true,
    preliminary: false,
    hidden_districts: 0,
  }));

  interface Calculator {
    readonly status?: string;
    readonly districts: ReadonlyArray<{ lt_adm?: unknown; two_year_adm?: unknown; rows?: ReadonlyArray<{ lt_adm: number }> }>;
  }
  const published = [2025, 2026, 2027, 2028].map((year) => {
    const file = read<Calculator>('aoe-weighting', `fy${year}.yaml`);
    const counts = file.districts.map((d) => (d.rows ? sum(d.rows.map((r) => r.lt_adm)) : (d.lt_adm ?? d.two_year_adm)));
    const known = counts.filter((c): c is number => typeof c === 'number');
    return { year, students: round(sum(known)), averaged_here: false, preliminary: file.status === 'preliminary', hidden_districts: counts.length - known.length };
  });
  return [...averaged, ...published];
}
