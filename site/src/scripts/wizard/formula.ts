/**
 * The formula model: one step's tagged calculation nodes turned into rows of
 * terms with the reader's numbers plugged in.
 *
 * Every number comes from the engine's own nodes, so a row cannot disagree
 * with the engine. Pure: no DOM. The page draws the rows (Task 7).
 */

import { formatValue, tagOf, type CalcNode, type EngineContext, type NodeHint, type NodeTag, type StepKey } from '@vt-budget/model';

import { BOX_FOR_KEY, BOX_FOR_SLOT, BOX_LABEL, SHORT_NAME, WIZARD_STEPS } from './steps.ts';

export type Term =
  /** A number the reader typed (or left blank). */
  | { kind: 'input'; nodeId: string; value: number | null; text: string; name: string; box: string | null }
  /** A number from the law. */
  | { kind: 'law'; nodeId: string; text: string; name: string; citation: string; verified: boolean }
  /** A number worked out on another step. */
  | { kind: 'carried'; nodeId: string; text: string; name: string; fromStep: StepKey }
  /** A number worked out on this step, in an earlier row. */
  | { kind: 'local'; nodeId: string; text: string; name: string };

export interface FormulaRow {
  nodeId: string;
  key: string;
  name: string;
  operator: '+' | '−' | '×' | '÷' | 'average' | 'larger' | 'value';
  terms: Term[];
  resultText: string;
  resultValue: number | null;
  badges: string[];
  hint: NodeHint | null;
  /** Why the result is missing, in plain words; null when there is a result. */
  needs: string | null;
  explanation: string;
}

const OPERATOR: Partial<Record<CalcNode['op'], FormulaRow['operator']>> = {
  sum: '+',
  difference: '−',
  product: '×',
  quotient: '÷',
  mean: 'average',
  max: 'larger',
};

/** Form boxes in wizard order, for listing blank boxes. */
const BOX_ORDER = WIZARD_STEPS.flatMap((s) => s.boxes);
const STEP_OF_BOX = new Map(WIZARD_STEPS.flatMap((s) => s.boxes.map((box) => [box, s.id] as const)));

const isComputed = (n: CalcNode): boolean => n.op !== 'input' && n.op !== 'parameter';

function isRule(ctx: EngineContext, n: CalcNode): boolean {
  return n.op === 'parameter' && tagOf(ctx, n)?.hint === 'rule_check';
}

/**
 * The one computed input of a node whose other inputs are all rule checks
 * worth nothing (a grade band's `sum(mean, rule)`, the weighted total when the
 * floor is off). Such a node gets no row of its own; null for any other node.
 */
function foldInto(ctx: EngineContext, n: CalcNode): CalcNode | null {
  const rest = n.inputs.filter((i) => !isRule(ctx, i));
  if (rest.length !== 1 || rest.length === n.inputs.length) return null;
  const only = rest[0] as CalcNode;
  return isComputed(only) ? only : null;
}

function boxOf(tag: NodeTag | undefined): string | null {
  if (tag === undefined) return null;
  return (tag.slot ? BOX_FOR_SLOT[tag.slot] : undefined) ?? BOX_FOR_KEY[tag.key] ?? null;
}

function nameOf(ctx: EngineContext, n: CalcNode): string {
  const key = tagOf(ctx, n)?.key;
  return (key !== undefined ? SHORT_NAME[key] : undefined) ?? n.label.replace(/^the /, '');
}

function ruleBadge(rule: CalcNode): string {
  return `rule checked, adds nothing (${rule.label.replace(/ \(applied as a rule[^)]*\)$/, '')})`;
}

/** Each node once, every node after the nodes it rests on. */
function inputsFirst(roots: readonly CalcNode[]): CalcNode[] {
  const seen = new Set<string>();
  const out: CalcNode[] = [];
  const visit = (n: CalcNode): void => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    for (const i of n.inputs) visit(i);
    out.push(n);
  };
  for (const root of roots) visit(root);
  return out;
}

