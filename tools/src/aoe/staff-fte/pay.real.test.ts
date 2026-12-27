import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import { EXAMPLE_MSOS_ROLES, averagePay } from '@vt-budget/model';

import { PATHS } from '../../paths.ts';
import type { StaffFteRecord } from './record.ts';

function load(year: number): StaffFteRecord {
  return parseYaml(readFileSync(join(PATHS.warehouse, 'aoe-staff-fte', `fy${year}.yaml`), 'utf8')) as StaffFteRecord;
}

describe('average pay from the imported staff records', { timeout: 60_000 }, () => {
  const r25 = load(2025);
  const r26 = load(2026);

  it('pins FY2026 special education teacher pay', () => {
    const a = averagePay(r26, [106]);
    expect(a.fte).toBe(1434.35);
    expect(a.compensation_per_fte).toBe(103786.52);
  });

  it('pins the FY2025 pay of every role the example names, so a change to the import shows', () => {
    const round = (n: number) => Math.round(n);
    const got = Object.fromEntries(
      EXAMPLE_MSOS_ROLES.filter((r) => r.category_nos).map((r) => [r.role, round(averagePay(r25, r.category_nos as number[]).compensation_per_fte)]),
    );
    expect(got).toMatchInlineSnapshot(`
      {
        "General education teacher": 96818,
        "Occupational therapist (OT)": 98229,
        "Paraeducator": 42477,
        "School psychologist": 108456,
        "Special education teacher": 96950,
        "Speech-language pathologist (SLP)": 97612,
      }
    `);
  });

  it('shows pay rising from FY2025 to FY2026 for teachers, as it should', () => {
    expect(averagePay(r26, [103]).compensation_per_fte).toBeGreaterThan(averagePay(r25, [103]).compensation_per_fte);
  });
});
