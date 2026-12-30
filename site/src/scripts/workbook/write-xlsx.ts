import writeXlsxFile from 'write-excel-file/universal-single-thread';
import type { Cell, CellFormat, Workbook } from './types.js';

const YELLOW = '#fff2b3';

const NUMBER_FORMATS: Record<CellFormat, string | undefined> = {
  text: undefined,
  students: '#,##0.##',
  dollars: '$#,##0',
  rate: '0.0000',
  ratio: '0.0000',
  weight: '0.0000',
  plain: undefined,
};

// Loosely typed on purpose: the library's cell type is a union we do not need to name.
type LibCell = Record<string, unknown> | null;

function toLibCell(cell: Cell | null): LibCell {
  if (!cell) return null;
  const out: Record<string, unknown> = {};
  const format = cell.format ?? 'text';
  const numFmt = NUMBER_FORMATS[format];
  const isText = format === 'text';

  if (cell.style === 'title' || cell.style === 'heading' || cell.style === 'column_head') {
    out.fontWeight = 'bold';
  }
  if (cell.style === 'title') out.fontSize = 14;
  if (cell.style === 'entry') out.backgroundColor = YELLOW;
  if (cell.style === 'note' || cell.style === 'warning') {
    out.wrap = true;
    out.alignVertical = 'top';
  }
  if (cell.style === 'warning' || cell.style === 'result') out.fontWeight = 'bold';
  if (cell.style === 'law') out.fontStyle = 'italic';
  if (!isText) out.align = 'right';

  if (cell.formula !== undefined) {
    out.formula = cell.formula;
    // A yes/no result has a plain format but a text value; the library needs the type to match the value.
    out.type = isText || typeof cell.value === 'string' ? String : Number;
    if (cell.value !== undefined && cell.value !== null) out.value = cell.value;
    if (numFmt) out.format = numFmt;
    return out;
  }

  const v = cell.value;
  if (v === undefined || v === null) {
    // An empty styled cell: no <v>, so ISBLANK is true.
    out.value = null;
    out.type = isText ? String : Number;
    if (numFmt) out.format = numFmt;
    return out;
  }
  if (typeof v === 'number') {
    out.value = v;
    out.type = Number;
    if (numFmt) out.format = numFmt;
    return out;
  }
  // Text is always a string cell (shared string), never a formula, even if it starts with = @ + -.
  out.value = v;
  out.type = String;
  out.format = '@';
  return out;
}

/** Takes an already-resolved workbook (output of resolveRefs) and returns the .xlsx file. */
export async function toXlsx(book: Workbook): Promise<Blob> {
  const sheets = book.sheets.map((sheet) => ({
    sheet: sheet.name,
    data: sheet.rows.map((row) => row.map(toLibCell)),
    columns: sheet.widths.map((width) => ({ width })),
  }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (await (writeXlsxFile as any)(sheets).toBlob()) as Blob;
}
