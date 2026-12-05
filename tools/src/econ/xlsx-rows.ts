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

export function readXlsxRows(file: Buffer): XlsxCell[][] {
  const entries = listZip(file);
  const sheets = entries.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name));
  if (sheets.length !== 1) {
    throw new Error(
      `Expected a single-sheet workbook but found ${sheets.length} worksheet files. ` +
        `Refusing to guess which one is data.`,
    );
  }
  const sstEntry = entries.find((e) => e.name === 'xl/sharedStrings.xml');
  const strings = sstEntry ? sharedStrings(readZipEntry(file, sstEntry).toString('utf8')) : [];
  const xml = readZipEntry(file, sheets[0]!).toString('utf8');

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
