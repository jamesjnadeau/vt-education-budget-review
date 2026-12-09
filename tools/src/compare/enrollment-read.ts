/**
 * Strict read of the AOE enrollment file for the group comparison page.
 *
 * `counts` comes from the existing parser (`parseFallEnrollment`), which is
 * forgiving: it skips a fall row with a bad id, year or count cell, and drops a
 * school-year whose fall rows disagree, without saying so. The audit here is a
 * second pass over the same rows that applies the SAME skip and conflict rules
 * and counts what the parser skipped or dropped. `assertCleanEnrollment` fails
 * if any count is not zero, or if the file holds a collection name we have not
 * seen. Exact duplicate fall rows (same school, year and counts) count once.
 */

import {
  FALL_COLLECTION,
  parseCsv,
  parseFallEnrollment,
  type FallEnrollment,
} from '../small-sparse/enrollment.ts';

export interface EnrollmentRead {
  readonly counts: FallEnrollment; // school id -> file year -> K-12 count
  readonly su: ReadonlyMap<string, string>; // `${schoolId}|${fileYear}` -> Supervisory Union Identifier
  readonly names: ReadonlyMap<string, string>; // school id -> latest Organization Name
  readonly collections: readonly string[]; // distinct Data Collection Name values, sorted
  readonly skipped_rows: number; // fall rows with a bad id, year or count cell
  readonly conflicting_school_years: number; // school-years whose fall rows disagree
  readonly total_mismatches: number; // fall rows where K-12 != Total - Preschool - both Adult columns
  readonly years: readonly number[]; // file years with fall rows, ascending
}

export const KNOWN_COLLECTIONS: readonly string[] = [
  'DC#06_FALL_ADM_Official',
  'DC#04_YearEndCollection_Official',
  'Career Technical Education',
  'CTE End of Year',
  'CTE Fall',
  'CTE Spring',
  'DC#03_NightlyCollection_Unofficial',
  'DC#05_Tuition_Students_Official',
  'DC#08_AdditionalDataSources_Unofficial',
  'DC#10_R4K_Unofficial',
  'December Child Count',
  'English Language Learner2018',
  'Federal Calculation',
  'GenericAssessment',
  'Glenn Bouchard',
  'Independent Census',
  'June Child Count',
  'Post Secondary',
  'Ready for Kindergarten',
  'SmarterBalance',
  'State Assigned',
];

// Same columns, in the same order, as parseFallEnrollment's COUNT_COLUMNS.
const K12_COLUMNS = [
  'Kindergarten Full Time',
  'Kindergarten Part Time',
  'First Grade',
  'Second Grade',
  'Third Grade',
  'Fourth Grade',
  'Fifth Grade',
  'Sixth Grade',
  'Seventh Grade',
  'Eighth Grade',
  'Ninth Grade',
  'Tenth Grade',
  'Eleventh Grade',
  'Twelfth Grade',
] as const;

export function readFallEnrollment(csvText: string): EnrollmentRead {
  // Throws on an empty file or a missing count/id/year/collection column.
  const counts = parseFallEnrollment(csvText);

  // parseFallEnrollment has thrown on an empty file, so there is a header row.
  const [header = [], ...body] = parseCsv(csvText);
  const col = (name: string): number => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`enrollment CSV has no "${name}" column`);
    return i;
  };
  const yearCol = col('School Year');
  const idCol = col('School Identifier');
  const collCol = col('Data Collection Name');
  const suCol = col('Supervisory Union Identifier');
  const nameCol = col('Organization Name');
  const preCol = col('Preschool');
  const adultCols = [col('Adult Without Diploma'), col('Adult With Diploma')];
  const totalCol = col('Total');
  const k12Cols = K12_COLUMNS.map(col);

  const num = (r: string[], c: number): number => Number((r[c] ?? '').trim() || 0);

  const collections = new Set<string>();
  const years = new Set<number>();
  const seen = new Map<string, number>(); // `${id}|${year}` -> first count
  const conflicted = new Set<string>();
  const suByKey = new Map<string, string>();
  const nameYear = new Map<string, { year: number; name: string }>();
  let skipped = 0;
  let mismatches = 0;

  for (const r of body) {
    const coll = r[collCol] ?? '';
    collections.add(coll);
    if (coll !== FALL_COLLECTION) continue;
    // Skip rules, as in parseFallEnrollment.
    const id = r[idCol];
    const year = Number(r[yearCol]);
    const cells = k12Cols.map((c) => num(r, c));
    if (!id || !Number.isInteger(year) || cells.some((n) => !Number.isFinite(n) || n < 0)) {
      skipped++;
      continue;
    }
    const count = cells.reduce((a, b) => a + b, 0);
    const key = `${id}|${year}`;
    years.add(year);

    // Conflict rules, as in parseFallEnrollment: a disagreeing count drops the
    // school-year (counted once); an identical count is a duplicate and counts once.
    if (conflicted.has(key)) continue;
    const first = seen.get(key);
    if (first !== undefined) {
      if (first !== count) {
        conflicted.add(key);
        suByKey.delete(key);
      }
      continue; // exact duplicate (or the conflicting row): already audited once
    }
    seen.set(key, count);

    suByKey.set(key, (r[suCol] ?? '').trim());
    const prior = nameYear.get(id);
    if (!prior || year >= prior.year) nameYear.set(id, { year, name: (r[nameCol] ?? '').trim() });

    const expected = num(r, totalCol) - num(r, preCol) - adultCols.reduce((t, c) => t + num(r, c), 0);
    if (!Number.isFinite(expected) || expected !== count) mismatches++;
  }

  const su = new Map<string, string>();
  for (const [key, v] of suByKey) if (!conflicted.has(key)) su.set(key, v);
  const names = new Map<string, string>();
  for (const [id, v] of nameYear) names.set(id, v.name);

  return {
    counts,
    su,
    names,
    collections: [...collections].sort(),
    skipped_rows: skipped,
    conflicting_school_years: conflicted.size,
    total_mismatches: mismatches,
    years: [...years].sort((a, b) => a - b),
  };
}

/** Throws, naming each non-zero count and each collection name we have not seen. */
export function assertCleanEnrollment(read: EnrollmentRead): void {
  const problems: string[] = [];
  if (read.skipped_rows > 0)
    problems.push(`${read.skipped_rows} fall row(s) skipped for a bad school id, year or count cell`);
  if (read.conflicting_school_years > 0)
    problems.push(`${read.conflicting_school_years} school-year(s) have fall rows that disagree`);
  if (read.total_mismatches > 0)
    problems.push(`${read.total_mismatches} fall row(s) where the K-12 count does not match Total minus preschool and adult columns`);
  const known = new Set(KNOWN_COLLECTIONS);
  for (const c of read.collections) if (!known.has(c)) problems.push(`unknown collection "${c}"`);
  if (problems.length > 0) throw new Error(`enrollment file is not clean: ${problems.join('; ')}`);
}
