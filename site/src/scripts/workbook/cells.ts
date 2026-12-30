import type { CalcNode, Unit } from '@vt-budget/model';

import { BOX_LABEL, SHORT_NAME } from '../wizard/steps.ts';
import { boxApplies } from '../wizard/boxes.ts';
import { sameBoxValue, STATE_PART_BOXES } from '../state-parts.ts';
import { lawNode } from './nodes.ts';
import type { Cell, CellFormat, Row, Sheet, WorkbookInput } from './types.ts';

const capital = (s: string): string => (s === '' ? s : s.charAt(0).toUpperCase() + s.slice(1));

const label = (text: string): Cell => ({ style: 'label', value: capital(text) });
const note = (text: string): Cell => ({ style: 'note', value: text });

/** The cell format a box's number is shown in. */
export function boxFormat(box: string): CellFormat {
  switch (box) {
    case 'spending':
    case 'statewide-avg':
    case 'capital-reserve':
    case 'bond-exclusion':
    case 'fy2025-spending':
    case 'foundation-yield':
      return 'dollars';
    case 'cla':
      return 'ratio';
    case 'act84-decrease':
    case 'foundation-rate':
      return 'rate';
    default:
      return 'students';
  }
}

/** The cell format a worked-out number is shown in, from its engine unit. */
export function unitFormat(unit: Unit): CellFormat {
  switch (unit) {
    case 'usd':
    case 'usd_per_pupil':
      return 'dollars';
    case 'pupils':
    case 'count':
    case 'fte':
      return 'students';
    case 'rate_per_100':
      return 'rate';
    case 'ratio':
      return 'ratio';
    case 'multiplier':
      return 'weight';
    default:
      return 'plain';
  }
}

function adjustedOf(input: WorkbookInput): boolean {
  return input.mode.kind === 'live' && input.mode.adjusted;
}

/** Whether the box takes part in this workbook's math. */
export function applies(input: WorkbookInput, box: string): boolean {
  return boxApplies(box, input.computed.parameters, adjustedOf(input), true);
}

function entryNote(input: WorkbookInput, box: string): string {
  if (input.filled.has(box) && input.stateLoad !== null) return 'State’s figures';
  const estimate = input.estimates.get(box);
  if (estimate !== undefined) return estimate.lowerLimit === true ? 'lower limit estimate' : 'estimate';
  return '';
}

/** Whether the box gets the "As loaded" and "Changed?" columns: a State load is in effect and the box feeds the count (schools have one check for all rows). */
export function hasStateColumns(input: WorkbookInput, box: string): boolean {
  return input.stateLoad !== null && STATE_PART_BOXES.includes(box) && !box.startsWith('small-school');
}

/** The column heads of a "Your numbers" block; two more when the State's figures are loaded. */
export function entryColumns(input: WorkbookInput): Row {
  const head = (text: string): Cell => ({ style: 'column_head', value: text });
  return [head('Item'), head('Number'), head('Note'), ...(input.stateLoad === null ? [] : [head('As loaded'), head('Changed?')])];
}

/** Column widths of a sheet's "Your numbers" block. */
export function entryWidths(input: WorkbookInput): readonly number[] {
  return input.stateLoad === null ? [48, 18, 60] : [48, 18, 60, 14, 12];
}

