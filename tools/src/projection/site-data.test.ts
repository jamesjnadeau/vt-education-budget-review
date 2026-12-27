import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import { PATHS } from '../paths.ts';
import { buildTownProjectionsData, buildTownProjectionsFromFiles } from './site-data.ts';

type Inputs = Parameters<typeof buildTownProjectionsData>[0];
const read = (...path: string[]): unknown => parseYaml(readFileSync(join(...path), 'utf8'));
const growth = (mid: number) => ({ 2034: { mid, low_births: mid - 0.02, high_births: mid + 0.02 } });

const synthetic = (over: Partial<Inputs> = {}): Inputs => ({
  projections: {
    start: { fiscal_year: 2028, status: 'preliminary' },
    years: [2034],
    units: [
      { towns: ['town/a'], growth: growth(0.9) },
      { towns: ['town/b'], growth: growth(1.1) },
    ],
    ranges: [{ below: 100, by_years_ahead: [0.1] }],
    not_projected: [{ town: 'town/c' }],
  },
  fy2025: { districts: [{ entity: 'ud/ab', lt_adm: 160 }] },
  fy2026: { districts: [{ entity: 'ud/ab', rows: [{ town_entity: 'town/a', lt_adm: 100 }, { town_entity: 'town/b', lt_adm: 50 }] }] },
  fy2027: { districts: [{ entity: 'ud/ab', two_year_adm: 155 }] },
  ...over,
});
const oneRow = (town: string | null, lt_adm: number): Partial<Inputs> => ({
  fy2026: { districts: [{ entity: 'ud/ab', rows: [{ town_entity: 'town/a', lt_adm: 100 }, { town_entity: town, lt_adm }] }] },
});

describe('buildTownProjectionsData', () => {
  it('adds up each town’s FY2026 students times its growth', () => {
    const d = buildTownProjectionsData(synthetic()).districts['ud/ab'];
    expect(d?.students['2034']?.mid).toBeCloseTo(145, 6);
    expect(d?.students['2034']?.low).toBeCloseTo(142, 6);
    expect(d?.students['2034']?.high).toBeCloseTo(148, 6);
    expect(d?.base).toEqual({ '2025': 160, '2026': 150, '2027': 155 });
  });

  it('leaves out a district with students in a town we do not project', () => {
    expect(buildTownProjectionsData(synthetic(oneRow('town/c', 1))).districts).toEqual({});
  });

  it('keeps a district whose unprojected town has no students', () => {
    expect(buildTownProjectionsData(synthetic(oneRow('town/c', 0))).districts['ud/ab']?.students['2034']?.mid).toBeCloseTo(90, 6);
  });

  it('gives no base for a year whose count AOE withheld or did not list', () => {
    const hidden = buildTownProjectionsData(synthetic({ fy2025: { districts: [] }, fy2027: { districts: [{ entity: 'ud/ab', two_year_adm: { suppressed: true } }] } }));
    expect(hidden.districts['ud/ab']?.base).toEqual({ '2025': null, '2026': 150, '2027': null });
  });

  it('stops on a town the projection has never heard of', () => {
    expect(() => buildTownProjectionsData(synthetic(oneRow('town/new', 5)))).toThrow(/town\/new/);
  });
});

describe('on the real files', () => {
  const data = buildTownProjectionsFromFiles();

  it('covers every FY2026 district but Ferdinand', () => {
    const fy2026 = read(PATHS.warehouse, 'aoe-weighting', 'fy2026.yaml') as { districts: Array<{ entity: string }> };
    const missing = fy2026.districts.map((d) => d.entity).filter((slug) => !(slug in data.districts));
    expect(missing).toEqual(['town/ferdinand']);
  });

  it('adds up to the statewide projection', () => {
    const total = Object.values(data.districts).reduce((n, d) => n + (d.students['2034']?.mid ?? 0), 0);
    expect(Math.abs(total - 71351)).toBeLessThan(5);
  });

  it('carries the years, the start and the ranges as published', () => {
    expect(data.years).toEqual([2029, 2030, 2031, 2032, 2033, 2034]);
    expect(data.start).toEqual({ fiscal_year: 2028, status: 'preliminary' });
    expect(data.ranges.map((r) => r.below)).toEqual([100, 300, 1000, null]);
    expect(data.ranges.every((r) => r.by_years_ahead.length === 6)).toBe(true);
  });
});
