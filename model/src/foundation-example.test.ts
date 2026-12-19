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

  it('have every real parameter signed by the owner (2026-12-17; the four phase-in shares re-signed 2026-12-19), contingent and law', () => {
    // The same 21 keys as the SYNTHETIC example set (the first test pins that).
    expect([...real.parameters.keys()].sort()).toEqual([...example.parameters.keys()].sort());
    expect(real.parameters.size).toBe(21);
    for (const p of real.parameters.values()) {
      expect(p.citation.verified, p.key).toBe(true);
      expect(p.citation.verified_by, p.key).toBe('James Nadeau');
      // Re-signed when the Sec. 82(a) quote was added (owner readings S1-S4 and B).
      const signed = p.key.startsWith('foundation_formula.phase_in.share.') ? '2026-12-19' : '2026-12-17';
      expect(p.citation.verified_date, p.key).toBe(signed);
      expect(p.contingent, p.key).toBe(true);
      expect(p.is_law, p.key).toBe(true);
      expect(p.citation.quote, p.key).toBeTruthy();
    }
    expect(real.status).toBe('draft');
  });

  it('give the real and the example sets the same unit for every key', () => {
    for (const [key, p] of real.parameters) expect(example.parameters.get(key)?.unit, key).toBe(p.unit);
  });

  it('copy every real quote word for word from the source it cites, and the quote states the key\'s own figure', () => {
    const root = join(dirname(FOUNDATION_FILE), '..', '..');
    const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
    // The Act's text file prints a page footer in the middle of Sec. 81; the quote omits it.
    const footer = /VT LEG #\d+ v\.\d+\s+No\. 170\s+Page \d+ of \d+\s+2026/g;
    const text = (file: string) => flat(flat(readFileSync(join(root, file), 'utf8')).replace(footer, ' '));
    const S4001 = 'model/statute/2026-12-16/16-vsa-4001.txt';
    const S4011 = 'model/statute/2026-12-16/16-vsa-4011.txt';
    const S4010 = 'model/statute/2026-11-29/16-vsa-4010.txt';
    const ACT = 'intake/vt-legislature/2026-acts/ACT170 As Enacted.txt';
    // Each key's source file and the words in its quote that carry its own figure.
    const expected: Record<string, readonly [string, string]> = {
      'foundation_formula.base_amount': [S4001, '$15,033.00'],
      'foundation_formula.categorical_base_amount': [S4011, '$6,800.00'],
      'foundation_formula.weights.prekindergarten': [S4010, 'negative 0.54'],
      'foundation_formula.weights.poverty_185_fpl': [S4010, 'amount of 1.02'],
      'foundation_formula.weights.english_learner.level_1': [S4010, '2.11, if assessed as Level 1'],
      'foundation_formula.weights.english_learner.level_2_3': [S4010, '1.41, if assessed as Level 2 or 3'],
      'foundation_formula.weights.english_learner.level_4': [S4010, '1.20, if assessed as Level 4'],
      'foundation_formula.weights.english_learner.level_5_6': [S4010, '0.12, if assessed as Level 5 or 6'],
      'foundation_formula.weights.english_learner.newcomer_slife': [S4010, 'amount of 0.42'],
      'foundation_formula.weights.special_education.category_a': [S4010, '0.79, if the disability is identified as Category A'],
      'foundation_formula.weights.special_education.category_b': [S4010, '1.89, if the disability is identified as Category B'],
      'foundation_formula.weights.special_education.category_c': [S4010, '2.49, if the disability is identified as Category C'],
      ...Object.fromEntries(
        [2030, 2031, 2032, 2033, 2034].map((fy) => [
          `foundation_formula.supplemental_cap_share.fy${fy}`,
          [ACT, 'in fiscal years 2030–2034, 10 percent'] as const,
        ]),
      ),
      'foundation_formula.phase_in.share.fy2030': [ACT, 'in fiscal year 2030, the transition gap multiplied by 0.80'],
      'foundation_formula.phase_in.share.fy2031': [ACT, 'in fiscal year 2031, the transition gap multiplied by 0.60'],
      'foundation_formula.phase_in.share.fy2032': [ACT, 'in fiscal year 2032, the transition gap multiplied by 0.40'],
      'foundation_formula.phase_in.share.fy2033': [ACT, 'in fiscal year 2033, the transition gap multiplied by 0.20'],
    };
    expect(Object.keys(expected).sort()).toEqual([...real.parameters.keys()].sort());
    for (const p of real.parameters.values()) {
      const [file, needle] = expected[p.key]!;
      const quote = flat(p.citation.quote ?? '');
      expect(quote.length, p.key).toBeGreaterThan(40);
      // The four phase-in shares quote Sec. 80(a) and then Sec. 82(a) (owner reading B,
      // 2026-12-19, docs/foundation-transition-review-worksheet.md). The two passages are
      // not next to each other in the Act, so each must appear word for word on its own.
      const isPhaseIn = p.key.startsWith('foundation_formula.phase_in.share.');
      const passages = isPhaseIn ? quote.split(/ (?=Sec\. 82\. )/) : [quote];
      if (isPhaseIn) {
        expect(passages, `${p.key}: expected Sec. 80(a) then Sec. 82(a)`).toHaveLength(2);
        expect(passages[1]!.startsWith('Sec. 82. HOMESTEAD PROPERTY TAX RATE'), p.key).toBe(true);
        expect(p.citation.statute, p.key).toMatch(/Secs\. 80\(a\)\(\d\) and 82\(a\)\(\d\)$/);
      }
      for (const passage of passages) {
        expect(text(file).includes(passage), `${p.key}: quote not found word for word in ${file}`).toBe(true);
      }
      expect(quote.includes(needle), `${p.key}: quote does not contain "${needle}"`).toBe(true);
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
