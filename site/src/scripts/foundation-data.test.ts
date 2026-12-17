/**
 * The page-weight trims for step 9: the price series cut down to the quarters the
 * foundation builder reads, and the FY2025 spending slice for the combiner's
 * districts. Synthetic records first; then the real generated files, when the
 * build has made them (they are untracked build output).
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { fiscalYearIndex, lastQuarter, latestFullFiscalYear, type DeflatorRecord } from '@vt-budget/model';

import type { PrefillSpending } from './adm-prefill.ts';
import { fy2025Slice, trimDeflator } from './foundation-data.ts';

const GENERATED = join(dirname(fileURLToPath(import.meta.url)), '..', 'generated');

/** Every quarter from 1947Q1 to `last`, each worth its position (so no two years share an index). */
function synthetic(last: string): DeflatorRecord {
  const quarters: Record<string, number> = {};
  let i = 1;
  for (let year = 1947; ; year++) {
    for (let q = 1; q <= 4; q++) {
      const key = `${year}Q${q}`;
      quarters[key] = 50 + i++ / 10;
      if (key === last) {
        return {
          series: { id: 'SYNTHETIC', table: 'SYNTHETIC', name: 'SYNTHETIC test series', base: '2017=100' },
          released: '2000-01-01',
          credit: 'SYNTHETIC test series. Not BEA data.',
          source: 'SYNTHETIC (foundation-data.test.ts)',
          quarters,
        };
      }
    }
  }
}

function readGenerated<T>(name: string): T | null {
  const file = join(GENERATED, name);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : null;
}

describe('trimDeflator', () => {
  it('keeps 2024Q3 on and drops 1947Q1 to 2024Q2', () => {
    const series = synthetic('2026Q3');
    const trimmed = trimDeflator(series, 2025);
    const keys = Object.keys(trimmed.quarters).sort();
    expect(keys[0]).toBe('2024Q3');
    expect(keys).toEqual(['2024Q3', '2024Q4', '2025Q1', '2025Q2', '2025Q3', '2025Q4', '2026Q1', '2026Q2', '2026Q3']);
    expect(trimmed.quarters['1947Q1']).toBeUndefined();
    expect(trimmed.quarters['2024Q2']).toBeUndefined();
    for (const key of keys) expect(trimmed.quarters[key]).toBe(series.quarters[key]);
  });

  it('leaves everything the price change reads unchanged: the FY2025 index, the latest full year and its index, the last quarter', () => {
    for (const last of ['2026Q2', '2026Q3', '2026Q4', '2027Q1']) {
      const series = synthetic(last);
      const trimmed = trimDeflator(series, 2025);
      expect(fiscalYearIndex(trimmed, 2025), last).toBe(fiscalYearIndex(series, 2025));
      expect(fiscalYearIndex(trimmed, 2025), last).not.toBeNull();
      const latest = latestFullFiscalYear(series);
      expect(latestFullFiscalYear(trimmed), last).toBe(latest);
      expect(fiscalYearIndex(trimmed, latest as number), last).toBe(fiscalYearIndex(series, latest as number));
      expect(lastQuarter(trimmed), last).toBe(lastQuarter(series));
    }
  });

  it('keeps the credit, the source and the series name, and does not change the record it was given', () => {
    const series = synthetic('2026Q3');
    const before = JSON.stringify(series);
    const trimmed = trimDeflator(series, 2025);
    expect({ ...trimmed, quarters: null }).toEqual({ ...series, quarters: null });
    expect(JSON.stringify(series)).toBe(before);
  });

  it('starts at the first quarter of the fiscal year it is given', () => {
    const trimmed = trimDeflator(synthetic('2026Q3'), 2026);
    expect(Object.keys(trimmed.quarters).sort()[0]).toBe('2025Q3');
    expect(fiscalYearIndex(trimmed, 2025)).toBeNull();
  });

  it('on the real series (when built): same FY2025 index, latest full year and last quarter, far fewer quarters', () => {
    const series = readGenerated<DeflatorRecord>('deflator.json');
    if (series === null) return;
    const trimmed = trimDeflator(series, 2025);
    expect(Object.keys(series.quarters)).toContain('1947Q1');
    expect(Object.keys(trimmed.quarters).sort()[0]).toBe('2024Q3');
    expect(fiscalYearIndex(trimmed, 2025)).toBe(fiscalYearIndex(series, 2025));
    expect(latestFullFiscalYear(trimmed)).toBe(latestFullFiscalYear(series));
    const latest = latestFullFiscalYear(series) as number;
    expect(fiscalYearIndex(trimmed, latest)).toBe(fiscalYearIndex(series, latest));
    expect(lastQuarter(trimmed)).toBe(lastQuarter(series));
    expect(trimmed.credit).toBe(series.credit);
  });
});

const spend = (value: number): PrefillSpending => ({ value, pupils: 100, pupil_measure: 'long_term_weighted_adm' });

describe('fy2025Slice', () => {
  const RESOLVED: Record<string, Record<string, PrefillSpending>> = {
    'ud/a': { '2024': spend(1), '2025': spend(2), '2026': spend(3) },
    'ud/b': { '2025': spend(20) },
    'ud/c': { '2026': spend(300) },
    'ud/d': { '2025': spend(4000) },
  };

  it('keeps only the listed districts, and only their FY2025 entry', () => {
    expect(fy2025Slice(RESOLVED, ['ud/a', 'ud/b'])).toEqual({
      'ud/a': { '2025': spend(2) },
      'ud/b': { '2025': spend(20) },
    });
  });

  it('leaves out a listed district with no FY2025 figure, and one not in the file', () => {
    expect(fy2025Slice(RESOLVED, ['ud/c', 'ud/nope', 'ud/d'])).toEqual({ 'ud/d': { '2025': spend(4000) } });
    expect(fy2025Slice(RESOLVED, [])).toEqual({});
  });

  it('on the real files (when built): only the combiner districts, only FY2025, figures as in the file', () => {
    const resolved = readGenerated<{ spending?: Record<string, Record<string, PrefillSpending>> }>('resolved-adm.json');
    const combiner = readGenerated<{ districts: Record<string, unknown> }>('combiner.json');
    if (resolved?.spending === undefined || combiner === null) return;
    const slugs = Object.keys(combiner.districts);
    expect(slugs).toHaveLength(131);
    const slice = fy2025Slice(resolved.spending, slugs);
    expect(Object.keys(slice).length).toBeGreaterThan(0);
    for (const [slug, years] of Object.entries(slice)) {
      expect(slugs).toContain(slug);
      expect(Object.keys(years)).toEqual(['2025']);
      expect(years['2025']).toEqual(resolved.spending[slug]?.['2025']);
    }
    for (const slug of slugs) {
      expect(slug in slice, slug).toBe(resolved.spending[slug]?.['2025'] !== undefined);
    }
  });
});
