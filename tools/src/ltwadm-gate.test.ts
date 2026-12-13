import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createContext, parseParameterSet, weightedMembershipFromComponents } from '@vt-budget/model';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { loadWeighting, publishedComponents } from './aoe/weighting/record.ts';
import { PATHS } from './paths.ts';
import { gateDistrict } from './ltwadm-correction.ts';

const w26 = loadWeighting(2026);
const w25 = loadWeighting(2025);
const ctx = createContext(
  parseParameterSet(parseYaml(readFileSync(join(PATHS.parameters, 'fy2026.yaml'), 'utf8'))),
);
const r2 = (n: number) => Math.round(n * 100) / 100;

const value = (d: (typeof w26.districts)[number], method: 'single_year' | 'two_year'): number => {
  const v = weightedMembershipFromComponents(ctx, publishedComponents(d, w25), method).total.value;
  if (v === null) throw new Error(`${d.entity} ${method} has no value`);
  return v;
};

describe('FY26 reproduction gate', () => {
  it('rebuilds AOE\'s published LTWADM for all 122 districts within 0.01', () => {
    expect(w26.districts).toHaveLength(122);
    for (const d of w26.districts) {
      const g = gateDistrict(publishedComponents(d, w25), d.ltwadm_published);
      expect(g.gate, `${d.entity} gap ${g.gap}`).toBe('match');
    }
    expect(Math.max(...w26.districts.map((d) => Math.abs(value(d, 'single_year') - d.ltwadm_published)))).toBeLessThanOrEqual(0.01);
  });

  it('statewide single-year total is 142564.12', () => {
    const sum = r2(w26.districts.reduce((a, d) => a + value(d, 'single_year'), 0));
    expect(sum).toBe(142564.12);
  });

  it('statewide two-year total is the exact sum of the district values, 142231.59 ± 0.02', () => {
    const per = w26.districts.map((d) => value(d, 'two_year'));
    const sum = r2(per.reduce((a, b) => a + b, 0));
    const again = r2(
      w26.districts.reduce(
        (a, d) => a + (weightedMembershipFromComponents(ctx, publishedComponents(d, w25), 'two_year').total.value ?? NaN),
        0,
      ),
    );
    expect(sum).toBe(again);
    expect(Math.abs(sum - 142231.59)).toBeLessThanOrEqual(0.02);
  });

  it('flags a district whose component is perturbed by 0.5', () => {
    const d = w26.districts[0]!;
    const c = publishedComponents(d, w25);
    const bad = { ...c, rows: c.rows.map((r, i) => (i === 0 ? { ...r, grade_weighted: r.grade_weighted + 0.5 } : r)) };
    const g = gateDistrict(bad, d.ltwadm_published);
    expect(g.gate).toBe('mismatch');
    expect(g.gap).toBeCloseTo(0.5, 2);
  });
});
