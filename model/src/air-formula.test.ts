import { describe, expect, it } from 'vitest';

import { buildAir, type AirInputs } from './air-formula.ts';
import { createContext, input, walk } from './node.ts';
import { loadParameterFile } from './parameters/index.ts';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CalcNode, EngineContext, ParameterSet } from './types.ts';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'parameters', 'fy2030-air-recommended.yaml');

/** The real AIR file, with every citation marked signed. TEST ONLY: only the owner signs the real file. */
function signedCopy(over: Record<string, number> = {}): ParameterSet {
  const real = loadParameterFile(FILE);
  const params = new Map(real.parameters);
  for (const [k, p] of params) {
    params.set(k, {
      ...p,
      value: over[k] ?? p.value,
      citation: { ...p.citation, verified: true, verified_by: 'test', verified_date: '2026-12-21' },
    });
  }
  return { ...real, parameters: params };
}

/** Exhibit 11's own weights for the two tiers where it disagrees with Exhibit 3. */
const EXHIBIT_11_WEIGHTS = { 'air.weights.sped_low_cost': 0.71, 'air.weights.sped_medium_cost': 0.65 };

function counts(ctx: EngineContext, over: Partial<AirInputs> = {}): AirInputs {
  const n = (label: string, v: number): CalcNode => input(ctx, label, v, 'pupils');
  return {
    longTermMembership: n('Long-term membership', 400),
    economicDisadvantage: n('Economically disadvantaged', 164),
    englishLearners: n('English learners', 8.8),
    prekindergarten: n('Prekindergarten', 34.8),
    grades6to8: n('Grades 6-8', 90),
    grades9to12: n('Grades 9-12', 116.4),
    schoolScaleCount: n('School scale count', 100),
    suScaleCount: n('SU scale count', 40),
    typed: { sped: [54.8, 12, 12, 7.2], cteStandard: 5.6, cteHigh: 1.2 },
    priceRatio: input(ctx, 'Price change', 1, 'ratio'),
    ...over,
  };
}

function run(set: ParameterSet, over: (ctx: EngineContext) => Partial<AirInputs> = () => ({})) {
  const ctx = createContext(set);
  return { ctx, result: buildAir(ctx, counts(ctx, over(ctx))) };
}

describe('buildAir', () => {
  it("reproduces the report's Exhibit 11 example with Exhibit 11's own weights ($10,622,833)", () => {
    const { result } = run(signedCopy(EXHIBIT_11_WEIGHTS));
    expect(result.payment.value).toBeCloseTo(10_622_833, 0);
    expect(result.atLeast).toBe(false);
    expect(result.missing).toEqual([]);
  });

  it('is an at-least figure that names what is left out when nothing is typed', () => {
    const { result } = run(signedCopy(), () => ({ typed: { sped: [null, null, null, null], cteStandard: null, cteHigh: null } }));
    expect(result.atLeast).toBe(true);
    expect(result.missing).toEqual(['special education counts by cost tier', 'career and technical education counts']);
    // 12,988 x (400 + 0.99x164 + 1.40x8.8 - 0.54x34.8 + 0.22x90 + 0.49x116.4 + 0.58x100 + 0.43x40)
    expect(result.payment.value).toBeCloseTo(12988 * (400 + 162.36 + 12.32 - 18.792 + 19.8 + 57.036 + 58 + 17.2), 0);
  });

  it('names a school or union scale count that is not on file', () => {
    const { result } = run(signedCopy(), () => ({ schoolScaleCount: null, suScaleCount: null }));
    expect(result.missing).toEqual(['school scale (each school’s first 50 pupils)', 'supervisory union scale (first 150 pupils)']);
    expect(result.atLeast).toBe(true);
  });

  it('gives a district with no school a school-scale term of 0, not a blank', () => {
    const noSchool = run(signedCopy(), (ctx) => ({ schoolScaleCount: input(ctx, 'School scale count', 0, 'pupils') }));
    const withSchool = run(signedCopy());
    expect(noSchool.result.payment.value).not.toBeNull();
    expect(Number.isNaN(noSchool.result.payment.value as number)).toBe(false);
    expect((withSchool.result.payment.value as number) - (noSchool.result.payment.value as number)).toBeCloseTo(12988 * 0.58 * 100, 0);
  });

  it('adds a typed count at exactly weight x base, and treats a negative or non-number as blank', () => {
    const none = { sped: [null, null, null, null] as const, cteStandard: null, cteHigh: null };
    const base = run(signedCopy(), () => ({ typed: none })).result.payment.value as number;
    const typed = run(signedCopy(), () => ({ typed: { ...none, sped: [10, null, null, null] as const } })).result.payment.value as number;
    expect(typed - base).toBeCloseTo(12988 * 0.65 * 10, 4);
    const bad = run(signedCopy(), () => ({ typed: { ...none, sped: [-5, Number.NaN, null, null] as const } }));
    expect(bad.result.payment.value).toBeCloseTo(base, 6);
    expect(bad.result.missing).toContain('special education counts by cost tier');
  });

  it('shows no figure while the entries are unsigned', () => {
    const { result } = run(loadParameterFile(FILE));
    expect(result.payment.value).toBeNull();
    const kinds = new Set<string>();
    walk(result.payment, (n) => n.blockers.forEach((b) => kinds.add(b.kind)));
    expect(kinds.has('unverified_parameter')).toBe(true);
  });
});
