import { describe, expect, it } from 'vitest';

import { EXAMPLE_MSOS_ROLES, averagePay, type StaffFteYear } from './staff-pay.ts';

const YEAR: StaffFteYear = {
  fiscal_year: 2026,
  orgs: [
    { org_id: 'PS001', lines: [
      { category_no: 106, total_fte: 2, salary: 150000, benefits: 50000 },
      { category_no: 111, total_fte: 4, salary: 120000, benefits: 40000 },
    ] },
    { org_id: 'PS002', lines: [
      { category_no: 106, total_fte: 1, salary: 80000, benefits: 30000 },
      { category_no: 106, total_fte: 0, salary: 5000, benefits: 1000 },
    ] },
  ],
};

describe('averagePay', () => {
  it('is total dollars over total FTE, salary and benefits separately and together', () => {
    const a = averagePay(YEAR, [106]);
    expect(a).toMatchObject({
      fte: 3,
      salary: 230000,
      benefits: 80000,
      lines: 2,
      orgs: 2,
      salary_per_fte: 76666.67,
      benefits_per_fte: 26666.67,
      compensation_per_fte: 103333.33,
    });
  });

  it('leaves out lines with no FTE and says how many dollars that was', () => {
    expect(averagePay(YEAR, [106]).left_out_zero_fte_dollars).toBe(6000);
  });

  it('pools several categories into one average', () => {
    const a = averagePay(YEAR, [111, 106]);
    expect(a.category_nos).toEqual([106, 111]);
    expect(a.fte).toBe(7);
    expect(a.compensation_per_fte).toBe(Math.round(((230000 + 80000 + 120000 + 40000) / 7) * 100) / 100);
  });

  it('refuses a category with no FTE rather than divide by zero', () => {
    expect(() => averagePay(YEAR, [999])).toThrow(/No FTE in categories 999 in FY2026/);
  });
});

describe('EXAMPLE_MSOS_ROLES', () => {
  it('matches each named role to AOE categories or says there is none', () => {
    const slp = EXAMPLE_MSOS_ROLES.find((r) => r.role.startsWith('Speech-language pathologist'));
    expect(slp?.category_nos).toEqual([206]);
    const unmatched = EXAMPLE_MSOS_ROLES.filter((r) => r.category_nos === null).map((r) => r.role);
    expect(unmatched).toHaveLength(2);
  });
  it('uses no category number twice across roles', () => {
    const all = EXAMPLE_MSOS_ROLES.flatMap((r) => r.category_nos ?? []);
    expect(new Set(all).size).toBe(all.length);
  });
});
