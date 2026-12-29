/**
 * Node tags: a side-table on the engine context that says which wizard step
 * a calculation node belongs to, and under what key and input slot.
 *
 * Tags never touch a node. A node keeps its id, label, value and explanation;
 * the table maps `node.id` to a tag, and each context has its own table.
 */

import type { CalcNode, EngineContext } from './types.ts';

export type StepKey =
  | 'students'
  | 'extra_weight'
  | 'sparse_small'
  | 'spending_town'
  | 'state_figure'
  | 'result'
  | 'compare';

export const STEP_KEYS: readonly StepKey[] = [
  'students',
  'extra_weight',
  'sparse_small',
  'spending_town',
  'state_figure',
  'result',
  'compare',
];

/**
 * `state_rounded_4` and `state_rounded_dollar` mark a figure the State rounds (to 4 decimal places,
 * or to a whole dollar) as a matter of practice, not statute; the walkthrough must never call it law.
 */
export type NodeHint =
  | 'clamped_at_0'
  | 'rounded'
  | 'rule_check'
  | 'data'
  | 'rounded_up'
  | 'state_rounded_4'
  | 'state_rounded_dollar';

type AdmGroup = 'prek' | 'k5' | 'g68' | 'g912';
type Period = 'earlier' | 'later';

/** The form box a tagged input node stands for. */
export type Slot =
  | `adm.${AdmGroup}.${Period}`
  | 'state_placed'
  | `poverty_185.${Period}`
  | `english_learners.${Period}`
  | 'density'
  | 'small_school_enrollment'
  | `small_school_enrollment_${number}`
  | 'prior_year_membership'
  | 'spending'
  | 'cla'
  | 'statewide_average'
  | 'capital_reserve'
  | 'bond_exclusion'
  | 'act84_decrease'
  | 'fy2025_spending'
  | 'statewide_rate'
  | 'supplemental_yield';

/** The most small schools one district can list. */
export const SMALL_SCHOOL_CAP = 10;

/** The enrollment box for the school typed in row `row` (1-based): row 1 is unnumbered. */
export function smallSchoolSlot(row: number): Slot {
  if (!Number.isInteger(row) || row < 1 || row > SMALL_SCHOOL_CAP) {
    throw new RangeError(`Small school row must be a whole number from 1 to ${SMALL_SCHOOL_CAP}, got ${row}.`);
  }
  return row === 1 ? 'small_school_enrollment' : `small_school_enrollment_${row}`;
}

export interface NodeTag {
  readonly step: StepKey;
  readonly key: string;
  readonly slot?: Slot | null;
  readonly hint?: NodeHint;
}

function sameTag(a: NodeTag, b: NodeTag): boolean {
  return a.step === b.step && a.key === b.key && (a.slot ?? null) === (b.slot ?? null) && a.hint === b.hint;
}

/**
 * Records `t` for `node` and returns the same node. Tagging again with an
 * identical tag does nothing; a different tag throws, because one node
 * belongs in one place.
 */
export function tag<T extends CalcNode>(ctx: EngineContext, node: T, t: NodeTag): T {
  const existing = ctx.tags.get(node.id);
  if (existing === undefined) {
    ctx.tags.set(node.id, t);
  } else if (!sameTag(existing, t)) {
    throw new Error(
      `node ${node.id} is already tagged ${existing.step}/${existing.key}; refusing to retag it ${t.step}/${t.key}`,
    );
  }
  return node;
}

export function tagOf(ctx: EngineContext, node: CalcNode): NodeTag | undefined {
  return ctx.tags.get(node.id);
}
