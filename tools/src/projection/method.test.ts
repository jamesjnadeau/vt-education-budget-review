import { describe, expect, it } from 'vitest';

import { loadProjectionInputs, type GradeGroup, type ProjectionInputs } from './inputs.ts';
import { SHIPPED_METHOD, gradeRatios, project, type UnitProjection } from './method.ts';

const inputs = loadProjectionInputs();
const YEARS = [2029, 2030, 2031, 2032, 2033, 2034];
const run = (birthCase: number) =>
  project(inputs, {
    start: inputs.calculators.get(2028) as ReadonlyMap<string, readonly GradeGroup[]>,
    startYear: 2028,
    lastSchoolYear: 2026,
    targets: YEARS,
    birthCase,
    basis: 'fiscal',
  });
const round = (n: number, places: number): number => Number(n.toFixed(places));
const stateTotal = (out: ReturnType<typeof run>, year: number, method: keyof UnitProjection): number =>
  round([...(out.get(year) as ReadonlyMap<string, UnitProjection>).values()].reduce((n, u) => n + u[method], 0), 1);

describe('gradeRatios', () => {
  it('uses the last five years, and holds grade 9 at 1 because academies are not in the file', () => {
    const r = gradeRatios(inputs, 2026);
    expect(r.get(1)).toBeCloseTo(1.0076, 4);
    expect(r.get(7)).toBeCloseTo(0.9791, 4);
    expect(r.get(9)).toBe(1);
    expect(r.get(12)).toBeCloseTo(0.9237, 4);
  });

  it('leaves the doubled schools out of both sides of a pair that touches 2017-18', () => {
    const cell = (year: number, grade: number): number => (inputs.stateGradesClean.get(year) as readonly number[])[grade] as number;
    const raw = (year: number, grade: number): number => (inputs.stateGrades.get(year) as readonly number[])[grade] as number;
    for (const year of [2018, 2019]) {
      const r = gradeRatios(inputs, year, 1);
      expect(r.get(8)).toBeCloseTo(cell(year, 8) / cell(year - 1, 7), 9);
      expect(Math.abs((r.get(8) as number) - raw(year, 8) / raw(year - 1, 7))).toBeGreaterThan(0.01);
    }
    // The years around it use every school.
    expect(gradeRatios(inputs, 2017, 1).get(8)).toBeCloseTo(raw(2017, 8) / raw(2016, 7), 9);
  });
});

describe('project, from the FY2028 counts', () => {
  const out = run(1);
  const at = (unit: string): [number, number] => {
    const u = out.get(2034)?.get(unit) as UnitProjection;
    return [round(u.share, 2), round(u.average, 2)];
  };

  it('gives the statewide totals of the reference run, in each birth case', () => {
    expect(Object.fromEntries(YEARS.map((y) => [y, stateTotal(out, y, 'average')]))).toEqual({
      2029: 77451.3, 2030: 75912.6, 2031: 74501.3, 2032: 73158.6, 2033: 72188.5, 2034: 71351.0,
    });
    expect(stateTotal(run(0.9), 2034, 'average')).toBe(69592.3);
    expect(stateTotal(run(1.1), 2034, 'average')).toBe(73109.6);
  });

  it('gives single towns as the reference run does: [share, average]', () => {
    expect(at('burlington')).toEqual([3032.13, 3029.32]);
    expect(at('stowe')).toEqual([642.48, 622.4]);
    expect(at('essex')).toEqual([2911.86, 2890.94]);
    expect(at('bennington')).toEqual([1542.64, 1598.18]);
    expect(at('addison')).toEqual([137.28, 141.48]);
  });

  it('moves students between a county\u2019s towns, never in or out of the county', () => {
    const byCounty = (method: keyof UnitProjection): Map<string, number> => {
      const m = new Map<string, number>();
      for (const [unit, u] of out.get(2034) ?? []) {
        const c = inputs.county.get(unit) as string;
        m.set(c, (m.get(c) ?? 0) + u[method]);
      }
      return m;
    };
    for (const [c, n] of byCounty('share')) expect(byCounty('aged').get(c), c).toBeCloseTo(n, 6);
  });

  it('stays finite and at or above 0 for every place, the smallest included', () => {
    for (const year of YEARS) {
      for (const [unit, u] of out.get(year) ?? []) {
        for (const n of Object.values(u)) expect(Number.isFinite(n) && n >= 0, `${unit} ${year}`).toBe(true);
      }
    }
    expect(out.get(2034)?.get('granby')).toBeDefined();
    expect(out.get(2034)?.get('buels-gore')).toBeDefined();
  });

  it('ships the average of the two', () => {
    expect(SHIPPED_METHOD).toBe('average');
    for (const u of out.get(2031)?.values() ?? []) expect(u.average).toBeCloseTo((u.aged + u.share) / 2, 9);
  });
});

describe('project, a town with no births on file', () => {
  it('is carried by its county, not divided by 0', () => {
    const noBirths: ProjectionInputs = {
      ...inputs,
      county: new Map([['a', 'X'], ['b', 'X']]),
      births: (unit, year, birthCase) => (unit === 'a' ? 0 : unit === 'b' ? 40 : inputs.births(unit, year, birthCase)),
    };
    const group = (n: number): GradeGroup[] => [
      { grades: [-2, -1], count: n },
      { grades: [0, 1, 2, 3, 4, 5], count: 4 * n },
      { grades: [6, 7, 8], count: 0 },
      { grades: [9, 10, 11, 12], count: 0 },
    ];
    const u = project(noBirths, { start: new Map([['a', group(1)], ['b', group(50)]]), startYear: 2028, lastSchoolYear: 2026, targets: [2029, 2034], basis: 'fiscal' });
    for (const year of [2029, 2034]) {
      const a = u.get(year)?.get('a') as UnitProjection;
      expect(Number.isFinite(a.average)).toBe(true);
      expect(a.average).toBeGreaterThan(0);
    }
  });
});
