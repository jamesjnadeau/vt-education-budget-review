import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { isFetched } from '../../lfs.ts';
import { REPO_ROOT } from '../../paths.ts';
import type { Cell } from '../adm/xlsx.ts';
import { HEADER, parseRows, parseWorkbook } from './parse.ts';

const ARTIFACT = join(
  REPO_ROOT,
  'intake/aoe-staff-fte/fy2026/edu-teacher-and-staff-fte-report-fy2020-fy2026.xlsx',
);

const HEAD: Cell[] = [...HEADER];

function line(over: Partial<Record<(typeof HEADER)[number], Cell>> = {}): Cell[] {
  const base: Record<(typeof HEADER)[number], Cell> = {
    SY: 2026,
    'Fiscal Year': '2025-2026',
    SUID: 'SU001',
    SUNameinTime: 'ALPHA SD',
    SUName: 'ALPHA SD',
    ORGID: 'PS001',
    OrgNameinTime: 'ALPHA SCHOOL',
    OrgName_Curr: 'ALPHA SCHOOL',
    Subclass: 'Teacher',
    FCTCATNO: 0,
    FCTCAT: 'NULL',
    Function: '0-',
    STFCATNO: 102,
    STFCAT: 'Kindergarten Teachers',
    'Staff Category': '102-Kindergarten Teachers',
    TGrp: 1,
    TOTFTE: 2,
    StaffFTE: 2,
    SAL: 100000,
    BEN: 40000,
    ...over,
  };
  return HEADER.map((h) => base[h]);
}

describe('parseRows', () => {
  it('reads a line with its numbers as numbers', () => {
    const [l] = parseRows([HEAD, line()]);
    expect(l).toMatchObject({
      source_row: 2,
      fiscal_year: 2026,
      org_id: 'PS001',
      category_no: 102,
      category: 'Kindergarten Teachers',
      total_fte: 2,
      staff_fte: 2,
      salary: 100000,
      benefits: 40000,
    });
  });

  it('refuses a header whose columns have moved', () => {
    const moved = [...HEAD];
    [moved[16], moved[17]] = [moved[17] as Cell, moved[16] as Cell];
    expect(() => parseRows([moved, line()])).toThrow(/header column 17/);
  });

  it('refuses a school-year label that disagrees with SY', () => {
    expect(() => parseRows([HEAD, line({ 'Fiscal Year': '2024-2025' })])).toThrow(/does not match SY 2026/);
  });

  it('refuses a negative or missing amount', () => {
    expect(() => parseRows([HEAD, line({ SAL: -5 })])).toThrow(/SAL is not a non-negative number/);
    expect(() => parseRows([HEAD, line({ BEN: null })])).toThrow(/BEN/);
  });

  it('lets StaffFTE be zero on 601, 602 and 605 only', () => {
    expect(parseRows([HEAD, line({ STFCATNO: 605, StaffFTE: 0 })])[0]?.staff_fte).toBe(0);
    expect(() => parseRows([HEAD, line({ STFCATNO: 106, StaffFTE: 0 })])).toThrow(/only 601, 602 and 605/);
    expect(() => parseRows([HEAD, line({ STFCATNO: 605, StaffFTE: 1 })])).toThrow(/only 601, 602 and 605/);
  });

  it('skips blank rows and refuses an empty sheet', () => {
    expect(parseRows([HEAD, [], line()])).toHaveLength(1);
    expect(() => parseRows([HEAD])).toThrow(/no data rows/);
  });
});

describe.skipIf(!isFetched(ARTIFACT))('against the real workbook', () => {
  it('reproduces the pinned counts', { timeout: 60_000 }, async () => {
    const lines = await parseWorkbook(ARTIFACT);
    expect(lines).toHaveLength(44531);
    const perYear = new Map<number, number>();
    for (const l of lines) perYear.set(l.fiscal_year, (perYear.get(l.fiscal_year) ?? 0) + 1);
    expect([...perYear].sort((a, b) => a[0] - b[0])).toEqual([
      [2020, 5920],
      [2021, 6141],
      [2022, 6304],
      [2023, 6390],
      [2024, 6646],
      [2025, 6579],
      [2026, 6551],
    ]);
    expect(lines[0]).toMatchObject({ org_id: 'PS023', org_name: 'BEEMAN ELEMENTARY SCHOOL', category_no: 102 });
  });
});
