/**
 * Suggested small schools for a district loaded on /model (Step 4), and for the picked districts on
 * /combiner. Every decision is here, with no DOM: which schools to offer, which row a ticked school
 * goes to, whether a school is already in a row, and the words the visitor reads.
 * `district-schools-dom.ts` draws them.
 *
 * The figure offered is the combiner data's `average_enrollment`: the mean of AOE's October 1 counts
 * for the two latest school years it has published (`enrollment_school_years` in small-sparse.json).
 * The law's "average two-year enrollment" (16 V.S.A. § 4010(b)(3)(B)) is the two school years before
 * the budget year, so the years match only for one fiscal year: a ticked figure is always an estimate,
 * and the words say which years it covers.
 *
 * Nothing here imports the combiner's modules: the data is taken by its shape, which combiner.json's
 * districts have.
 */
import { SMALL_SCHOOL_CAP, type ParameterSet } from '@vt-budget/model';

import { rowNumbers } from './small-school-rows.ts';

/** A school offered for a row: its name and AOE's average enrollment (null when AOE has no figure). */
export interface SuggestedSchool {
  name: string;
  enrollment: number | null;
}

/** The part of the combiner data this reads (combiner.json's `districts[entity].schools`). */
export interface DistrictSchoolsData {
  districts: Readonly<Record<string, { schools?: ReadonlyArray<{ name: string; average_enrollment: number | null }> } | undefined>>;
}

/** The two school years the figures average (school year = the year it ends in), or null when unknown. */
export type SchoolYears = readonly [number, number] | null;

/**
 * Schools at or above this average get no small-school weight: the top tier of 16 V.S.A. § 4010(d)(5)
 * is "100 or more but fewer than 250" (`weights.small_school.enrollment_100_to_250`).
 */
export const SUGGESTION_ENROLLMENT_LIMIT = 250;

/**
 * The district's schools to offer: those with an average under 250, or with no figure (the visitor
 * types the number), in the data's order. None for a district the data does not have, or with no
 * schools listed.
 */
export function suggestSchools(entity: string, data: DistrictSchoolsData): SuggestedSchool[] {
  const schools = data.districts[entity]?.schools ?? [];
  return schools
    .filter((s) => s.average_enrollment === null || s.average_enrollment < SUGGESTION_ENROLLMENT_LIMIT)
    .map((s) => ({ name: s.name, enrollment: s.average_enrollment }));
}

/** The first row (1..cap) whose name and enrollment boxes (and district list, where rows have one) are all blank; null when every row holds something. */
export function nextFreeRow(names: ReadonlyArray<string>, enrollments: ReadonlyArray<string>, districts: ReadonlyArray<string> = []): number | null {
  // A row with only a number typed (or only a district chosen) is the visitor's too: a tick must never write over it.
  const blank = (text: string | undefined): boolean => (text ?? '').trim() === '';
  return rowNumbers().find((row) => blank(names[row - 1]) && blank(enrollments[row - 1]) && blank(districts[row - 1])) ?? null;
}

/** A name as compared: no spaces at the ends, one space inside, lower case. */
function sameNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * The first row (1-based; `names[0]` is row 1) whose name box holds `name`, ignoring case and extra
 * spaces; null when none does. A blank name matches nothing.
 */
export function findRowByName(names: ReadonlyArray<string>, name: string): number | null {
  const key = sameNameKey(name);
  if (key === '') return null;
  const at = names.findIndex((n) => sameNameKey(n) === key);
  return at < 0 ? null : at + 1;
}

/** The block's heading. */
export const SUGGESTIONS_HEADING = 'Schools we found for this district';

/** The line under the heading: how many schools; null for none (the block stays hidden). */
export function headingLine(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? 'We found 1 small school.' : `We found ${count} small schools.`;
}

/** One school's checkbox words. The number shown is rounded to a whole student (the box gets the exact figure). */
export function suggestionLine(school: SuggestedSchool, years: SchoolYears): string {
  if (school.enrollment === null) return `${school.name}: we do not have a student count`;
  const basis = years === null ? 'the State’s latest two October 1 counts' : `the ${years[0]} and ${years[1]} school years`;
  return `${school.name}: about ${Math.round(school.enrollment)} students (average of ${basis})`;
}

