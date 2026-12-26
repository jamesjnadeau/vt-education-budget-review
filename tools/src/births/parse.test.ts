import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseBirthReport, townTablePages, type BirthReport } from './parse.ts';

// Cuts of the Health Department's own tables (pdftotext -layout). The one-county cuts are parsed
// with `counties: 1`; a whole report must carry all 14.
const fixture = (name: string): string =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', `${name}.txt`), 'utf8');
const one = (name: string): BirthReport => parseBirthReport(fixture(name), { counties: 1 });
const births = (r: BirthReport, name: string): number | undefined => r.towns.find((t) => t.name === name)?.births;

describe('parseBirthReport', () => {
  it('reads resident births, not population or births that happened there', () => {
    const r = one('addison-2024');
    expect(births(r, 'ADDISON')).toBe(6);
    expect(births(r, 'MIDDLEBURY')).toBe(42);
    expect(r.counties).toEqual({ ADDISON: 244 });
    expect(r.towns.every((t) => t.county === 'ADDISON')).toBe(true);
  });

  it('reads a footnoted name, with or without a population beside it', () => {
    const r = one('chittenden-2022');
    expect(births(r, 'ESSEX')).toBe(131);
    expect(births(r, 'ESSEX JUNCTION')).toBe(66);
    expect(births(r, 'ST. GEORGE')).toBe(9);
  });

  it('reads a row with a stray page number at its end', () => {
    expect(births(one('chittenden-2023'), 'WILLISTON')).toBe(72);
  });

  it('stops at the end of the town table, before the county tables that follow it', () => {
    const r = one('windsor-2015');
    expect(births(r, 'WINDSOR')).toBe(45);
    expect(r.towns).toHaveLength(24);
    expect(r.counties).toEqual({ WINDSOR: 448 });
  });

  it('keeps births with no known town apart from the towns, and counts them in the county', () => {
    const text = fixture('windsor-2015')
      .replace(/(WINDSOR COUNTY\s+55737\s+)448/, '$1450')
      .replace(/^(\s+WOODSTOCK.*)$/m, '$1\n     UNKNOWN                             2           0           0            0              0            0           0');
    const r = parseBirthReport(text, { counties: 1 });
    expect(r.unplaced).toEqual({ WINDSOR: 2 });
    expect(r.towns).toHaveLength(24);
  });

  it('throws when the towns do not add up to the county', () => {
    const wrong = fixture('addison-2024').replace(/(Bridport\s+1,247\s+)6/, '$17');
    expect(() => parseBirthReport(wrong, { counties: 1 })).toThrow(/ADDISON.*244.*245/);
  });

  it('throws when a county is missing', () => {
    expect(() => parseBirthReport(fixture('addison-2024'))).toThrow(/1 of 14 counties/);
  });
});

describe('townTablePages', () => {
  it('keeps only the pages that hold the town table, and says which', () => {
    const text = `cover\f${fixture('addison-2024')}\fnotes`;
    const cut = townTablePages(text);
    expect(cut.firstPage).toBe(2);
    expect(cut.text).toContain('Bridport');
    expect(cut.text).not.toContain('cover');
  });
});
