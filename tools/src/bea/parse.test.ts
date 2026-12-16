import { describe, expect, it } from 'vitest';

import { readAllSheetRows, type Cell } from '../aoe/adm/xlsx.ts';
import { isFetched } from '../lfs.ts';
import { PATHS } from '../paths.ts';
import { join } from 'node:path';

import { parseDeflatorSheet, parseReleased, SHEET_NAME } from './parse.ts';

const FILE = join(PATHS.intake, 'bea-deflator', 'fy2027', 'Section1All_xls.xlsx');

/** A small sheet in BEA's layout: title rows, a blank, the header, then lines 1 and 26. */
function tinySheet(overrides: { label?: string; code?: string; line?: string } = {}): Cell[][] {
  return [
    ['Table 1.1.9. Implicit Price Deflators for Gross Domestic Product'],
    ['[Index numbers, 2017=100] Seasonally adjusted'],
    ['Quarterly data from 2025Q1 to 2025Q2'],
    ['Bureau of Economic Analysis'],
    ['Data published November 25, 2026'],
    ['File created Nov 24 2026 10:07AM'],
    [],
    ['Line', null, null, '2025Q1', '2025Q2'],
    ['1', 'Gross domestic product', 'A191RD', 100, 101],
    [overrides.line ?? '26', overrides.label ?? 'State and local', overrides.code ?? 'A829RD', 130.5, 131.25],
  ];
}

describe('parseDeflatorSheet (small sheet)', () => {
  it('reads the quarters from line 26 and names the series', () => {
    const parsed = parseDeflatorSheet(tinySheet());
    expect(parsed.quarters).toEqual({ '2025Q1': 130.5, '2025Q2': 131.25 });
    expect(parsed.seriesId).toBe('A829RD');
    expect(parsed.lineLabel).toBe('State and local');
  });

  it('refuses a sheet whose line 26 moved', () => {
    expect(() => parseDeflatorSheet(tinySheet({ label: 'Federal' }))).toThrow(new RegExp(SHEET_NAME));
    expect(() => parseDeflatorSheet(tinySheet({ label: 'Federal' }))).toThrow(/State and local/);
  });

  it('refuses a sheet whose series code changed', () => {
    expect(() => parseDeflatorSheet(tinySheet({ code: 'A999RD' }))).toThrow(/A829RD/);
  });

  it('refuses a sheet with no line 26', () => {
    expect(() => parseDeflatorSheet(tinySheet({ line: '27' }))).toThrow(/line 26/);
  });

  it('refuses a sheet with no header row', () => {
    const rows = tinySheet();
    rows[7] = ['Number', null, null, '2025Q1', '2025Q2'];
    expect(() => parseDeflatorSheet(rows)).toThrow(/header/);
  });

  it('refuses a quarter with no number rather than skipping it', () => {
    const rows = tinySheet();
    rows[9] = ['26', 'State and local', 'A829RD', 130.5, null];
    expect(() => parseDeflatorSheet(rows)).toThrow(/2025Q2/);
  });
});

describe.skipIf(!isFetched(FILE))('parseDeflatorSheet (the real BEA workbook)', () => {
  async function realRows(): Promise<Cell[][]> {
    const sheet = (await readAllSheetRows(FILE)).find((s) => s.name === SHEET_NAME);
    if (!sheet) throw new Error(`no sheet ${SHEET_NAME}`);
    return sheet.rows;
  }

  it('reads 319 quarters from 1947Q1 to 2026Q3', async () => {
    const q = parseDeflatorSheet(await realRows()).quarters;
    expect(Object.keys(q).length).toBe(319);
    expect(q['1947Q1']).toBe(5.184);
    expect(q['2024Q3']).toBe(131.29);
    expect(q['2026Q3']).toBe(142.997);
    expect(Object.keys(q)[0]).toBe('1947Q1');
    expect(Object.keys(q).at(-1)).toBe('2026Q3');
  });

  it('says which series it read', async () => {
    const parsed = parseDeflatorSheet(await realRows());
    expect(parsed.seriesId).toBe('A829RD');
    expect(parsed.lineLabel.trim()).toBe('State and local');
  });

  it('refuses a sheet whose line 26 moved', async () => {
    const rows = (await realRows()).map((r) => [...r]);
    const at = rows.findIndex((r) => r[0] === '26');
    rows[at]![1] = 'Federal';
    expect(() => parseDeflatorSheet(rows)).toThrow(new RegExp(SHEET_NAME));
  });
});

describe('parseReleased', () => {
  it('reads the "Data published" line as an ISO date', () => {
    expect(parseReleased(tinySheet())).toBe('2026-11-25');
  });

  it('refuses a sheet with no publication date', () => {
    const rows = tinySheet();
    rows[4] = ['Published sometime'];
    expect(() => parseReleased(rows)).toThrow(new RegExp(SHEET_NAME));
  });

  it('refuses an impossible date', () => {
    const rows = tinySheet();
    rows[4] = ['Data published February 31, 2026'];
    expect(() => parseReleased(rows)).toThrow(/February 31, 2026/);
  });
});
