import { createRequire } from 'node:module';

import { addressOf, resolveRefs } from './refs.ts';
import type { Cell, Workbook } from './types.ts';

/** A cell's worked-out value. Errors are strings such as '#N/A'. */
export type Evaluated = number | string | boolean | null;

interface Slot {
  readonly sheet: string;
  readonly row: number;
  readonly col: number;
  readonly cell: Cell;
}

// The parser ships no types; its values are numbers, strings, booleans, null, arrays and error objects.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const FP: Any = createRequire(import.meta.url)('fast-formula-parser');

const isError = (v: Any): boolean => v !== null && typeof v === 'object' && String(v.name).startsWith('#');
const isBlank = (v: Any): boolean => v === null || v === undefined || v === '';
const flatten = (args: Any[]): Any[] => args.flatMap((a) => (Array.isArray(a?.value) ? (a.value as Any[]).flat(9) : [a?.value]));
const firstError = (xs: Any[]): Any => xs.find(isError);
const numbers = (xs: Any[]): number[] => xs.filter((x) => typeof x === 'number');

/** The functions this parser gets wrong or lacks, as a spreadsheet works them. */
const FUNCTIONS: Record<string, (...args: Any[]) => Any> = {
  SUM: (...a) => {
    const xs = flatten(a);
    return firstError(xs) ?? numbers(xs).reduce((p, q) => p + q, 0);
  },
  MAX: (...a) => {
    const xs = flatten(a);
    const n = numbers(xs);
    return firstError(xs) ?? (n.length === 0 ? -Infinity : Math.max(...n));
  },
  MIN: (...a) => {
    const xs = flatten(a);
    const n = numbers(xs);
    return firstError(xs) ?? (n.length === 0 ? Infinity : Math.min(...n));
  },
  AVERAGE: (...a) => {
    const xs = flatten(a).filter((x) => !isBlank(x));
    const n = numbers(xs);
    return firstError(xs) ?? n.reduce((p, q) => p + q, 0) / n.length;
  },
  COUNT: (...a) => numbers(flatten(a)).length,
  COUNTA: (...a) => flatten(a).filter((x) => !isBlank(x)).length,
  TRIM: (a) => (a === undefined || a === null || isBlank(a.value) ? '' : String(a.value).trim()),
  ROUND: (x, n) => (isError(x.value) ? x.value : Math.round(x.value * 10 ** n.value) / 10 ** n.value),
  ROUNDUP: (x, n) =>
    isError(x.value) ? x.value : (Math.sign(x.value) * Math.ceil(Math.abs(x.value) * 10 ** n.value)) / 10 ** n.value,
};

/** Ids a formula reads, ranges expanded to every id between their two ends (same sheet). */
function dependencies(book: Workbook, formula: string, byAddress: Map<string, string>): string[] {
  const out = new Set<string>();
  const rest = formula.replace(/\{([^{}]+)\}:\{([^{}]+)\}/g, (_m, a: string, b: string) => {
    const from = addressOf(book, a);
    const to = addressOf(book, b);
    for (let r = Math.min(from.row, to.row); r <= Math.max(from.row, to.row); r++) {
      for (let c = Math.min(from.col, to.col); c <= Math.max(from.col, to.col); c++) {
        const id = byAddress.get(`${from.sheet}!${r},${c}`);
        if (id !== undefined) out.add(id);
      }
    }
    return '';
  });
  for (const m of rest.matchAll(/\{([^{}]+)\}/g)) out.add(m[1] as string);
  return [...out];
}

/**
 * Works every cell of the book out with a formula engine, in dependency order and one parser call at a time
 * (a call made inside another corrupts it). `changes` replaces a cell's value; null blanks it.
 */
export function evaluate(book: Workbook, changes: Readonly<Record<string, string | number | null>> = {}): (id: string) => Evaluated {
  const resolved = resolveRefs(book);
  const slots = new Map<string, Slot>();
  const resolvedCells = new Map<string, Cell>();
  const byAddress = new Map<string, string>();
  const grid = new Map<string, Any>();
  book.sheets.forEach((sheet, s) => {
    sheet.rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        if (!cell) return;
        const key = `${sheet.name}!${r + 1},${c + 1}`;
        if (!cell.id) {
          if (cell.formula === undefined && cell.value !== undefined) grid.set(key, cell.value);
          return;
        }
        slots.set(cell.id, { sheet: sheet.name, row: r + 1, col: c + 1, cell });
        resolvedCells.set(cell.id, resolved.sheets[s]!.rows[r]![c] as Cell);
        byAddress.set(key, cell.id);
      });
    });
  });

  const done = new Map<string, Any>();
  const parser: Any = new FP({
    functions: FUNCTIONS,
    onCell: ({ sheet, row, col }: Any) => grid.get(`${sheet}!${row},${col}`) ?? null,
    onRange: (ref: Any) => {
      const out: Any[] = [];
      for (let i = ref.from.row; i <= ref.to.row; i++) {
        const line: Any[] = [];
        for (let j = ref.from.col; j <= ref.to.col; j++) line.push(grid.get(`${ref.sheet}!${i},${j}`) ?? null);
        out.push(line);
      }
      return out;
    },
  });

  const work = (id: string, path: string[]): void => {
    if (done.has(id)) return;
    if (path.includes(id)) throw new Error(`Circular formula: ${[...path, id].join(' -> ')}`);
    const slot = slots.get(id) as Slot;
    const { cell } = slot;
    let value: Any;
    if (cell.formula === undefined || id in changes) {
      value = id in changes ? changes[id] : (cell.value ?? null);
    } else {
      for (const dep of dependencies(book, cell.formula, byAddress)) work(dep, [...path, id]);
      const formula = (resolvedCells.get(id) as Cell).formula as string;
      value = parser.parse(formula, { sheet: slot.sheet, row: slot.row, col: slot.col });
    }
    done.set(id, value);
    grid.set(`${slot.sheet}!${slot.row},${slot.col}`, value);
  };
  for (const id of slots.keys()) work(id, []);

  return (id: string): Evaluated => {
    if (!done.has(id)) throw new Error(`Unknown cell id: "${id}"`);
    const v = done.get(id);
    if (isError(v)) return String(v.name);
    return v === undefined ? null : (v as Evaluated);
  };
}
