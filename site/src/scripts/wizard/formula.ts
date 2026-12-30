/**
 * The formula model: one step's tagged calculation nodes turned into rows of
 * terms with the reader's numbers plugged in.
 *
 * Every number comes from the engine's own nodes, so a row cannot disagree
 * with the engine. Pure: no DOM. The page draws the rows (Task 7).
 *
 * What a tag leads to (a box id, a plain name) comes from the page's
 * `FormulaMaps`; with none given, `/model/`'s (`MODEL_MAPS`).
 */

import {
  formatRange,
  formatValue,
  tagOf,
  type Blocker,
  type CalcNode,
  type EngineContext,
  type NodeHint,
  type NodeStatus,
  type NodeTag,
  type StepKey,
} from '@vt-budget/model';

import { FULL_STEP_SET, type StepSet } from './page-steps.ts';
import { LAW_NAME, LAW_NAME_FALLBACK, MODEL_MAPS, RULE_NAME, RULE_NAME_FALLBACK, STATE_FIGURE_LABEL, type FormulaMaps } from './steps.ts';

export type Term =
  /**
   * A number the reader typed (or left blank), or a figure the page put in. `source` is the node's own
   * source text, there only when the page's maps ask for it (`withInputSource`); empty when the number is missing.
   */
  | { kind: 'input'; nodeId: string; value: number | null; text: string; name: string; box: string | null; source?: string }
  /** A number from the law. */
  | { kind: 'law'; nodeId: string; value: number | null; text: string; name: string; key: string | null; citation: string; verified: boolean }
  /** A number worked out on an earlier step. */
  | { kind: 'carried'; nodeId: string; value: number | null; text: string; name: string; fromStep: StepKey }
  /** A number worked out on this step, in an earlier row. */
  | { kind: 'local'; nodeId: string; value: number | null; text: string; name: string }
  /** A figure from a public data series (the price change). `source` is the series' own credit; empty when the number is missing. */
  | { kind: 'data'; nodeId: string; value: number | null; text: string; name: string; source: string };

export interface FormulaRow {
  nodeId: string;
  key: string;
  name: string;
  operator: '+' | '−' | '×' | '÷' | 'average' | 'larger' | 'smaller' | 'value';
  terms: Term[];
  resultText: string;
  resultValue: number | null;
  /** The node's own status, as "Show the work" shows it. */
  status: NodeStatus;
  /** The node's low/high band (downstream of a parameter with a range), or null. */
  range: { readonly low: number; readonly high: number } | null;
  /** `range` formatted in the node's unit, or null. */
  rangeText: string | null;
  /** True when the value stands but rests on an estimate (a suggested box, or a weight from a range). */
  estimated: boolean;
  /** The engine's sentence for the first estimate under the value; null when `estimated` is false. */
  estimateNote: string | null;
  badges: string[];
  hint: NodeHint | null;
  /** Why the result is missing, in plain words; null when there is a result. */
  needs: string | null;
  /** The blank boxes `needs` names, in its order (empty when it gives the engine's reason instead). */
  blankBoxes: string[];
  /**
   * Every form box the node rests on, through all of its inputs (a box on an earlier step counts),
   * each once, in the order `inputsFirst` reaches them. A blank box makes no node, so it is not here.
   */
  boxes: string[];
  explanation: string;
  /**
   * The plural noun of a sum the page folds ("sum of 3 districts" opens to its terms): there only when the
   * page's maps name one for the row's key and the sum has three or more terms.
   */
  foldNoun?: string;
}

/** A sum of fewer terms than this reads well on one line, so it never folds. */
const FOLD_MIN_TERMS = 3;

/** The blocker kinds that label a value as an estimate (as the engine's own status rule reads them). */
const ESTIMATE_KINDS: ReadonlySet<Blocker['kind']> = new Set(['estimated_parameter', 'estimated_input', 'lower_limit_input']);

const OPERATOR: Partial<Record<CalcNode['op'], FormulaRow['operator']>> = {
  sum: '+',
  difference: '−',
  product: '×',
  quotient: '÷',
  mean: 'average',
  max: 'larger',
  min: 'smaller',
};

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

function boxOf(tag: NodeTag | undefined, maps: FormulaMaps): string | null {
  if (tag === undefined) return null;
  return (tag.slot ? maps.boxForSlot[tag.slot] : undefined) ?? maps.boxForKey[tag.key] ?? null;
}

/** A node's plain name: the page's own name for its key, then the short name, then the engine's label. */
function nameOf(ctx: EngineContext, n: CalcNode, maps: FormulaMaps): string {
  const key = tagOf(ctx, n)?.key;
  return (key !== undefined ? (maps.nameOfKey?.(key) ?? maps.shortName[key]) : undefined) ?? n.label.replace(/^the /, '');
}

/** A law number's plain name, by its parameter key. Never the engine's description, which is legal or developer text. */
function lawNameOf(n: CalcNode): string {
  const key = n.parameters[0]?.key;
  return (key !== undefined ? LAW_NAME[key] : undefined) ?? LAW_NAME_FALLBACK;
}

