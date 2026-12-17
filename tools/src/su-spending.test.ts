import { describe, expect, it } from 'vitest';

import {
  aoeSuSpending,
  buildSuSpending,
  mergeSuSpending,
  type AoeDistrictRow,
  type AoeSuRecord,
  type SuSpendingInput,
  type SuSpendingPoint,
} from './su-spending.ts';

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

const row = (entity: string | null, su: string | null | undefined, education_spending: number | null): AoeDistrictRow => ({
  entity,
  su,
  education_spending,
});
/** A year of AOE rows. Towns default to one fixed town per SU, so the member-town rule stays quiet unless a test sets them. */
const yr = (
  fiscal_year: number,
  districts: AoeDistrictRow[],
  towns?: { entity: string | null; su: string | null }[],
): AoeSuRecord => ({
  fiscal_year,
  districts,
  towns: towns ?? [...new Set(districts.map((d) => d.su).filter((x): x is string => !!x))].map((su) => ({ entity: `town/of-${su}`, su })),
});
const aoePoint = (fiscal_year: number, education_spending: number): SuSpendingPoint => ({
  fiscal_year,
  education_spending,
  status: 'aoe',
});

describe('aoeSuSpending', () => {
  it('sums the districts of one SU per year', () => {
    const out = aoeSuSpending([
      yr(2025, [row('ud/a', 'su/x', 100), row('town/b', 'su/x', 50), row('ud/c', 'su/y', 7)]),
    ]);
    expect(out).toEqual({ x: [aoePoint(2025, 150)], y: [aoePoint(2025, 7)] });
  });

  it('returns points oldest first whatever order the records come in', () => {
    const out = aoeSuSpending([
      yr(2026, [row('ud/a', 'su/x', 3)]),
      yr(2025, [row('ud/a', 'su/x', 2)]),
    ]);
    expect(out.x).toEqual([aoePoint(2025, 2), aoePoint(2026, 3)]);
  });

  it.each([
    ['is $0', row('ud/b', 'su/x', 0)],
    ['is null', row('ud/b', 'su/x', null)],
  ])('withholds a year when a member row %s', (_name, bad) => {
    const out = aoeSuSpending([
      yr(2025, [row('ud/a', 'su/x', 100), row('ud/b', 'su/x', 5)]),
      yr(2026, [row('ud/a', 'su/x', 110), bad]),
    ]);
    expect(out.x).toEqual([aoePoint(2025, 105)]);
  });

  it('withholds a year when a member row has no resolved entity', () => {
    const out = aoeSuSpending([
      yr(2025, [row('ud/a', 'su/x', 100), row(null, 'su/x', 5)]),
      yr(2026, [row('ud/a', 'su/x', 110), row('ud/b', 'su/x', 5)]),
    ]);
    expect(out.x).toEqual([aoePoint(2026, 115)]);
  });

  it('withholds a year whose member towns differ from the SU\'s latest year', () => {
    const out = aoeSuSpending([
      yr(2023, [row('ud/a', 'su/x', 10)], [{ entity: 'town/p', su: 'su/x' }]),
      yr(2024, [row('ud/a', 'su/x', 15)], [{ entity: 'town/p', su: 'su/x' }, { entity: 'town/q', su: 'su/x' }]),
    ]);
    expect(out.x).toEqual([aoePoint(2024, 15)]);
  });

  it('keeps a year when the districts changed but the member towns did not', () => {
    const towns = [{ entity: 'town/p', su: 'su/x' }, { entity: 'town/q', su: 'su/x' }];
    const out = aoeSuSpending([
      yr(2023, [row('ud/u', 'su/x', 28)], towns),
      yr(2024, [row('town/p', 'su/x', 15), row('ud/u2', 'su/x', 14)], towns),
    ]);
    expect(out.x).toEqual([aoePoint(2023, 28), aoePoint(2024, 29)]);
  });

  it('skips rows with no su, and returns {} for no records', () => {
    expect(aoeSuSpending([yr(2025, [row('ud/a', null, 5), row('ud/b', undefined, 5)])])).toEqual({});
    expect(aoeSuSpending([])).toEqual({});
  });
});

describe('mergeSuSpending', () => {
  const own = (fiscal_year: number, education_spending: number, status = 'approved'): SuSpendingPoint => ({
    fiscal_year,
    education_spending,
    status,
  });

  it('lets AOE replace an own figure for the same year and reports the difference', () => {
    const { series, differences } = mergeSuSpending({ a: [own(2025, 10)] }, { a: [aoePoint(2025, 12)] });
    expect(series).toEqual({ a: [aoePoint(2025, 12)] });
    expect(differences).toEqual([{ slug: 'a', fiscal_year: 2025, own: 10, own_status: 'approved', aoe: 12 }]);
  });

  it('keeps an own figure for a year AOE lacks, oldest first', () => {
    const { series } = mergeSuSpending({ a: [own(2027, 20, 'warned')] }, { a: [aoePoint(2026, 15), aoePoint(2025, 12)] });
    expect(series.a).toEqual([aoePoint(2025, 12), aoePoint(2026, 15), own(2027, 20, 'warned')]);
  });

  it('reports nothing when the two figures are equal', () => {
    const { differences } = mergeSuSpending({ a: [own(2025, 12)] }, { a: [aoePoint(2025, 12)] });
    expect(differences).toEqual([]);
  });

  it('keeps an SU only one side has, with slugs sorted and differences sorted by slug then year', () => {
    const { series, differences } = mergeSuSpending(
      { b: [own(2025, 1), own(2024, 1)], c: [own(2025, 9)] },
      { a: [aoePoint(2025, 5)], b: [aoePoint(2024, 2), aoePoint(2025, 2)] },
    );
    expect(Object.keys(series)).toEqual(['a', 'b', 'c']);
    expect(series.c).toEqual([own(2025, 9)]);
    expect(differences.map((d) => [d.slug, d.fiscal_year])).toEqual([
      ['b', 2024],
      ['b', 2025],
    ]);
  });
});
