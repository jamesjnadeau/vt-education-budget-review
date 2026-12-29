/**
 * Small schools in the combiner: each school's enrollment input carries the numbered slot of the
 * row it was typed in, in the pool and in each member alone, so the /combiner page can point every
 * school's math row at that school's own box.
 */

import { describe, expect, it } from 'vitest';

import { A, B, OPTIONS } from './combine.fixtures.ts';
import { runCombiner, type CombinerMember, type CombinerResult } from './combine.ts';
import type { MembershipResult, SmallSchool } from './membership.ts';
import { walk } from './node.ts';
import { tagOf } from './tags.ts';
import { syntheticParameters } from './testing/synthetic.ts';
import type { CalcNode } from './types.ts';

const school = (name: string, enrollment: number | null, row?: number): SmallSchool => ({
  name,
  average_two_year_enrollment: enrollment,
  ...(row === undefined ? {} : { row }),
});

/** A member with these schools; `density` is its own (the page leaves it blank). */
const withSchools = (m: CombinerMember, schools: readonly SmallSchool[], density: number | null = 40): CombinerMember => ({
  ...m,
  membership: { ...m.membership, persons_per_square_mile: density, small_schools: schools },
});

function run(members: readonly CombinerMember[], pooledDensity: number | null = 40): CombinerResult {
  return runCombiner(syntheticParameters({ transition: true }), members, { ...OPTIONS, pooled_persons_per_square_mile: pooledDensity });
}

const SCHOOL_KEY = /^sparse\.(small_school\.(enrollment|weight)|blank_school\.school\.)/;

/** "label | key | slot | value" of every small-school node under a membership's increments, in tree order. */
function schoolNodes(result: CombinerResult, m: MembershipResult): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const root of m.increments) {
    walk(root, (n: CalcNode) => {
      if (seen.has(n.id)) return;
      seen.add(n.id);
      const t = tagOf(result.ctx, n);
      if (t === undefined || !SCHOOL_KEY.test(t.key)) return;
      out.push(`${n.label} | ${t.key} | ${t.slot === undefined ? '-' : String(t.slot)} | ${String(n.value)}`);
    });
  }
  return out;
}

/** The pool's and each member's small-school nodes. */
function treeTags(result: CombinerResult): Record<string, string[]> {
  return {
    pool: schoolNodes(result, result.pooled.membership),
    ...Object.fromEntries(result.members.map((m) => [`${m.entity} alone`, schoolNodes(result, m.membership)])),
  };
}

/** The slot of each enrollment input under a membership, in tree order. */
function enrollmentSlots(result: CombinerResult, m: MembershipResult): string[] {
  return schoolNodes(result, m)
    .filter((line) => line.includes('| sparse.small_school.enrollment |'))
    .map((line) => line.split(' | ')[2] as string);
}

describe('one small school in the combiner: the tags as they were before the rows', () => {
  it('a typed enrollment, a blank enrollment and the page shape keep their pooled and per-member tags', () => {
    const typed = run([A(), withSchools(B(), [school('Hilltop School', 80)])]);
    const blank = run([A(), withSchools(B(), [school('Hilltop School', null)])]);
    const page = run([withSchools(A(), [], null), withSchools(B(), [school('Hilltop School', 80)], null)]);
    expect({ typed: treeTags(typed), blank: treeTags(blank), page: treeTags(page) }).toMatchInlineSnapshot(`
      {
        "blank": {
          "pool": [
            "Additional weighting for the small school Hilltop School | sparse.blank_school.school.Hilltop School | - | null",
            "Hilltop School average two-year enrollment | sparse.small_school.enrollment | small_school_enrollment | null",
          ],
          "ud/a alone": [],
          "ud/b alone": [
            "Additional weighting for the small school Hilltop School | sparse.blank_school.school.Hilltop School | - | null",
            "Hilltop School average two-year enrollment | sparse.small_school.enrollment | small_school_enrollment | null",
          ],
        },
        "page": {
          "pool": [
            "Additional weighting for the small school Hilltop School | sparse.small_school.weight | - | 16",
            "Hilltop School average two-year enrollment | sparse.small_school.enrollment | small_school_enrollment | 80",
          ],
          "ud/a alone": [
            "Additional weighting for small schools | sparse.small_school.weight | null | null",
          ],
          "ud/b alone": [
            "Additional weighting for small schools | sparse.small_school.weight | null | null",
          ],
        },
        "typed": {
          "pool": [
            "Additional weighting for the small school Hilltop School | sparse.small_school.weight | - | 16",
            "Hilltop School average two-year enrollment | sparse.small_school.enrollment | small_school_enrollment | 80",
          ],
          "ud/a alone": [],
          "ud/b alone": [
            "Additional weighting for the small school Hilltop School | sparse.small_school.weight | - | 16",
            "Hilltop School average two-year enrollment | sparse.small_school.enrollment | small_school_enrollment | 80",
          ],
        },
      }
    `);
  });
});

