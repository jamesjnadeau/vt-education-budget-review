import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { readXlsxRows } from './xlsx-rows.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const file = readFileSync(join(here, 'fixtures', 'mini-qcew.xlsx'));

describe('readXlsxRows', () => {
  it('reads shared strings, numbers, inline strings and empty cells by column letter', () => {
    expect(readXlsxRows(file)).toEqual([
      ['area', 'yr', 'establishment', 'note'],
      ['Plymouth town', 2010, null, '(D)'],
      ['Mount Holly & co', 1234.5, null, 'x'],
    ]);
  });

  it('refuses a workbook with two sheets unless a sheet is named', () => {
    const two = readFileSync(join(here, 'fixtures', 'mini-two-sheets.xlsx'));
    expect(() => readXlsxRows(two)).toThrow(/single-sheet/);
  });

  it('reads the named sheet of a two-sheet workbook and nothing else', () => {
    const two = readFileSync(join(here, 'fixtures', 'mini-two-sheets.xlsx'));
    expect(readXlsxRows(two, { sheet: 'Business Details' })).toEqual([
      ['FileNo', 'BusinessName'],
      [123, 'A & B Farm'],
    ]);
    expect(readXlsxRows(two, { sheet: 'Principal List' })).toEqual([['Name'], ['Some Person']]);
  });

  it('names the sheets that exist when the requested one is missing', () => {
    const two = readFileSync(join(here, 'fixtures', 'mini-two-sheets.xlsx'));
    expect(() => readXlsxRows(two, { sheet: 'Nope' })).toThrow(/Business Details.*Principal List/);
  });

  it('refuses bytes that are not a workbook', () => {
    expect(() => readXlsxRows(Buffer.from('nope'))).toThrow();
  });
});
