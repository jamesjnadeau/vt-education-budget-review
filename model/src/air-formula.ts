/**
 * The JFO/AIR recommended funding formula, as tagged nodes (plan Task 2).
 *
 * A RECOMMENDATION, NOT LAW. Read with docs/superpowers/specs/2026-12-21-stand-in-for-state-tools-design.md.
 * Payment only: AIR gives funding, not a tax rate.
 *
 *   base today        = base (2025 $) x price ratio, rounded up (same restating as the foundation card)
 *   weighted pupils   = long-term membership
 *                       + economically disadvantaged x w + English learners x w
 *                       + prekindergarten x w + grades 6-8 x w + grades 9-12 x w
 *                       + school scale count x w + SU/SD scale count x w
 *                       + special education (4 cost tiers) x w + CTE (2 tiers) x w
 *   payment           = base today x weighted pupils
 *
 * No district has every input on file: special education by cost tier and CTE are
 * not published by district. Those two groups are typed by the reader. Until they
 * are, the payment is an "at least" figure: every omitted weight is positive, so
 * leaving the term out can only lower the payment. `missing` names each omitted
 * input; `atLeast` is true while any is missing.
 *
 * The parameter file was signed by the owner on 2026-12-21. An unverified entry gives no
 * value (parameterNode), so a copy with any entry unsigned shows no AIR dollar figure.
 */

import { restatedUp } from './foundation-payment.ts';
import { applyWeight, input, parameterNode, product, sum } from './node.ts';
import { tag, type NodeTag } from './tags.ts';
import type { CalcNode, EngineContext } from './types.ts';

export const AIR_KEY = 'air';

export interface AirTypedCounts {
  /** Pupils in the low, medium, high and very-high cost special education tiers. */
  sped: readonly [number | null, number | null, number | null, number | null];
  /** Full-time-equivalent pupils in standard-cost and high-cost CTE programs. */
  cteStandard: number | null;
  cteHigh: number | null;
}

export interface AirInputs {
  longTermMembership: CalcNode;
  economicDisadvantage: CalcNode;
  englishLearners: CalcNode;
  prekindergarten: CalcNode;
  grades6to8: CalcNode;
  grades9to12: CalcNode;
  /** Sum over the district's schools of the lesser of 50 and the school's enrollment. Null: not on file. */
  schoolScaleCount: CalcNode | null;
  /** 150 x the district's count / its supervisory union's count, at most the district's count. Null: not on file. */
  suScaleCount: CalcNode | null;
  typed: AirTypedCounts;
  /** The price change from FY2025 (the foundation card's own `priceRatio` node). */
  priceRatio: CalcNode;
}

export interface AirResult {
  baseToday: CalcNode;
  weightedMembership: CalcNode;
  payment: CalcNode;
  /** True while any input below is missing: the payment is then a lower limit. */
  atLeast: boolean;
  /** Plain names of the inputs left out. */
  missing: string[];
}

const BOX_SOURCE = 'figures entered by you in this form';
const air = (name: string): NodeTag => ({ step: 'compare', key: `compare.air_${name}` });

const SPED_TIERS = [
  { name: 'sped_low', label: 'low-cost', key: `${AIR_KEY}.weights.sped_low_cost` },
  { name: 'sped_medium', label: 'medium-cost', key: `${AIR_KEY}.weights.sped_medium_cost` },
  { name: 'sped_high', label: 'high-cost', key: `${AIR_KEY}.weights.sped_high_cost` },
  { name: 'sped_very_high', label: 'very-high-cost', key: `${AIR_KEY}.weights.sped_very_high_cost` },
] as const;

/** A typed count is usable when it is a finite number of at least 0; anything else is treated as blank. */
function usable(n: number | null): n is number {
  return n !== null && Number.isFinite(n) && n >= 0;
}

export function buildAir(ctx: EngineContext, inputs: AirInputs): AirResult {
  const missing: string[] = [];
  const terms: CalcNode[] = [inputs.longTermMembership];

  const weighted = (name: string, label: string, quantity: CalcNode, key: string): void => {
    terms.push(tag(ctx, applyWeight(ctx, label, quantity, `${AIR_KEY}.weights.${key}`, 'pupils'), air(name)));
  };
  weighted('ed', 'Economically disadvantaged pupils, weighted (AIR)', inputs.economicDisadvantage, 'economic_disadvantage');
  weighted('el', 'English learners, weighted (AIR)', inputs.englishLearners, 'english_learner');
  weighted('prek', 'Prekindergarten pupils, weighted (AIR)', inputs.prekindergarten, 'prekindergarten');
  weighted('grades_6_8', 'Grades 6-8 pupils, weighted (AIR)', inputs.grades6to8, 'grades_6_8');
  weighted('grades_9_12', 'Grades 9-12 pupils, weighted (AIR)', inputs.grades9to12, 'grades_9_12');

  if (inputs.schoolScaleCount === null) missing.push('school scale (each school’s first 50 pupils)');
  else weighted('school_scale', 'First 50 pupils of each school, weighted (AIR)', inputs.schoolScaleCount, 'school_scale');
  if (inputs.suScaleCount === null) missing.push('supervisory union scale (first 150 pupils)');
  else weighted('su_scale', 'First 150 pupils of the supervisory union, weighted (AIR)', inputs.suScaleCount, 'su_scale');

  const typedBox = (name: string, label: string, value: number | null, key: string): boolean => {
    if (!usable(value)) return false;
    const box = tag(ctx, input(ctx, label, value, 'pupils', { source: BOX_SOURCE }), air(`${name}_box`));
    weighted(name, `${label}, weighted (AIR)`, box, key);
    return true;
  };
  const anySped = SPED_TIERS.map((t, i) =>
    typedBox(t.name, `Students with disabilities, ${t.label} tier`, inputs.typed.sped[i] ?? null, t.key.slice(AIR_KEY.length + '.weights.'.length)),
  ).some(Boolean);
  if (!anySped) missing.push('special education counts by cost tier');
  const cteA = typedBox('cte_standard', 'Pupils in standard-cost CTE (full-time equivalent)', inputs.typed.cteStandard, 'cte_standard');
  const cteB = typedBox('cte_high', 'Pupils in high-cost CTE (full-time equivalent)', inputs.typed.cteHigh, 'cte_high');
  if (!cteA && !cteB) missing.push('career and technical education counts');

  const base = parameterNode(ctx, `${AIR_KEY}.base_amount`, 'usd_per_pupil');
  const baseToday = tag(ctx, restatedUp(ctx, 'AIR base amount per pupil, in today’s dollars', base, inputs.priceRatio, 'usd_per_pupil'), air('base_today'));
  const weightedMembership = tag(ctx, sum(ctx, 'Weighted pupils under the AIR formula', terms, 'pupils'), air('weighted_membership'));
  const payment = tag(ctx, product(ctx, 'AIR formula payment', baseToday, weightedMembership, 'usd'), air('payment'));

  return { baseToday, weightedMembership, payment, atLeast: missing.length > 0, missing };
}
