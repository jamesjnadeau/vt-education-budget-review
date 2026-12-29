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
