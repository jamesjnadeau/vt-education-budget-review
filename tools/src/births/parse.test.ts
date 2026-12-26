import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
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

describe('parseBirthReport, on a whole report', () => {
  const held = (year: number): string => readFileSync(join(PATHS.intake, 'health-vital-statistics', String(year), 'town-table.txt'), 'utf8');
  /** Rewrites the numbers of every row that has them. */
  const rewrite = (text: string, f: (numbers: string[]) => string[]): string =>
    text.replaceAll(/^(\s*[A-Za-z][^\d\n]*?\s{2,})((?:[\d,]+\s+){6,}[\d,]+)\s*$/gm, (_, name: string, numbers: string) => name + f(numbers.trim().split(/\s+/)).join('   '));

  it('accepts all 16 held reports', () => {
    for (let year = 2009; year <= 2024; year++) expect(() => parseBirthReport(held(year)), String(year)).not.toThrow();
  });

  it('refuses a report whose columns changed order, though every county still adds up', () => {
    const swapped = rewrite(held(2024), ([pop, resident, occurrence, ...rest]) => [pop, occurrence, resident, ...rest] as string[]);
    expect(() => parseBirthReport(swapped.replace('Resident Occurrence Resident', 'Occurrence Resident Resident'))).toThrow(/columns/);
    expect(() => parseBirthReport(held(2015).replace(/POPULATION +RESIDENTS +IN TOWN/, 'POPULATION   IN TOWN   RESIDENTS'))).toThrow(/columns/);
  });

  it('refuses a report with a second population column', () => {
    expect(() => parseBirthReport(rewrite(held(2024), ([pop, ...rest]) => [pop, pop, ...rest] as string[]))).toThrow(/648493 births.*648493 people/);
  });

  it('refuses a report whose counties do not add up to the State', () => {
    expect(() => parseBirthReport(held(2024).replace('5,023', '5,024'))).toThrow(/5024.*5023/);
  });

  it('counts the births with no known town in the State total', () => {
    // 2023: 5,063 in all, one with no town.
    const { counties } = parseBirthReport(held(2023));
    expect(Object.values(counties).reduce((a, b) => a + b, 0)).toBe(5062);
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