describe('several small schools in the combiner: each enrollment carries its own row’s slot', () => {
  it('two blank-enrollment schools in rows 1 and 3 of one member get the base slot and slot 3, pooled and alone', () => {
    const r = run([A(), withSchools(B(), [school('Hill School', null, 1), school('Oak School', null, 3)])]);
    const b = r.members[1]?.membership as MembershipResult;
    expect(enrollmentSlots(r, r.pooled.membership)).toEqual(['small_school_enrollment', 'small_school_enrollment_3']);
    expect(enrollmentSlots(r, b)).toEqual(['small_school_enrollment', 'small_school_enrollment_3']);
    // Each blank school still has its own weight, keyed by its name.
    expect(schoolNodes(r, b).filter((l) => l.includes('sparse.blank_school.school.'))).toEqual([
      'Additional weighting for the small school Hill School | sparse.blank_school.school.Hill School | - | null',
      'Additional weighting for the small school Oak School | sparse.blank_school.school.Oak School | - | null',
    ]);
  });

  it('a blank school with no row takes its place among the member’s named schools, not among the blank ones', () => {
    const r = run([A(), withSchools(B(), [school('', 70), school('Hill School', 80), school('Oak School', null)])]);
    // The unnamed school is dropped, so Hill is school 1 and Oak school 2.
    expect(enrollmentSlots(r, r.members[1]?.membership as MembershipResult)).toEqual([
      'small_school_enrollment',
      'small_school_enrollment_2',
    ]);
    expect(enrollmentSlots(r, r.pooled.membership)).toEqual(['small_school_enrollment', 'small_school_enrollment_2']);
  });

  it('the pool keeps each school’s own row when no row repeats (the page’s rows are numbered across the members)', () => {
    // Row 2 is in ud/a; rows 1 and 3 in ud/b. Typed schools come first in a tree, then blank ones.
    const r = run([
      withSchools(A(), [school('Hill School', 80, 2)]),
      withSchools(B(), [school('Oak School', 90), school('Pine School', null, 3)]),
    ]);
    expect(enrollmentSlots(r, r.pooled.membership)).toEqual([
      'small_school_enrollment_2',
      'small_school_enrollment',
      'small_school_enrollment_3',
    ]);
    expect(enrollmentSlots(r, r.members[0]?.membership as MembershipResult)).toEqual(['small_school_enrollment_2']);
    expect(enrollmentSlots(r, r.members[1]?.membership as MembershipResult)).toEqual([
      'small_school_enrollment',
      'small_school_enrollment_3',
    ]);
  });

  it('two members that each hold a row-1 school: each keeps row 1 alone, and the pool numbers its list by position', () => {
    for (const enrollment of [80, null]) {
      const r = run([withSchools(A(), [school('Hill School', enrollment, 1)]), withSchools(B(), [school('Oak School', enrollment, 1)])]);
      expect(enrollmentSlots(r, r.pooled.membership), String(enrollment)).toEqual([
        'small_school_enrollment',
        'small_school_enrollment_2',
      ]);
      for (const m of r.members) expect(enrollmentSlots(r, m.membership), `${m.entity} ${enrollment}`).toEqual(['small_school_enrollment']);
    }
    // Schools with no row at all: the same, as before.
    const bare = run([withSchools(A(), [school('Hill School', 80)]), withSchools(B(), [school('Oak School', 90)])]);
    expect(enrollmentSlots(bare, bare.pooled.membership)).toEqual(['small_school_enrollment', 'small_school_enrollment_2']);
  });

  it('a pool of more than 10 schools with no rows is refused, as a district of more than 10 is', () => {
    const six = (prefix: string): SmallSchool[] => Array.from({ length: 6 }, (_, i) => school(`${prefix} ${i + 1}`, 50));
    expect(() => run([withSchools(A(), six('Hill')), withSchools(B(), six('Oak'))])).toThrow(RangeError);
  });
});