function ruleBadge(rule: CalcNode): string {
  const key = rule.parameters[0]?.key;
  return `rule checked: ${(key !== undefined ? RULE_NAME[key] : undefined) ?? RULE_NAME_FALLBACK} (adds nothing)`;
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

/**
 * The source an `input()` node was given. The node keeps no field for it: `input()` writes it into the
 * explanation as " Source: <source>." (after the value, before any estimate note) and only beside a number.
 * A node with no value dropped its source, so this returns '' for it.
 */
function sourceOf(n: CalcNode): string {
  const at = n.explanation.indexOf(' Source: ');
  if (at < 0) return '';
  return n.explanation
    .slice(at + ' Source: '.length)
    .replace(/\.( This is (a lower limit|an estimate)\b.*)?$/s, '');
}

function termFor(ctx: EngineContext, n: CalcNode, step: StepKey, blankBoxes: ReadonlySet<string>, maps: FormulaMaps): Term {
  const tag = tagOf(ctx, n);
  const text = formatValue(n.value, n.unit);
  if (n.op === 'parameter') {
    const citation = n.parameters[0]?.citation;
    const verified = citation?.verified ?? false;
    const key = n.parameters[0]?.key ?? null;
    return { kind: 'law', nodeId: n.id, value: n.value, text, name: lawNameOf(n), key, citation: citation?.statute ?? '', verified };
  }
  const name = nameOf(ctx, n, maps);
  if (tag?.hint === 'data') {
    return { kind: 'data', nodeId: n.id, value: n.value, text, name, source: sourceOf(n) };
  }
  if (n.op === 'input' && tag !== undefined && maps.stateFigureKeys?.has(tag.key) === true) {
    // The State's own figure (a loaded district on /model/): not the reader's box, so a data chip with its source.
    const labelled = name.endsWith(STATE_FIGURE_LABEL) ? name : `${name} ${STATE_FIGURE_LABEL}`;
    return { kind: 'data', nodeId: n.id, value: n.value, text, name: labelled, source: sourceOf(n) };
  }
  if (n.op === 'input') {
    const box = boxOf(tag, maps);
    const shown = n.value === 0 && box !== null && blankBoxes.has(box) ? 'none entered (counted as 0)' : text;
    const term: Term = { kind: 'input', nodeId: n.id, value: n.value, text: shown, name, box };
    return maps.withInputSource === true ? { ...term, source: sourceOf(n) } : term;
  }
  if (tag !== undefined && tag.step !== step) return { kind: 'carried', nodeId: n.id, value: n.value, text, name, fromStep: tag.step };
  return { kind: 'local', nodeId: n.id, value: n.value, text, name };
}

/**
 * A box label as it reads after the first item of a list: lower-case first
 * letter, unless the label starts with a short form ("K–5", "FY2026") or a
 * name ("Act 84", "State-placed", where the State is the State of Vermont).
 */
function midSentence(label: string): string {
  return /^(FY|Act \d|State\b|[A-Z][A-Z0-9–-])/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);
}

/**
 * The line naming blank boxes, in the order given: "A is blank", "A and b are
 * blank", "A, b and c are blank", "A, b, c and 4 more are blank". `decorate`
 * turns each named label into what the line shows (the math box adds a "Go to
 * step N" link to it); the boxes counted in "4 more" are not named. Labels come
 * from the page's maps.
 */
export function blankBoxesLine(
  boxes: readonly string[],
  decorate: (label: string, box: string) => string = (label) => label,
  maps: FormulaMaps = MODEL_MAPS,
): string {
  const labels = boxes.map((box, i) => {
    const label = maps.boxLabel[box] ?? box;
    return decorate(i === 0 ? label : midSentence(label), box);
  });
  if (labels.length === 1) return `${labels[0]} is blank`;
  const shown = labels.slice(0, 3);
  const more = labels.length - shown.length;
  const list =
    more > 0 ? `${shown.join(', ')} and ${more} more` : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
  return `${list} are blank`;
}

/**
 * The blank boxes a missing node rests on: an input from that box that is
 * itself missing (a blank box the engine counts as 0 blocks nothing), this
 * step's boxes first, then in wizard order.
 */
function blankBoxesUnder(
  ctx: EngineContext,
  n: CalcNode,
  step: StepKey,
  blankBoxes: ReadonlySet<string>,
  set: StepSet,
  maps: FormulaMaps,
): string[] {
  if (n.value !== null) return [];
  const blank = new Set<string>();
  const seen = new Set<string>();
  const visit = (m: CalcNode): void => {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    if (m.op === 'input' && m.value === null) {
      const box = boxOf(tagOf(ctx, m), maps);
      if (box !== null && blankBoxes.has(box)) blank.add(box);
    }
    for (const i of m.inputs) visit(i);
  };
  visit(n);
  const rank = (box: string): number => (set.stepOfBox.get(box) === step ? 0 : set.boxOrder.length) + set.boxOrder.indexOf(box);
  return [...blank].sort((a, b) => rank(a) - rank(b));
}

