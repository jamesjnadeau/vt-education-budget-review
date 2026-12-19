/**
 * Minimal reader for large single-sheet .xlsx files.
 *
 * Why this exists: the Department of Labor town workbooks have 250,000 rows
 * (a 166 MB sheet). `read-excel-file` (see tools/src/aoe/adm/xlsx.ts) handles
 * the AOE workbooks, but on these it either took minutes or died with
 * "Maximum call stack size exceeded" in its streaming loop, depending on the
 * run. This reader inflates the sheet once and scans it, in a few seconds,
 * with no recursion.
 *
 * It reads what these workbooks use: shared strings, inline strings, plain
 * numbers, booleans. Dates come back as their serial numbers (nothing here
 * needs them). A workbook with more than one sheet is refused, as in xlsx.ts,
 * rather than guessing which tab is data.
 */

import { listZip, readZipEntry } from '../census/zip.ts';

export type XlsxCell = string | number | boolean | null;

function unescapeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
}

function sharedStrings(xml: string): string[] {
  const out: string[] = [];
  for (const si of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    let text = '';
    for (const t of (si[1] as string).matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) text += t[1] as string;
    out.push(unescapeXml(text));
  }
  return out;
}

function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Sheet name -> worksheet part, from xl/workbook.xml and its relationships. */
function sheetNames(file: Buffer, entries: ReturnType<typeof listZip>): Map<string, string> {
  const wb = entries.find((e) => e.name === 'xl/workbook.xml');
  const relsEntry = entries.find((e) => e.name === 'xl/_rels/workbook.xml.rels');
  if (!wb || !relsEntry) throw new Error('The workbook has no xl/workbook.xml or its relationships file.');
  const rels = new Map<string, string>();
  for (const m of readZipEntry(file, relsEntry).toString('utf8').matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const id = /\bId="([^"]*)"/.exec(m[1] as string)?.[1];
    const target = /\bTarget="([^"]*)"/.exec(m[1] as string)?.[1];
    if (id && target) rels.set(id, target.replace(/^\//, '').replace(/^(?!xl\/)/, 'xl/'));
  }
  const out = new Map<string, string>();
  for (const m of readZipEntry(file, wb).toString('utf8').matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const name = /\bname="([^"]*)"/.exec(m[1] as string)?.[1];
    const rid = /\br:id="([^"]*)"/.exec(m[1] as string)?.[1];
    const part = rid ? rels.get(rid) : undefined;
    if (name && part) out.set(unescapeXml(name), part);
  }
  return out;
}

/**
 * Rows of one sheet. With no options the workbook must hold exactly one sheet.
 * Pass `{ sheet }` to read a named sheet of a multi-sheet workbook (the
 * Secretary of State files carry "Business Details" and "Principal List").
 */
export function readXlsxRows(file: Buffer, options: { sheet?: string } = {}): XlsxCell[][] {
  const entries = listZip(file);
  let sheet: ReturnType<typeof listZip>[number] | undefined;
  if (options.sheet !== undefined) {
    const names = sheetNames(file, entries);
    const part = names.get(options.sheet);
    sheet = part ? entries.find((e) => e.name === part) : undefined;
    if (!sheet) {
      throw new Error(
        `The workbook has no sheet named "${options.sheet}". Sheets present: ${[...names.keys()].join(', ')}.`,
      );
    }
  } else {
    const sheets = entries.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name));
    if (sheets.length !== 1) {
      throw new Error(
        `Expected a single-sheet workbook but found ${sheets.length} worksheet files. ` +
          `Refusing to guess which one is data.`,
      );
    }
    sheet = sheets[0]!;
  }
  const sstEntry = entries.find((e) => e.name === 'xl/sharedStrings.xml');
  const strings = sstEntry ? sharedStrings(readZipEntry(file, sstEntry).toString('utf8')) : [];
  const xml = readZipEntry(file, sheet).toString('utf8');

  const rows: XlsxCell[][] = [];
  const cellRe = /<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let current: XlsxCell[] = [];
  let currentRow = -1;
  for (const m of xml.matchAll(cellRe)) {
    const col = columnIndex(m[1] as string);
    const row = Number(m[2]) - 1;
    if (row !== currentRow) {
      // Rows with no cells at all are skipped by the format; keep their place as empty rows.
      while (rows.length < row) rows.push([]);
      current = [];
      rows.push(current);
      currentRow = row;
    }
    const attrs = m[3] as string;
    const body = m[4] ?? '';
    const type = /\bt="(\w+)"/.exec(attrs)?.[1];
    let value: XlsxCell = null;
    const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
    if (type === 'inlineStr') {
      let text = '';
      for (const t of body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) text += t[1] as string;
      value = unescapeXml(text);
    } else if (v !== undefined) {
      if (type === 's') value = strings[Number(v)] ?? null;
      else if (type === 'str' || type === 'e') value = unescapeXml(v);
      else if (type === 'b') value = v === '1';
      else value = Number(v);
    }
    while (current.length < col) current.push(null);
    current[col] = value;
  }
  if (rows.length === 0) throw new Error('The worksheet holds no cells.');
  return rows;
}
