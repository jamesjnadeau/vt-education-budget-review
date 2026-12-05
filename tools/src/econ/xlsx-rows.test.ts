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

  it('refuses bytes that are not a workbook', () => {
    expect(() => readXlsxRows(Buffer.from('nope'))).toThrow();
  });
});
