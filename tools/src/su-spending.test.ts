import { describe, expect, it } from 'vitest';

import { buildSuSpending, type SuSpendingInput } from './su-spending.ts';

const rec = (over: Partial<SuSpendingInput> & Pick<SuSpendingInput, 'fiscal_year'>): SuSpendingInput => ({
  entity: 'su/a',
  status: 'approved',
  education_spending: 1_000_000,
  ...over,
});

describe('buildSuSpending', () => {
  it('returns one point per year, oldest first, keyed by slug without the su/ prefix', () => {
    const out = buildSuSpending([rec({ fiscal_year: 2026, education_spending: 3 }), rec({ fiscal_year: 2024, education_spending: 1 })]);
    expect(out).toEqual({
      a: [
        { fiscal_year: 2024, education_spending: 1, status: 'approved' },
        { fiscal_year: 2026, education_spending: 3, status: 'approved' },
      ],
    });
  });

  it('skips records with no spending, so an empty approved record does not hide the warned one', () => {
    const out = buildSuSpending([
      rec({ fiscal_year: 2027, status: 'approved', education_spending: null }),
      rec({ fiscal_year: 2027, status: 'warned', education_spending: 47 }),
    ]);
    expect(out.a).toEqual([{ fiscal_year: 2027, education_spending: 47, status: 'warned' }]);
  });

  it('prefers approved over warned over proposed when a year has several figures', () => {
    const out = buildSuSpending([
      rec({ fiscal_year: 2025, status: 'proposed', education_spending: 1 }),
      rec({ fiscal_year: 2025, status: 'approved', education_spending: 3 }),
      rec({ fiscal_year: 2025, status: 'warned', education_spending: 2 }),
    ]);
    expect(out.a).toEqual([{ fiscal_year: 2025, education_spending: 3, status: 'approved' }]);
  });

  it('ignores non-SU entities and leaves out SUs with no figure at all', () => {
    const out = buildSuSpending([
      rec({ entity: 'ud/x-1', fiscal_year: 2025 }),
      rec({ entity: 'su/empty', fiscal_year: 2025, education_spending: null }),
    ]);
    expect(out).toEqual({});
  });
});