function termFor(ctx: EngineContext, n: CalcNode, step: StepKey, blankBoxes: ReadonlySet<string>): Term {
  const tag = tagOf(ctx, n);
  const name = nameOf(ctx, n);
  if (n.op === 'input') {
    const box = boxOf(tag);
    const text =
      n.value === 0 && box !== null && blankBoxes.has(box) ? 'none entered (counted as 0)' : formatValue(n.value, n.unit);
    return { kind: 'input', nodeId: n.id, value: n.value, text, name, box };
  }
  const text = formatValue(n.value, n.unit);
  if (n.op === 'parameter') {
    const citation = n.parameters[0]?.citation;
    return { kind: 'law', nodeId: n.id, text, name, citation: citation?.statute ?? '', verified: citation?.verified ?? false };
  }
  if (tag !== undefined && tag.step !== step) return { kind: 'carried', nodeId: n.id, text, name, fromStep: tag.step };
  return { kind: 'local', nodeId: n.id, text, name };
}

/** "A is blank", "A and B are blank", "A, B and C are blank", "A, B, C and 4 more are blank". */
function blankLine(labels: readonly string[]): string {
  if (labels.length === 1) return `${labels[0]} is blank`;
  const shown = labels.slice(0, 3);
  const more = labels.length - shown.length;
  const list =
    more > 0 ? `${shown.join(', ')} and ${more} more` : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
  return `${list} are blank`;
}

/**
 * Why a node has no value. A blank box the node rests on is named in plain
 * words (this step's boxes first, then in wizard order); only when no blank box
 * explains it does the engine's own first reason show.
 */
function needsFor(ctx: EngineContext, n: CalcNode, step: StepKey, blankBoxes: ReadonlySet<string>): string | null {
  if (n.value !== null) return null;
  const blank = new Set<string>();
  const seen = new Set<string>();
  const visit = (m: CalcNode): void => {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    if (m.op === 'input') {
      const box = boxOf(tagOf(ctx, m));
      if (box !== null && blankBoxes.has(box)) blank.add(box);
    }
    for (const i of m.inputs) visit(i);
  };
  visit(n);
  if (blank.size === 0) return n.blockers[0]?.detail ?? null;
  const rank = (box: string): number => (STEP_OF_BOX.get(box) === step ? 0 : BOX_ORDER.length) + BOX_ORDER.indexOf(box);
  return blankLine([...blank].sort((a, b) => rank(a) - rank(b)).map((box) => BOX_LABEL[box] ?? box));
}

export function stepRows(
  ctx: EngineContext,
  roots: readonly CalcNode[],
  step: StepKey,
  blankBoxes: ReadonlySet<string>,
): FormulaRow[] {
  const nodes = inputsFirst(roots);

  // Rule checks become badges: on the node's own row, or on the row it folds into.
  const badges = new Map<string, string[]>();
  for (const n of nodes) {
    const rules = n.inputs.filter((i) => isRule(ctx, i));
    if (rules.length === 0) continue;
    let target = n;
    for (let into = foldInto(ctx, target); into !== null; into = foldInto(ctx, target)) target = into;
    badges.set(target.id, [...(badges.get(target.id) ?? []), ...rules.map(ruleBadge)]);
  }

  const rows: FormulaRow[] = [];
  for (const n of nodes) {
    const tag = tagOf(ctx, n);
    if (tag?.step !== step || !isComputed(n) || foldInto(ctx, n) !== null) continue;
    const operator = OPERATOR[n.op] ?? 'value';
    rows.push({
      nodeId: n.id,
      key: tag.key,
      name: nameOf(ctx, n),
      operator,
      terms: operator === 'value' ? [] : n.inputs.filter((i) => !isRule(ctx, i)).map((i) => termFor(ctx, i, step, blankBoxes)),
      resultText: formatValue(n.value, n.unit),
      resultValue: n.value,
      badges: badges.get(n.id) ?? [],
      hint: tag.hint === 'clamped_at_0' || tag.hint === 'rounded' ? tag.hint : null,
      needs: needsFor(ctx, n, step, blankBoxes),
      explanation: n.explanation,
    });
  }
  return rows;
}
