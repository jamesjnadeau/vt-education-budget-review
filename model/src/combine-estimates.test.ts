import { describe, expect, it } from 'vitest';

import { collectBlockers, combineMembership, createContext } from './index.ts';
import type { AdmYear, MembershipInput } from './index.ts';
import { syntheticParameters } from './testing/synthetic.ts';

type Estimates = NonNullable<AdmYear['estimates']>;

const LIMIT = { how: 'x', lowerLimit: true } as const;
const BAND = 'grades_6_through_8';
const FY2026_REF = 'FY2026 average daily membership, grades six through eight';
const FY2025_REF = 'FY2025 average daily membership, grades six through eight';

/** Two years, all four bands numeric. `estimates` lands on the named fiscal year. */
function part(
  entity: string,
  pk: number,
  k5: number,
  g68: readonly [number, number],
  g912: number,
  estimates: Partial<Record<2025 | 2026, Estimates>> = {},
): MembershipInput {
  const year = (fy: 2025 | 2026, band68: number): AdmYear => ({
    fiscal_year: fy,
    prekindergarten: pk,
    kindergarten_through_5: k5,
    grades_6_through_8: band68,
    grades_9_through_12: g912,
    ...(estimates[fy] ? { estimates: estimates[fy] } : {}),
  });
  return {
    entity,
    adm_years: [year(2025, g68[0]), year(2026, g68[1])],
    state_placed_fte: 0,
    poverty_185_fpl: 0,
    english_learners: 0,
    persons_per_square_mile: 200,
    small_schools: [],
    source: 'test',
  };
}

function pool(a: MembershipInput, b: MembershipInput) {
  const ctx = createContext(syntheticParameters());
  return combineMembership(ctx, [a, b], {
    entity: 'ud/pool',
    persons_per_square_mile: 200,
    small_schools: [],
  });
}

// A: pk 0, K-5 100, 6-8 50 then 40, 9-12 60. B: pk 10, K-5 200, 6-8 30 and 30, 9-12 20.
// Pooled counts: pk 10, K-5 300, 6-8 80 then 70 (mean 75), 9-12 80.
// Weighted: 10 + 300 + 75 + 80 = 465; -0.5 * 10 = -5; 0.5 * 75 = 37.5; 1 * 80 = 80. Total 577.5.
const A = (est?: Estimates) => part('ud/a', 0, 100, [50, 40], 60, est ? { 2026: est } : {});
const B = (est?: Estimates) => part('ud/b', 10, 200, [30, 30], 20, est ? { 2026: est } : {});

