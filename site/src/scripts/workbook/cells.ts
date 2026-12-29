import type { CalcNode, Unit } from '@vt-budget/model';

import { BOX_LABEL, SHORT_NAME } from '../wizard/steps.ts';
import { boxApplies } from '../wizard/boxes.ts';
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

/** A yellow entry cell for one form box, with the reader's number (blank when none). */
export function entryRow(input: WorkbookInput, box: string, nodes?: readonly string[]): Row {
  const text = (input.scenario[box] ?? '').trim();
  const n = text === '' ? NaN : Number(text);
  const cell: Cell = {
    style: 'entry',
    format: boxFormat(box),
    id: `box.${box}`,
    value: Number.isFinite(n) ? n : null,
    ...(nodes === undefined ? {} : { nodes }),
  };
  return [label(BOX_LABEL[box] ?? box), cell, note(entryNote(input, box))];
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
