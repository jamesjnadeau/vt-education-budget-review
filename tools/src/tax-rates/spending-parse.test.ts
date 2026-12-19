import { describe, expect, it } from 'vitest';

import type { Cell } from '../aoe/adm/xlsx.ts';
import { parseSpending } from './spending-parse.ts';

// Header and rows are cells copied from the real AOE workbooks (see the file named in each block).

/** edu-data-cost-effectiveness-comparison-fy2010.xlsx, sheet "Fin Data": a three-row header. */
const FY2010: Cell[][] = [
  ['FY2010 Municipal School District Data'],
  ['Town School District data  (resident PK - 12 students, publicly funded)'],
  [null, null, null, null, null, 'PV&R'],
  [null, null, null, 'FY2010', 'FY2010', 'FY2010'],
  [null, null, 'FY2010', 'Equalized', "CLA's", 'Actual'],
  [null, null, 'Ed Spnding', 'Homestead', 'from', 'Homestead'],
  ['LEA ID', 'School District', 'per EqPup', 'Tax Rates', 'PV&R', 'Tax Rates'],
  [],
  ['T001', 'Addison', 15247.83, 1.4556, 0.9651, 1.5082],
  ['T156', 'Plymouth', 11311.17, 1.1385, 0.9519, 1.196],
  ['T256', 'Averill', 0, 0.86, 1.1001, 0.7817],
];

/** edu-data-per-pupil-spending-fy2012.xlsx, sheet "New SpendData12rpt". */
const FY2012: Cell[][] = [
  [null, null, null, null, null, null, null, 'FY2012 School District Spending Per Pupil by School Type'],
  [null, null, null, null, null, '* Gores and Unorganized Town have not been included in statewide rankings'],
  ['District Name', 'LEA', 'County', null, 'Grades Operated', "Town District's Entire Equalized Pupils",
    'FY 2012 Equalized Pupils', null, 'FY 2012 Budgets per Equalized Pupil', 'Group Rank (High to Low)',
    '* State Rank of Budgets per Equalized Pupils', null, 'FY 2012 Education Spanding Per Equalized Pupil',
    '* State Rank of Education Spending Per Equalized Pupil', 'Act 68 Homestead Equalized Tax Rate', null, 'Size Detail'],
  [],
  ['Do not operate a school, tuition all students'],
  ['Plymouth', 'T156', 'Windsor', null, 'None', 'Yes', 53.11, null, 14416.04, 9, 202, null, 12290.92, 149, 1.2515, null, 'Small <100'],
  ['Morgan', 'T131', 'Orleans', null, 'K-6', 'No', 38.1, null, 18209.74, 14, 36, null, 13616.9, 58, 1.3866, null, 'Small <100'],
];

/** edu-data-per-pupil-spending-fy2018.xlsx: no "Town District's Entire Equalized Pupils" column. */
const FY2018: Cell[][] = [
  [],
  [null, null, null, null, null, '** Gores and Unorganized Towns have not been included in statewide rankings'],
  ['District Name', 'LEA', 'County', null, 'Grades Operated', 'FY 2018 Equalized Pupils', null,
    'FY 2018 Budgets per Equalized Pupil', 'Budget per EqPup Group Rank (High to Low)',
    '** State Rank of Budgets per Equalized Pupil', null, 'FY 2018 Education Spending per Equalized Pupil',
    '** State Rank of Education Spending Per Equalized Pupil', 'Act 68 Homestead Equalized Tax Rate', null, 'Size Detail'],
  ['Plymouth', 'T156', 'Windsor', null, 'none', 48.17, null, 21368.47, 4, 24, null, 18066.83, 13, 1.7782, null, 'Small < 100'],
  ['Averill', 'T256', 'Essex', null, 'none', 0, null, 0, 3, 0, null, 0, 0, 1, null, 'Small < 100'],
  ['Windsor Central MUSD 76A', 'U076A', 'Windsor', null, 'PK-6', 371.11, null, 20043.6, 14, 41, null, 15980.05, 72, 1.4836, null, '100 < = medium < 500'],
];

describe('parseSpending', () => {
  it('reads FY2007-FY2010 "Ed Spnding per EqPup" from a header split over three rows', () => {
    const rows = parseSpending(FY2010);
    expect(rows.find((r) => r.lea === 'T156')).toEqual({
      lea: 'T156',
      district: 'Plymouth',
      spending_per_equalized_pupil: 11311.17,
      equalized_pupils: null,
    });
    expect(rows.find((r) => r.lea === 'T001')?.spending_per_equalized_pupil).toBe(15247.83);
  });

  it('reads FY2012 spending, not the budget column or the rank beside it, despite the "Spanding" typo', () => {
    const plymouth = parseSpending(FY2012).find((r) => r.lea === 'T156');
    expect(plymouth).toEqual({
      lea: 'T156',
      district: 'Plymouth',
      spending_per_equalized_pupil: 12290.92,
      equalized_pupils: 53.11,
    });
  });

  it('finds the same column when a layout drops a column (FY2018)', () => {
    expect(parseSpending(FY2018).find((r) => r.lea === 'T156')).toMatchObject({
      spending_per_equalized_pupil: 18066.83,
      equalized_pupils: 48.17,
    });
  });

  it('treats a printed 0 for a gore with no pupils as no figure, not as $0 per pupil', () => {
    expect(parseSpending(FY2010).find((r) => r.lea === 'T256')?.spending_per_equalized_pupil).toBeNull();
    expect(parseSpending(FY2018).find((r) => r.lea === 'T256')?.spending_per_equalized_pupil).toBeNull();
  });

  it('keeps union-district rows under their own id; they are not town districts', () => {
    const union = parseSpending(FY2018).find((r) => r.lea === 'U076A');
    expect(union?.district).toBe('Windsor Central MUSD 76A');
    expect(union?.spending_per_equalized_pupil).toBe(15980.05);
  });

  it('skips group captions and blank rows', () => {
    expect(parseSpending(FY2012).map((r) => r.lea)).toEqual(['T156', 'T131']);
  });

  it('fails loudly when the sheet has no spending column', () => {
    expect(() => parseSpending([['District Name', 'LEA', 'Budgets per Equalized Pupil'], ['A', 'T001', 1]])).toThrow(
      /spending per equalized pupil/i,
    );
  });
});