const boxNumber = (text: string | undefined): number | null => {
  const t = (text ?? '').trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** What the "Changed?" cell of a box shows now, as its formula works it out. */
function changedNow(input: WorkbookInput, box: string): 'yes' | 'no' {
  const text = input.scenario[box] ?? '';
  if (box === 'state-placed') return (boxNumber(text) ?? 0) === 0 ? 'no' : 'yes';
  return sameBoxValue(text, input.stateLoad?.loaded.get(box) ?? '') ? 'no' : 'yes';
}

/** A yellow entry cell for one form box, with the reader's number (blank when none). */
export function entryRow(input: WorkbookInput, box: string, nodes?: readonly string[]): Row {
  const text = (input.scenario[box] ?? '').trim();
  const n = text === '' ? NaN : Number(text);
  const withState = hasStateColumns(input, box);
  // With the State's counts the engine's State-placed node is 0 whatever the box holds, so it names no node.
  const named = withState && box === 'state-placed' ? undefined : nodes;
  const cell: Cell = {
    style: 'entry',
    format: boxFormat(box),
    id: `box.${box}`,
    value: Number.isFinite(n) ? n : null,
    ...(named === undefined ? {} : { nodes: named }),
  };
  const row: Row = [label(BOX_LABEL[box] ?? box), cell, note(entryNote(input, box))];
  if (!withState) return row;
  const format = boxFormat(box);
  const changed: Cell = {
    style: 'data',
    format: 'text',
    id: `changed.${box}`,
    formula:
      box === 'state-placed'
        ? 'IF({box.state-placed}=0,"no","yes")'
        : `IF(AND(ISBLANK({box.${box}})=ISBLANK({loaded.${box}}),{box.${box}}={loaded.${box}}),"no","yes")`,
    value: changedNow(input, box),
  };
  if (box === 'state-placed') return [...row, null, changed];
  const loaded: Cell = { style: 'data', format, id: `loaded.${box}`, value: boxNumber(input.stateLoad?.loaded.get(box)) };
  return [...row, loaded, changed];
}

/** A yes/no row that collects other "Changed?" cells. */
export function changedRow(id: string, text: string, formula: string, value: 'yes' | 'no', how: string): Row {
  return [label(text), { style: 'data', format: 'text', id, formula, value }, note(how)];
}

/** Whether any of the boxes in `boxes` differs from what the load wrote (as the "Changed?" cells say). */
export function anyChanged(input: WorkbookInput, boxes: readonly string[]): 'yes' | 'no' {
  return boxes.some((b) => changedNow(input, b) === 'yes') ? 'yes' : 'no';
}

/**
 * The three rows of a part the State published: its figure, the page's own working, and the one later formulas read.
 * A part the State left blank is always worked out, so it has the one row.
 */
export function stateRows(
  input: WorkbookInput,
  index: ReadonlyMap<string, CalcNode>,
  spec: { id: string; formula: string; nodes: string[]; usedNodes: string[]; how: string; state: number | null | undefined; when: string; text?: string },
): Row[] {
  const base = resultRow(input, index, { id: spec.id, formula: spec.formula, nodes: spec.nodes, how: spec.how });
  const baseCell = base[1] as Cell;
  const text = spec.text ?? String(base[0]?.value ?? spec.id);
  if (spec.state === null || spec.state === undefined) return [spec.text === undefined ? base : [label(text), baseCell, note(spec.how)]];
  const format = baseCell.format ?? 'plain';
  return [
    [label(`State’s figure: ${text.toLowerCase()}`), { style: 'data', format, id: `state.${spec.id}`, value: spec.state }, note('As the State published it.')],
    [
      label(`Worked out here: ${text.toLowerCase()}`),
      { style: 'result', format, id: `worked.${spec.id}`, formula: spec.formula },
      note('Used only if you change a number that feeds it.'),
    ],
    [
      label(text),
      { ...baseCell, formula: `IF(${spec.when},{worked.${spec.id}},{state.${spec.id}})`, nodes: spec.usedNodes },
      note('Used here: the State’s figure, or the worked-out one after you change a number that feeds it.'),
    ],
  ];
}

/** A law number with its citation; a number the law file lacks shows #N/A and says why. */
export function lawRow(input: WorkbookInput, key: string, unit: Unit, name?: string): Row {
  const parameters = input.computed.parameters;
  const node = lawNode(parameters, key, unit);
  const p = parameters.parameters.get(key);
  const cite = p === undefined ? '' : p.citation.session_law ? `${p.citation.statute}, as amended by ${p.citation.session_law}` : p.citation.statute;
  const format = unitFormat(unit);
  const text = name ?? SHORT_NAME[key] ?? p?.description ?? key;
  if (node === null || node.value === null) {
    return [
      label(text),
      { style: 'law', format, id: `law.${key}`, formula: 'NA()', value: null },
      note(node === null ? 'This year’s law has no such number.' : 'This number is not set yet.'),
    ];
  }
  return [label(text), { style: 'law', format, id: `law.${key}`, value: node.value }, note(cite)];
}

function findCell(sheets: readonly Sheet[], id: string): { row: Row; cell: Cell } | null {
  for (const sheet of sheets) {
    for (const row of sheet.rows) {
      for (const cell of row) if (cell?.id === id) return { row, cell };
    }
  }
  return null;
}

/** One "from sheet N" row: the earlier cell's number, read on this sheet. */
export function carryRow(
  earlier: readonly Sheet[],
  toSheet: string,
  fromId: string,
  how: 'number' | 'required_entry' | 'optional_entry',
): Row {
  const hit = findCell(earlier, fromId);
  if (hit === null) throw new Error(`carryRow: no cell "${fromId}" on an earlier sheet`);
  const from = hit.cell;
  const labelCell = hit.row[0];
  const formula = how === 'required_entry' ? `IF(ISBLANK({${fromId}}),NA(),{${fromId}})` : `{${fromId}}`;
  return [
    { style: 'label', value: labelCell?.value ?? fromId },
    {
      style: 'data',
      format: from.format ?? 'plain',
      id: `${toSheet}:${fromId}`,
      formula,
      value: from.value ?? null,
      ...(from.nodes === undefined ? {} : { nodes: from.nodes }),
    },
    note(`From sheet “${findSheetName(earlier, fromId)}”`),
  ];
}

function findSheetName(sheets: readonly Sheet[], id: string): string {
  return sheets.find((s) => s.rows.some((r) => r.some((c) => c?.id === id)))?.name ?? '';
}

/** A worked-out row: the formula, the engine's number as the stored value, and a plain note. */
export function resultRow(
  input: WorkbookInput,
  index: ReadonlyMap<string, CalcNode>,
  spec: { id: string; formula: string; nodes: string[]; how: string },
): Row {
  void input;
  const name = spec.nodes.find((n) => index.has(n));
  const node = name === undefined ? undefined : index.get(name);
  const text = SHORT_NAME[spec.id] ?? (name === undefined ? undefined : SHORT_NAME[name]) ?? spec.id;
  return [
    label(text),
    {
      style: 'result',
      format: node === undefined ? 'plain' : unitFormat(node.unit),
      id: spec.id,
      formula: spec.formula,
      value: node?.value ?? null,
      nodes: spec.nodes,
    },
    note(spec.how),
  ];
}
