import { describe, expect, it } from 'vitest';

import { buildStateStudentsFromFiles } from './state-data.ts';

const data = buildStateStudentsFromFiles();
const of = (year: number) => data.find((d) => d.year === year)?.students;

describe('the State’s student counts, on the funding formula’s two-year basis', () => {
  it('cover every year from FY2021 to the start of the projection', () => {
    expect(data.map((d) => d.year)).toEqual([2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028]);
    expect(data.filter((d) => d.averaged_here).map((d) => d.year)).toEqual([2021, 2022, 2023, 2024]);
    expect(data.filter((d) => d.preliminary).map((d) => d.year)).toEqual([2028]);
  });

  it('match the files', () => {
    expect(of(2021)).toBeCloseTo((87486.74 + 87065.06) / 2, 1);
    expect(of(2024)).toBeCloseTo((85540.08 + 83987.27) / 2, 1);
    expect(of(2025)).toBeCloseTo(83368.11, 1);
    expect(of(2026)).toBeCloseTo(82460.26, 1);
    expect(of(2027)).toBeCloseTo(81107.93, 1);
    expect(of(2028)).toBeCloseTo(79076.37, 1);
  });

  it('say how many districts a total leaves out because AOE hides them', () => {
    expect(data.map((d) => d.hidden_districts)).toEqual([0, 0, 0, 0, 0, 0, 3, 0]);
  });
});
