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

import type { LongTermBands, PublishedWeights } from '@vt-budget/model';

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

/** How far AOE's long-term ADM plus its amounts may sit from its LTWADM: its own row rounding. */
const LTWADM_TOLERANCE = 0.015;

/**
 * `PublishedWeights` with every part present, as AOE's weighting file always gives them. The
 * engine's parts may each be null (worked out from the counts); this builder never leaves one out.
 */
export type AllPublishedWeights = PublishedWeights & {
  readonly grade: {
    readonly prekindergarten: number;
    readonly grades_6_through_8: number;
    readonly grades_9_through_12: number;
  };
  readonly poverty: number;
  readonly english_learner: number;
  readonly sparsity: number;
  readonly small_school: number;
};

/**
 * A district's weighted amounts as AOE published them (plan 2026-12-19-combiner-rate-today, P2,
 * Q42): the member rows' grade (prek, 6-8, 9-12), poverty, English learner, sparsity and small
 * school amounts, summed and rounded to 2 places, with the published LTWADM. Throws, naming the
 * district, when its long-term ADM plus these is more than 0.015 from that LTWADM, so a change in
 * AOE's file that breaks the sum cannot pass silently.
 */
export function districtPublishedWeights(d: Fy26District): AllPublishedWeights {
  const sum = (pick: (r: Fy26District['rows'][number]) => number | null): number => round2(d.rows.reduce((a, r) => a + (pick(r) ?? 0), 0));
  const weights: AllPublishedWeights = {
    grade: {
      prekindergarten: sum((r) => r.grade_weighted.prek),
      grades_6_through_8: sum((r) => r.grade_weighted.middle),
      grades_9_through_12: sum((r) => r.grade_weighted.secondary),
    },
    poverty: sum((r) => r.poverty_weighted),
    english_learner: sum((r) => r.el_weighted),
    sparsity: sum((r) => r.sparsity_weighted),
    small_school: sum((r) => r.small_school_weighted),
    ltwadm: d.ltwadm_published,
    source: AOE_COUNT_SOURCE,
  };
  const lt = districtLongTermCounts(d).bands;
  const total =
    lt.prekindergarten +
    lt.kindergarten_through_5 +
    lt.grades_6_through_8 +
    lt.grades_9_through_12 +
    weights.grade.prekindergarten +
    weights.grade.grades_6_through_8 +
    weights.grade.grades_9_through_12 +
    weights.poverty +
    weights.english_learner +
    weights.sparsity +
    weights.small_school;
  if (Math.abs(total - d.ltwadm_published) > LTWADM_TOLERANCE) {
    throw new Error(
      `${d.entity}: its long-term ADM plus AOE's weighted amounts is ${round2(total)}, not its published LTWADM ${d.ltwadm_published}`,
    );
  }
  return weights;
}
