import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import { buildAir } from './air-formula.ts';
import { createContext, input } from './node.ts';
import { signedAirCopy } from './testing/air-fixtures.ts';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'goldens', 'air');

interface Fixture {
  kind: 'reproduction' | 'hand_worked';
  source: { publisher: string; document: string; retrieved: string };
  inputs: {
    long_term_membership: number;
    su_long_term_membership: number;
    economic_disadvantage: number;
    english_learners: number;
    prekindergarten: number;
    grades_6_8: number;
    grades_9_12: number;
    school_scale_count: number;
    su_scale_count: number;
    sped: [number, number, number, number];
    cte_standard: number;
    cte_high: number;
    price_ratio: number;
  };
  weight_overrides: Record<string, number>;
  expected: { total_funding: number; weight_based_funding: number; tolerance: number };
}

const files = readdirSync(DIR).filter((f) => f.endsWith('.yaml'));

describe('AIR fixtures', () => {
  it('has the two fixtures', () => {
    expect(files.sort()).toEqual(['exhibit-11.yaml', 'exhibit-3-hand-worked.yaml']);
  });

  for (const file of files) {
    const fx = parseYaml(readFileSync(join(DIR, file), 'utf8')) as Fixture;
    describe(file, () => {
      it('cites its source', () => {
        expect(fx.source.publisher).toBeTruthy();
        expect(fx.source.document).toBeTruthy();
        expect(fx.source.retrieved).toBeTruthy();
      });

      it(fx.kind === 'reproduction' ? "reproduces the report's printed total" : 'matches the hand-worked total (not a published figure)', () => {
        const ctx = createContext(signedAirCopy(fx.weight_overrides));
        const n = (label: string, v: number) => input(ctx, label, v, 'pupils');
        const i = fx.inputs;
        const r = buildAir(ctx, {
          longTermMembership: n('Long-term membership', i.long_term_membership),
          economicDisadvantage: n('Economically disadvantaged', i.economic_disadvantage),
          englishLearners: n('English learners', i.english_learners),
          prekindergarten: n('Prekindergarten', i.prekindergarten),
          grades6to8: n('Grades 6-8', i.grades_6_8),
          grades9to12: n('Grades 9-12', i.grades_9_12),
          schoolScaleCount: n('School scale', i.school_scale_count),
          suScaleCount: n('SU scale', i.su_scale_count),
          typed: { sped: i.sped, cteStandard: i.cte_standard, cteHigh: i.cte_high },
          priceRatio: input(ctx, 'Price change', i.price_ratio, 'ratio'),
        });
        const total = r.payment.value as number;
        expect(Math.abs(total - fx.expected.total_funding)).toBeLessThanOrEqual(fx.expected.tolerance);
        const weightBased = total - 12988 * i.long_term_membership;
        expect(Math.abs(weightBased - fx.expected.weight_based_funding)).toBeLessThanOrEqual(fx.expected.tolerance);
      });

      it('has an SU count that gives the example\'s 40 = 150 x district / SU', () => {
        const i = fx.inputs;
        expect((150 * i.long_term_membership) / i.su_long_term_membership).toBe(i.su_scale_count);
      });
    });
  }
});
