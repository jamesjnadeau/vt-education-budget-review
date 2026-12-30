import { createContext, FOUNDATION_YEARS, parameterNode, tagOf, walk } from '@vt-budget/model';
import type { CalcNode, EngineContext, ParameterSet, Unit } from '@vt-budget/model';

import type { ModelComputed } from '../model-compute.ts';

const SMALL_WEIGHT = 'sparse.small_school.weight';
const SMALL_ENROLLMENT = 'sparse.small_school.enrollment';

/** The row (1-based) a small-school enrollment slot stands for: `small_school_enrollment` is row 1. */
function rowOfSlot(slot: string | null | undefined): number | null {
  if (slot === undefined || slot === null) return null;
  if (slot === 'small_school_enrollment') return 1;
  const m = /^small_school_enrollment_(\d+)$/.exec(slot);
  return m === null ? null : Number(m[1]);
}

/** The row of a small-school weight node, read from the enrollment node beneath it; null for the placeholder. */
function weightRow(ctx: EngineContext, node: CalcNode): number | null {
  for (const child of node.inputs) {
    const t = tagOf(ctx, child);
    if (t?.key === SMALL_ENROLLMENT) return rowOfSlot(t.slot);
  }
  return null;
}

/**
 * Names every tagged node reachable from the result's roots and, for each foundation year, the compare roots.
 * Ordinary nodes are named by their tag key, compare nodes `compare.x@year`, small-school rows `key#row`.
 */
export function nodeIndex(computed: ModelComputed): Map<string, CalcNode> {
  const { ctx, roots, compare } = computed.result;
  const index = new Map<string, CalcNode>();
  const add = (name: string, node: CalcNode): void => {
    if (!index.has(name)) index.set(name, node);
  };
  const visit = (node: CalcNode, suffix: string | null): void => {
    const t = tagOf(ctx, node);
    if (t === undefined) return;
    if (t.key.startsWith('compare.')) {
      if (suffix !== null) add(`${t.key}@${suffix}`, node);
      return;
    }
    if (t.key === SMALL_ENROLLMENT) {
      const row = rowOfSlot(t.slot);
      add(row === null ? t.key : `${t.key}#${row}`, node);
      return;
    }
    if (t.key === SMALL_WEIGHT) {
      const row = weightRow(ctx, node);
      add(row === null ? t.key : `${t.key}#${row}`, node);
      return;
    }
    add(t.key, node);
  };
  for (const root of roots) walk(root, (n) => visit(n, null));
  if (compare !== null && compare !== undefined) {
    for (const year of FOUNDATION_YEARS) {
      for (const root of compare.rootsFor(year)) walk(root, (n) => visit(n, String(year)));
    }
  }
  return index;
}

/** True when the engine worked the node out: not a typed-in input or a law number, and not a yes/no rule check. */
export function isWorkedOut(ctx: EngineContext, node: CalcNode): boolean {
  if (node.op === 'input' || node.op === 'parameter') return false;
  return tagOf(ctx, node)?.hint !== 'rule_check';
}

/** The law number `key` in the set (an estimated one gives its central value), or null when the set lacks it. */
export function lawNode(parameters: ParameterSet, key: string, unit: Unit): CalcNode | null {
  if (!parameters.parameters.has(key)) return null;
  return parameterNode(createContext(parameters), key, unit);
}
