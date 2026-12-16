import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { fiscalYearIndex, latestFullFiscalYear } from './deflator.ts';
import { exampleDeflator, exampleFoundationParameters } from './foundation-example.ts';
import { loadParameterFile } from './parameters/index.ts';

const FOUNDATION_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'parameters',
  'fy2030-foundation.yaml',
);

describe('the foundation parameter file and the synthetic example set', () => {
  const real = loadParameterFile(FOUNDATION_FILE);
  const example = exampleFoundationParameters();

  it('give the same key sets', () => {
    expect([...example.parameters.keys()].sort()).toEqual([...real.parameters.keys()].sort());
    expect(real.parameters.size).toBe(21);
  });

  it('keep every key under the foundation_formula. prefix', () => {
    for (const key of real.parameters.keys()) expect(key.startsWith('foundation_formula.'), key).toBe(true);
  });

  it('mark every example parameter SYNTHETIC and verified, in fiscal year 2030', () => {
    expect(example.fiscal_year).toBe(2030);
    for (const p of example.parameters.values()) {
      expect(p.citation.verified, p.key).toBe(true);
      expect(p.citation.statute, p.key).toContain('SYNTHETIC');
    }
  });

  it('leave every real parameter unverified, unsigned, contingent and law', () => {
    for (const p of real.parameters.values()) {
      expect(p.citation.verified, p.key).toBe(false);
      expect(p.citation.verified_by, p.key).toBeNull();
      expect(p.citation.verified_date, p.key).toBeNull();
      expect(p.contingent, p.key).toBe(true);
      expect(p.is_law, p.key).toBe(true);
      expect(p.citation.quote, p.key).toBeTruthy();
    }
    expect(real.status).toBe('draft');
  });

  it('give the real and the example sets the same unit for every key', () => {
    for (const [key, p] of real.parameters) expect(example.parameters.get(key)?.unit, key).toBe(p.unit);
  });

  it('copy every real quote word for word from a statute snapshot or the Act 170 text', () => {
    const root = join(dirname(FOUNDATION_FILE), '..', '..');
    const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
    // The Act's text file prints a page footer in the middle of Sec. 81; the quote omits it.
    const footer = /VT LEG #\d+ v\.\d+\s+No\. 170\s+Page \d+ of \d+\s+2026/g;
    const sources = [
      'model/statute/2026-12-16/16-vsa-4001.txt',
      'model/statute/2026-12-16/16-vsa-4011.txt',
      'model/statute/2026-11-29/16-vsa-4010.txt',
      'intake/vt-legislature/2026-acts/ACT170 As Enacted.txt',
    ].map((f) => flat(flat(readFileSync(join(root, f), 'utf8')).replace(footer, ' ')));
    for (const p of real.parameters.values()) {
      const quote = flat(p.citation.quote ?? '');
      expect(quote.length, p.key).toBeGreaterThan(40);
      expect(
        sources.some((text) => text.includes(quote)),
        `${p.key}: quote not found word for word`,
      ).toBe(true);
    }
  });

  it('carry the pinned synthetic values', () => {
    const v = (key: string) => example.parameters.get(key)?.value;
    expect(v('foundation_formula.base_amount')).toBe(10000);
    expect(v('foundation_formula.weights.prekindergarten')).toBe(-0.5);
    expect(v('foundation_formula.weights.poverty_185_fpl')).toBe(1);
    expect(v('foundation_formula.weights.english_learner.level_5_6')).toBe(0.1);
    for (const fy of [2030, 2031, 2032, 2033, 2034]) {
      expect(v(`foundation_formula.supplemental_cap_share.fy${fy}`), String(fy)).toBe(0.1);
    }
    expect([2030, 2031, 2032, 2033].map((fy) => v(`foundation_formula.phase_in.share.fy${fy}`))).toEqual([
      0.8, 0.6, 0.4, 0.2,
    ]);
    expect(example.parameters.has('foundation_formula.phase_in.share.fy2034')).toBe(false);
  });

  it('carry the statutory values in the real file', () => {
    const v = (key: string) => real.parameters.get(key)?.value;
    expect(v('foundation_formula.base_amount')).toBe(15033);
    expect(v('foundation_formula.categorical_base_amount')).toBe(6800);
    expect(v('foundation_formula.weights.prekindergarten')).toBe(-0.54);
    expect(v('foundation_formula.weights.poverty_185_fpl')).toBe(1.02);
    expect(v('foundation_formula.weights.english_learner.level_1')).toBe(2.11);
    expect(v('foundation_formula.weights.english_learner.level_2_3')).toBe(1.41);
    expect(v('foundation_formula.weights.english_learner.level_4')).toBe(1.2);
    expect(v('foundation_formula.weights.english_learner.level_5_6')).toBe(0.12);
    expect(v('foundation_formula.weights.english_learner.newcomer_slife')).toBe(0.42);
    expect(v('foundation_formula.weights.special_education.category_a')).toBe(0.79);
    expect(v('foundation_formula.weights.special_education.category_b')).toBe(1.89);
    expect(v('foundation_formula.weights.special_education.category_c')).toBe(2.49);
    expect([2030, 2031, 2032, 2033, 2034].map((fy) => v(`foundation_formula.supplemental_cap_share.fy${fy}`))).toEqual([
      0.1, 0.1, 0.1, 0.1, 0.1,
    ]);
    expect([2030, 2031, 2032, 2033].map((fy) => v(`foundation_formula.phase_in.share.fy${fy}`))).toEqual([
      0.8, 0.6, 0.4, 0.2,
    ]);
  });
});

describe('exampleDeflator', () => {
  const series = exampleDeflator();

  it('has FY2025 at 100 and FY2026 at 110', () => {
    expect(fiscalYearIndex(series, 2025)).toBe(100);
    expect(fiscalYearIndex(series, 2026)).toBe(110);
  });

  it('has no complete FY2027, and FY2026 is the latest full year', () => {
    expect(fiscalYearIndex(series, 2027)).toBeNull();
    expect(latestFullFiscalYear(series)).toBe(2026);
    expect(series.quarters['2026Q3']).toBe(120);
  });

  it('says it is synthetic, so no one mistakes it for the BEA series', () => {
    expect(series.source).toContain('SYNTHETIC');
    expect(series.series.name).toContain('SYNTHETIC');
  });
});