/** Why a node has no value: the blank boxes it rests on, or, when none explains it, the engine's own first reason. */
function needsFor(n: CalcNode, boxes: readonly string[], maps: FormulaMaps): string | null {
  if (n.value !== null) return null;
  return boxes.length > 0 ? blankBoxesLine(boxes, undefined, maps) : (n.blockers[0]?.detail ?? null);
}

/** The line saying why a node has no value (blank boxes, or the engine's first reason); null when it has one. */
export function needsLine(
  ctx: EngineContext,
  n: CalcNode,
  step: StepKey,
  blankBoxes: ReadonlySet<string>,
  set: StepSet,
  maps: FormulaMaps = MODEL_MAPS,
): string | null {
  return needsFor(n, blankBoxesUnder(ctx, n, step, blankBoxes, set, maps), maps);
}

/** Where a blocker's box is: the 0-based wizard step and the box id. */
export interface BlockerTarget {
  stepIndex: number;
  box: string;
}

/**
 * The box a blocker names, through the slot map: the blocker is an input
 * node's own (its ref is the node's label, or the label and a reason for an
 * input that cannot be had, like the Act 84 decrease), and that node's tag
 * says which box feeds it. Null for a blocker that names no input (a
 * parameter, a sum), or inputs fed by different boxes, so a link never goes to
 * the wrong box.
 */
export function blockerTarget(
  ctx: EngineContext,
  roots: readonly CalcNode[],
  ref: string,
  set: StepSet = FULL_STEP_SET,
  maps: FormulaMaps = MODEL_MAPS,
): BlockerTarget | null {
  const boxes = new Set<string>();
  for (const n of inputsFirst(roots)) {
    if (n.op !== 'input' || !(n.label === ref || n.blockers.some((b) => b.ref === ref))) continue;
    const box = boxOf(tagOf(ctx, n), maps);
    boxes.add(box ?? '');
  }
  if (boxes.size !== 1) return null;
  const box = [...boxes][0] as string;
  const stepIndex = set.steps.findIndex((s) => s.boxes.includes(box));
  return stepIndex < 0 ? null : { stepIndex, box };
}

/** The engine's sentence for the first estimate under a value that stands; null otherwise. */
function estimateNoteOf(n: CalcNode): string | null {
  if (n.value === null) return null;
  return n.blockers.find((b) => ESTIMATE_KINDS.has(b.kind))?.detail ?? null;
}

export function stepRows(
  ctx: EngineContext,
  roots: readonly CalcNode[],
  step: StepKey,
  blankBoxes: ReadonlySet<string>,
  set: StepSet = FULL_STEP_SET,
  maps: FormulaMaps = MODEL_MAPS,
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

  // The boxes under each node, each node visited once (`nodes` lists inputs before what uses them).
  const boxesUnder = new Map<string, readonly string[]>();
  for (const n of nodes) {
    const found = new Set<string>();
    if (n.op === 'input') {
      const box = boxOf(tagOf(ctx, n), maps);
      if (box !== null) found.add(box);
    }
    for (const i of n.inputs) for (const box of boxesUnder.get(i.id) ?? []) found.add(box);
    boxesUnder.set(n.id, [...found]);
  }

  const rows: FormulaRow[] = [];
  for (const n of nodes) {
    const tag = tagOf(ctx, n);
    if (tag?.step !== step || !isComputed(n) || foldInto(ctx, n) !== null) continue;
    const operator = OPERATOR[n.op] ?? 'value';
    const estimateNote = estimateNoteOf(n);
    const blank = blankBoxesUnder(ctx, n, step, blankBoxes, set, maps);
    // A range with low = high is a point, not a band (the foundation parameters carry one-point ranges
    // because the parser needs a range on a contingent value), so the row shows no range for it.
    const range = n.range !== null && n.range.low !== n.range.high ? n.range : null;
    const terms = operator === 'value' ? [] : n.inputs.filter((i) => !isRule(ctx, i)).map((i) => termFor(ctx, i, step, blankBoxes, maps));
    const foldNoun = operator === '+' && terms.length >= FOLD_MIN_TERMS ? maps.foldNoun?.[tag.key] : undefined;
    const row: FormulaRow = {
      nodeId: n.id,
      key: tag.key,
      name: nameOf(ctx, n, maps),
      operator,
      terms,
      resultText: formatValue(n.value, n.unit),
      resultValue: n.value,
      status: n.status,
      range,
      rangeText: formatRange(range, n.unit),
      estimated: estimateNote !== null,
      estimateNote,
      badges: badges.get(n.id) ?? [],
      hint:
        tag.hint === 'clamped_at_0' ||
        tag.hint === 'rounded' ||
        tag.hint === 'rounded_up' ||
        tag.hint === 'state_rounded_4' ||
        tag.hint === 'state_rounded_dollar'
          ? tag.hint
          : null,
      needs: needsFor(n, blank, maps),
      blankBoxes: blank,
      boxes: [...(boxesUnder.get(n.id) ?? [])],
      explanation: n.explanation,
    };
    rows.push(foldNoun === undefined ? row : { ...row, foldNoun });
  }
  return rows;
}
