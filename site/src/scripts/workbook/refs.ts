import type { Cell, Workbook } from './types.js';

export interface Address {
  sheet: string;
  row: number;
  col: number;
}

const MAX_SHEET_NAME = 31;

function columnLetters(col: number): string {
  let n = col;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function quoteSheet(name: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`;
}

function checkSheetNames(book: Workbook): void {
  for (const s of book.sheets) {
    if (s.name.length > MAX_SHEET_NAME) {
      throw new Error(`Sheet name is over ${MAX_SHEET_NAME} characters: "${s.name}"`);
    }
  }
}

function indexIds(book: Workbook): Map<string, Address> {
  const index = new Map<string, Address>();
  for (const sheet of book.sheets) {
    sheet.rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        if (!cell?.id) return;
        if (index.has(cell.id)) throw new Error(`Cell id repeated in the workbook: "${cell.id}"`);
        index.set(cell.id, { sheet: sheet.name, row: r + 1, col: c + 1 });
      });
    });
  }
  return index;
}

function lookup(index: Map<string, Address>, id: string): Address {
  const hit = index.get(id);
  if (!hit) throw new Error(`Unknown cell id: "${id}"`);
  return hit;
}

export function addressOf(book: Workbook, id: string): Address {
  return lookup(indexIds(book), id);
}

const plain = (a: Address): string => `${columnLetters(a.col)}${a.row}`;

function resolveFormula(formula: string, here: string, index: Map<string, Address>): string {
  const prefix = (a: Address): string => (a.sheet === here ? '' : `${quoteSheet(a.sheet)}!`);
  const withRanges = formula.replace(/\{([^{}]+)\}:\{([^{}]+)\}/g, (_m, idA: string, idB: string) => {
    const a = lookup(index, idA);
    const b = lookup(index, idB);
    if (a.sheet !== b.sheet) {
      throw new Error(`Range {${idA}}:{${idB}} spans two sheets ("${a.sheet}" and "${b.sheet}")`);
    }
    return `${prefix(a)}${plain(a)}:${plain(b)}`;
  });
  return withRanges.replace(/\{([^{}]+)\}/g, (_m, id: string) => {
    const a = lookup(index, id);
    return `${prefix(a)}${plain(a)}`;
  });
}

/** Replaces every `{id}` in every formula with the cell's address. Does not mutate the input. */
export function resolveRefs(draft: Workbook): Workbook {
  checkSheetNames(draft);
  const index = indexIds(draft);
  return {
    sheets: draft.sheets.map((sheet) => ({
      ...sheet,
      rows: sheet.rows.map((row) =>
        row.map((cell): Cell | null =>
          cell && cell.formula !== undefined
            ? { ...cell, formula: resolveFormula(cell.formula, sheet.name, index) }
            : cell,
        ),
      ),
    })),
  };
}