describe('combineMembership carries estimates to the pooled district', () => {
  it('adds nothing when no part has an estimate', () => {
    const result = pool(A(), B());
    expect(collectBlockers(result.total)).toEqual([]);
    expect(result.total.status).toBe('ok');
    expect(result.total.value).toBe(577.5);
  });

  it('carries a lower limit to the pooled band', () => {
    const base = pool(A(), B());
    const result = pool(A(), B({ [BAND]: LIMIT }));

    const blockers = collectBlockers(result.total);
    expect(blockers).toHaveLength(1);
    expect(blockers[0]?.kind).toBe('lower_limit_input');
    expect(blockers[0]?.ref).toBe(FY2026_REF);
    expect(blockers[0]?.detail).toContain('ud/b');
    expect(blockers[0]?.detail).toContain('ud/b is a lower limit');
    expect(blockers[0]?.detail).not.toContain('ud/a');
    expect(result.total.status).toBe('estimated');
    expect(result.total.value).toBe(base.total.value);
  });

  it('dedupes two members limits on one band into one blocker naming both', () => {
    const result = pool(A({ [BAND]: LIMIT }), B({ [BAND]: LIMIT }));

    const blockers = collectBlockers(result.total).filter((b) => b.kind === 'lower_limit_input');
    expect(blockers).toHaveLength(1);
    expect(blockers[0]?.ref).toBe(FY2026_REF);
    expect(blockers[0]?.detail).toContain("the sum of the members’ counts; ud/a and ud/b are lower limits");
    expect(collectBlockers(result.total)).toHaveLength(1);
    expect(result.total.value).toBe(577.5);
  });

  it('a lower limit wins over an estimate on the same band', () => {
    const mixed = pool(A({ [BAND]: 'a guess' }), B({ [BAND]: LIMIT }));
    const kinds = collectBlockers(mixed.total).map((b) => b.kind);
    expect(kinds).toEqual(['lower_limit_input']);
    const detail = collectBlockers(mixed.total)[0]?.detail ?? '';
    expect(detail).toContain('ud/a is an estimate');
    expect(detail).toContain('ud/b is a lower limit');

    const strings = pool(A({ [BAND]: 'a guess' }), B({ [BAND]: 'another guess' }));
    const stringBlockers = collectBlockers(strings.total);
    expect(stringBlockers.map((b) => b.kind)).toEqual(['estimated_input']);
    expect(stringBlockers[0]?.detail).toContain("the sum of the members’ counts; ud/a and ud/b are estimates");
    expect(stringBlockers.some((b) => b.kind === 'lower_limit_input')).toBe(false);
  });

  it('says "is an estimate" for one string estimate', () => {
    const result = pool(A(), B({ [BAND]: 'a guess' }));
    const blockers = collectBlockers(result.total);
    expect(blockers.map((b) => b.kind)).toEqual(['estimated_input']);
    expect(blockers[0]?.detail).toContain("the sum of the members’ counts; ud/b is an estimate");
  });

  it('lists three or more parts as “A, B and C”, and keeps the curly apostrophe', () => {
    const ctx = createContext(syntheticParameters());
    const three = combineMembership(
      ctx,
      [
        part('ud/a', 0, 100, [50, 40], 60, { 2026: { [BAND]: LIMIT } }),
        part('ud/b', 10, 200, [30, 30], 20, { 2026: { [BAND]: LIMIT } }),
        part('ud/c', 5, 50, [10, 10], 10, { 2026: { [BAND]: LIMIT } }),
      ],
      { entity: 'ud/pool', persons_per_square_mile: 200, small_schools: [] },
    );
    const detail = collectBlockers(three.total).find((b) => b.kind === 'lower_limit_input')?.detail ?? '';
    expect(detail).toContain('the sum of the members’ counts; ud/a, ud/b and ud/c are lower limits');
    expect(detail).not.toContain("'");
  });

  it('names estimates and lower limits apart, each list in the same style', () => {
    const mixed = pool(A({ [BAND]: 'a guess' }), B({ [BAND]: LIMIT }));
    const detail = collectBlockers(mixed.total)[0]?.detail ?? '';
    expect(detail).toContain('ud/a is an estimate; ud/b is a lower limit');
  });

  it('labels only the year it belongs to', () => {
    const result = pool(part('ud/a', 0, 100, [50, 40], 60, { 2025: { [BAND]: LIMIT } }), B());

    const refs = collectBlockers(result.total).map((b) => b.ref);
    expect(refs).toEqual([FY2025_REF]);
    expect(refs.some((r) => r.startsWith('FY2026'))).toBe(false);
  });

  it('labels only the band it belongs to', () => {
    const result = pool(A(), B({ prekindergarten: LIMIT }));
    const refs = collectBlockers(result.total).map((b) => b.ref);
    expect(refs).toEqual(['FY2026 average daily membership, prekindergarten']);
  });

  it('ignores a lower limit on a year outside the averaging window', () => {
    // Three years supplied; the window is two, so FY2024 is not read.
    const withOlderYear = (p: MembershipInput, estimates?: Estimates): MembershipInput => ({
      ...p,
      adm_years: [
        {
          fiscal_year: 2024,
          prekindergarten: 0,
          kindergarten_through_5: 90,
          grades_6_through_8: 45,
          grades_9_through_12: 55,
          ...(estimates ? { estimates } : {}),
        },
        ...p.adm_years,
      ],
    });
    const result = pool(withOlderYear(A(), { [BAND]: LIMIT }), withOlderYear(B()));

    expect(collectBlockers(result.total)).toEqual([]);
    expect(result.total.status).toBe('ok');
    expect(result.total.value).toBe(577.5);
  });

  it('keeps a blank band blank', () => {
    const blank = (p: MembershipInput, estimates?: Estimates): MembershipInput => ({
      ...p,
      adm_years: p.adm_years.map((y) =>
        y.fiscal_year === 2026
          ? { ...y, grades_6_through_8: null, ...(estimates ? { estimates } : {}) }
          : y,
      ),
    });

    // The blank part carries the estimate.
    const own = pool(blank(A(), { [BAND]: LIMIT }), B());
    expect(own.total.value).toBeNull();
    expect(own.total.status).toBe('missing_input');
    const ownBlockers = collectBlockers(own.total);
    expect(ownBlockers.some((b) => b.kind === 'lower_limit_input')).toBe(false);
    expect(ownBlockers).toHaveLength(1);
    expect(ownBlockers[0]?.ref).toBe(FY2026_REF);

    // The blank part has no estimate; the other part carries the limit.
    const other = pool(blank(A()), B({ [BAND]: LIMIT }));
    expect(other.total.value).toBeNull();
    expect(other.total.status).toBe('missing_input');
    const otherBlockers = collectBlockers(other.total);
    expect(otherBlockers.some((b) => b.kind === 'lower_limit_input')).toBe(false);
    expect(otherBlockers).toHaveLength(1);
    expect(otherBlockers[0]?.ref).toBe(FY2026_REF);
  });

  it('puts each limit on its own band', () => {
    const result = pool(A({ grades_9_through_12: LIMIT }), B({ [BAND]: LIMIT }));

    const limits = collectBlockers(result.total).filter((b) => b.kind === 'lower_limit_input');
    expect(limits.map((b) => b.ref).sort()).toEqual([
      'FY2026 average daily membership, grades nine through 12',
      FY2026_REF,
    ]);
    expect(limits.find((b) => b.ref === FY2026_REF)?.detail).toContain('ud/b is a lower limit');
    expect(limits.find((b) => b.ref.endsWith('nine through 12'))?.detail).toContain('ud/a is a lower limit');
    expect(limits.some((b) => b.ref.includes('prekindergarten'))).toBe(false);
  });

  it('puts each limit on its own year', () => {
    const result = pool(
      part('ud/a', 0, 100, [50, 40], 60, { 2025: { [BAND]: LIMIT } }),
      B({ [BAND]: LIMIT }),
    );

    const limits = collectBlockers(result.total).filter((b) => b.kind === 'lower_limit_input');
    expect(limits.map((b) => b.ref)).toEqual([FY2025_REF, FY2026_REF]);
    expect(limits[0]?.detail).toContain('ud/a is a lower limit');
    expect(limits[1]?.detail).toContain('ud/b is a lower limit');
  });
});
