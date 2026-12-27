import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import { PATHS } from '../../paths.ts';
import type { StaffFteRecord } from './record.ts';

function load(year: number): StaffFteRecord {
  return parseYaml(readFileSync(join(PATHS.warehouse, 'aoe-staff-fte', `fy${year}.yaml`), 'utf8')) as StaffFteRecord;
}

function fte(r: StaffFteRecord, pick: (c: { subclass: string; category: string }) => boolean): number {
  let n = 0;
  for (const o of r.orgs) for (const x of o.lines) if (pick(x)) n += x.staff_fte;
  return Math.round(n * 100) / 100;
}

describe('imported staff FTE records', () => {
  it('has one record per school year, 2020 to 2026, whose lines add up to their statewide totals', { timeout: 60_000 }, () => {
    for (const y of [2020, 2021, 2022, 2023, 2024, 2025, 2026]) {
      const r = load(y);
      expect(r.fiscal_year).toBe(y);
      expect(r.statewide.lines).toBe(r.orgs.reduce((n, o) => n + o.lines.length, 0));
      expect(r.statewide.orgs).toBe(r.orgs.length);
      expect(fte(r, () => true)).toBeCloseTo(r.statewide.staff_fte, 1);
    }
  });

  it('FY2025 teachers and guidance counselors equal the federal CCD 2024-25 LEA staff counts', { timeout: 30_000 }, () => {
    // CCD ccd_lea_059_2425, "Derived - Major Staffing Category": Teachers 7,881.7; Guidance Counselors 472.0.
    const r = load(2025);
    expect(fte(r, (x) => x.subclass === 'Teacher')).toBeCloseTo(7881.7, 1);
    expect(fte(r, (x) => x.category.includes('Guidance'))).toBeCloseTo(472.0, 1);
  });

  it('pins FY2026', { timeout: 30_000 }, () => {
    const r = load(2026);
    expect(r.statewide).toMatchObject({ lines: 6551, orgs: 363, total_fte: 19225.35, staff_fte: 18673.61 });
    expect(r.unresolved_orgs).toHaveLength(9);
  });
});
