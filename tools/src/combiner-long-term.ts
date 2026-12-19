/**
 * A district's long-term grade counts from AOE's FY2026 weighting workbook.
 *
 * The workbook gives, per member town of each district, the long-term ADM (a two-year
 * average with State-placed students already in it, column 8) and the long-term counts
 * for prekindergarten, grades 6-8 and grades 9-12 (columns 9, 11, 13). Kindergarten
 * through grade 5 carries no weight in FY2026, so AOE prints no column for it: it is
 * what is left of the long-term ADM after the three counts. Nothing here is estimated;
 * every figure is AOE's, summed over the member rows.
 */

import type { LongTermBands } from '@vt-budget/model';

import type { Fy26District } from './aoe/weighting/record.ts';

export const AOE_COUNT_SOURCE = 'AOE FY2026 weighting file';

export interface LongTermCounts {
  readonly bands: LongTermBands;
  /** Sum of the member rows' long-term ADM. */
  readonly total: number;
  readonly fiscal_year: 2026;
  readonly source: typeof AOE_COUNT_SOURCE;
  /** AOE's long-term ADM column is headed "LT ADM 2-yr avg ADM plus SPS". */
  readonly includes_state_placed: true;
}

const round2 = (n: number): number => {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
};

export function districtLongTermCounts(d: Fy26District): LongTermCounts {
  let lt = 0;
  let prek = 0;
  let middle = 0;
  let secondary = 0;
  for (const r of d.rows) {
    if (!r.grade_counts) throw new Error(`${d.entity}: member row ${r.town_id} has no grade counts`);
    lt += r.lt_adm;
    prek += r.grade_counts.prek;
    middle += r.grade_counts.middle;
    secondary += r.grade_counts.secondary;
  }
  const k5 = lt - prek - middle - secondary;
  if (k5 < -0.005) {
    throw new Error(`${d.entity}: its grade counts add up to more than its long-term ADM (K-5 below 0: ${k5})`);
  }
  return {
    bands: {
      prekindergarten: round2(prek),
      kindergarten_through_5: round2(Math.max(0, k5)),
      grades_6_through_8: round2(middle),
      grades_9_through_12: round2(secondary),
    },
    total: round2(lt),
    fiscal_year: 2026,
    source: AOE_COUNT_SOURCE,
    includes_state_placed: true,
  };
}