/** How a ticked school's enrollment was worked out (the estimate note; a share link marks the box). */
export function suggestionNote(years: SchoolYears): string {
  const from = years === null ? 'From the State’s latest two October 1 counts.' : `From the State’s October 1 counts for the ${years[0]} and ${years[1]} school years.`;
  return `${from} The law uses the two years before the budget year, so check this number.`;
}

/**
 * The help under the count. While the density box holds a number above the small-school density
 * ceiling (the year's parameter), one more line says the schools only count at or below it.
 */
export function helpLines(density: number | null, ceiling: number | null): string[] {
  const lines = [
    'These are small public schools the State lists for this district. Tick a school to add it. Then check the number and change it if you know better.',
  ];
  const line = densityLine(density, ceiling);
  if (line !== null) lines.push(line);
  return lines;
}

/** Shown when every school box holds a name, so an unticked school cannot be added. */
export const CAP_IN_USE_NOTE = `All ${SMALL_SCHOOL_CAP} school boxes are in use.`;

/** The page's words for the block: its heading and the help under the count (with the density line). */
export interface SuggestionTexts {
  heading: string;
  help: (density: number | null, ceiling: number | null) => string[];
}

/** /combiner's heading for the block. */
export const COMBINER_SUGGESTIONS_HEADING = 'Schools we found in the districts you picked';

/** The density line both pages add while the density box is above the year's ceiling; null when it is not. */
function densityLine(density: number | null, ceiling: number | null): string | null {
  return density !== null && ceiling !== null && density > ceiling ? `These schools only count where ${ceiling} or fewer people live in each square mile.` : null;
}

/** /combiner's help under the count, with the same density line as /model's. */
export function combinerHelpLines(density: number | null, ceiling: number | null): string[] {
  const line = densityLine(density, ceiling);
  return [
    'These are small public schools the State lists for the districts you picked. The numbers are the State’s own. Tick a school to add it, with its district. Then check the number and change it if you know better.',
    ...(line === null ? [] : [line]),
  ];
}

/** A school offered on /combiner: also the slug of the picked district it is in (its row's district list gets it). */
export interface PickedSchool extends SuggestedSchool {
  district: string;
}

/** The part of the combiner data the picks' suggestions read: each district's schools, and whether AOE's own weights stand for it. */
export interface PicksSchoolsData {
  districts: Readonly<
    Record<
      string,
      | { schools?: ReadonlyArray<{ name: string; average_enrollment: number | null }>; aoe_weights?: unknown; adm_long_term?: unknown }
      | undefined
    >
  >;
}

/**
 * The schools to offer for the picked districts, pick by pick in pick order, each with its district: the
 * same schools `suggestSchools` offers, except none for a pick whose AOE weighted amounts are taken as
 * published (AOE's long-term counts and weights: the engine then passes none of its schools, `toMember`).
 */
export function suggestSchoolsForPicks(slugs: readonly string[], data: PicksSchoolsData): PickedSchool[] {
  return slugs.flatMap((slug) => {
    const d = data.districts[slug];
    if (d === undefined || (Boolean(d.adm_long_term) && Boolean(d.aoe_weights))) return [];
    return suggestSchools(slug, data).map((s) => ({ ...s, district: slug }));
  });
}

/** small-sparse.json's `enrollment_school_years` as two whole years, earlier first; null for anything else. */
export function schoolYearsOf(raw: unknown): SchoolYears {
  if (!Array.isArray(raw) || raw.length !== 2) return null;
  const [a, b] = raw as unknown[];
  if (!Number.isInteger(a) || !Number.isInteger(b) || (a as number) >= (b as number)) return null;
  return [a as number, b as number];
}

/** The page frontmatter's value for the browser: small-sparse.json's `enrollment_school_years` as JSON, `null` when missing. */
export function schoolYearsJson(smallSparse: unknown): string {
  const years = smallSparse !== null && typeof smallSparse === 'object' ? (smallSparse as { enrollment_school_years?: unknown }).enrollment_school_years : undefined;
  return JSON.stringify(years ?? null);
}

/** The year's small-school density ceiling (`weights.small_school.density_ceiling`), or null when the set has none. */
export function densityCeilingOf(parameters: ParameterSet): number | null {
  const value = parameters.parameters.get('weights.small_school.density_ceiling')?.value;
  return typeof value === 'number' ? value : null;
}
