import { describe, expect, it } from 'vitest';

import { exampleDeflator, exampleFoundationParameters } from './foundation-example.ts';
import { buildFoundation, FOUNDATION_YEARS, type FoundationInputs, type FoundationYear } from './foundation-payment.ts';
import { createContext, input, walk } from './node.ts';
import { mergeParameterSets } from './parameters/merge.ts';
import { tagOf } from './tags.ts';
import { syntheticParameters } from './testing/synthetic.ts';

/** The snapshot test's example: 1,000 students, 1,177 weighted, base 11,000, FY2025 spending 13,200,000 today. */
const FACTOR: Record<FoundationYear, number> = { 2030: 0.95, 2031: 0.94, 2032: 0.93, 2033: 0.92, 2034: 0.9 };

function build(studentFactor?: Record<FoundationYear, number>, over: Partial<Record<'ltm' | 'spending', number>> = {}) {
  const ctx = createContext(mergeParameterSets(syntheticParameters(), exampleFoundationParameters()));
  const pupils = (label: string, n: number) => input(ctx, label, n, 'pupils');
  const inputs: FoundationInputs = {
    longTermMembership: pupils('Long-term membership', over.ltm ?? 1000),
    prekindergartenMembership: pupils('Prekindergarten membership', 50),
    povertyCount: pupils('Poverty count', 200),
    englishLearnerCount: pupils('English learners', 20),
    spending: input(ctx, 'Education spending', over.spending ?? 14_000_000, 'usd'),
    claDivisor: input(ctx, 'Divisor', 0.9, 'ratio'),
    currentEqualizedRate: input(ctx, 'Equalized homestead rate', 1.2, 'rate_per_100'),
    currentBilledRate: input(ctx, 'Billed homestead rate', 1.3333, 'rate_per_100'),
    boxes: { fy2025Spending: 12_000_000, statewideRate: 1.0, supplementalYield: 10_000 },
    series: exampleDeflator(),
    ...(studentFactor === undefined ? {} : { studentFactor }),
  };
  return { ctx, r: buildFoundation(ctx, inputs) };
}

describe('buildFoundation on projected students', () => {
  const { ctx, r } = build(FACTOR);

  it('scales each year’s students, weighted students and formula payment', () => {
    expect(r.years[2034].longTermMembership.value).toBeCloseTo(900, 9);
    expect(r.years[2034].weightedMembership.value).toBeCloseTo(1059.3, 9);
    expect(r.years[2030].formulaPayment.value).toBeCloseTo(12_299_650, 2);
    expect(r.formulaPayment.value).toBe(r.years[2034].formulaPayment.value);
    expect(r.weightedMembership.value).toBe(r.years[2034].weightedMembership.value);
  });

  it('measures the gap from FY2030’s payment in every year of the move (Act 170 Sec. 80)', () => {
    expect(r.gap.value).toBeCloseTo(900_350, 2);
    expect(r.years[2030].payment.value).toBeCloseTo(13_019_930, 2);
    expect(r.years[2031].payment.value).toBeCloseTo(12_710_390, 2);
    expect(r.years[2034].payment.value).toBeCloseTo(11_652_300, 2);
  });

  it('sets the limit, and spending per student, on that year’s students', () => {
    expect(r.years[2034].cap.value).toBeCloseTo(990_000, 2);
    // $14.0M against an $11.65M payment is over the limit, so extra spending is the limit: 1,100 for each student.
    expect(r.years[2034].overCap).toBe(true);
    const under = build(FACTOR, { spending: 11_832_300 }).r.years[2034];
    expect(under.supplemental.value).toBeCloseTo(180_000, 2);
    // 180,000 / 900 students / 10,000 yield / 0.9 divisor
    expect(under.extraPartBilled.value).toBeCloseTo(0.0222222, 6);
  });

  it('says every figure built on it is an estimate, never that it is unverified', () => {
    expect(r.years[2034].payment.status).toBe('estimated');
    expect(r.years[2034].payment.blockers.some((b) => b.kind === 'estimated_input' && /our projection/.test(b.detail))).toBe(true);
    for (const y of FOUNDATION_YEARS) for (const root of r.rootsFor(y)) walk(root, (n) => expect(n.status).not.toBe('unverified'));
  });

  it('gives no two figures in a year’s math the same name', () => {
    for (const y of FOUNDATION_YEARS) {
      const seen = new Map<string, string>();
      for (const root of r.rootsFor(y)) {
        walk(root, (n) => {
          const key = tagOf(ctx, n)?.key;
          if (key === undefined) return;
          expect(seen.get(key) ?? n.id, `${y}: ${key}`).toBe(n.id);
          seen.set(key, n.id);
        });
      }
      expect(seen.has('compare.projected_students'), String(y)).toBe(true);
      expect(seen.has('compare.formula_payment_2030'), String(y)).toBe(y >= 2031 && y <= 2033);
    }
  });

  it('gives today’s figures, to the cent, when students do not change', () => {
    const same = build({ 2030: 1, 2031: 1, 2032: 1, 2033: 1, 2034: 1 }).r;
    const today = build().r;
    for (const y of FOUNDATION_YEARS) {
      expect(same.years[y].payment.value).toBeCloseTo(today.years[y].payment.value as number, 2);
      expect(same.years[y].billedRate.value).toBeCloseTo(today.years[y].billedRate.value as number, 9);
    }
  });
});

describe('buildFoundation with no projection', () => {
  it('shares one set of student figures across the years, as before', () => {
    const { r } = build();
    for (const y of FOUNDATION_YEARS) {
      expect(r.years[y].weightedMembership).toBe(r.weightedMembership);
      expect(r.years[y].formulaPayment).toBe(r.formulaPayment);
    }
  });
});
