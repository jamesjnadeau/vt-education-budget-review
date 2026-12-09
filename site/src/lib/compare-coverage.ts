/**
 * Wording and layout decisions for the compare-pages coverage report
 * (site/src/pages/admin/compare-coverage.astro). The page itself only draws what this returns.
 *
 * The report prints exactly what group-compare-coverage.json holds. School names are shown as
 * the data has them. Years in the file are the year a school year ENDS (file year 2020 is the
 * 2019-20 school year), so they are shown as school years.
 */

import type { CompareCoverage } from '../../../tools/src/compare/types.ts';
import { slugTail, titleCase } from './display.ts';

export const COVERAGE_WORDS = {
  title: 'Compare pages: what did not match',
  lede: "These lists show where the state's enrollment file and our master list of schools do not line up. Each one is explained.",
  yearsNote: 'Years are school years. 2019-20 is the school year that ended in 2020.',
  nothing: 'Nothing to report.',
  backToCoverage: 'Back to what we have',
} as const;

/** `2020` -> `2019-20`. */
export function schoolYearLabel(fileYear: number): string {
  return `${fileYear - 1}-${String(fileYear).slice(-2)}`;
}

/** `[2004, 2005, 2006, 2009]` -> `2003-04 to 2005-06, 2008-09`. Runs of three or more years become a range. */
export function schoolYearsText(fileYears: readonly number[]): string {
  const years = [...new Set(fileYears)].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = 0;
  while (start < years.length) {
    let end = start;
    while (years[end + 1] === years[end]! + 1) end += 1;
    const first = years[start]!;
    const last = years[end]!;
    if (end - start >= 2) parts.push(`${schoolYearLabel(first)} to ${schoolYearLabel(last)}`);
    else for (let y = first; y <= last; y += 1) parts.push(schoolYearLabel(y));
    start = end + 1;
  }
  return parts.join(', ');
}

export function groupCountText(countedInGroup: number | null): string {
  return countedInGroup === null ? 'Not counted in any group' : `Counted in group ${countedInGroup} only`;
}

/** The latest school year in the state file, or null when the build had no year to report (no committees). */
export function latestYearSentence(latestFileYear: number): string | null {
  return latestFileYear > 0 ? `The latest year in the state file is ${schoolYearLabel(latestFileYear)}.` : null;
}

export function countsLine(cov: CompareCoverage): string {
  const kinds = cov.unknown_collections.length === 0 ? 'none' : cov.unknown_collections.join(', ');
  return (
    `Rows we could not read: ${cov.skipped_rows}. ` +
    `School years with rows that disagree: ${cov.conflicting_school_years}. ` +
    `New kinds of rows we have not seen before: ${kinds}.`
  );
}

export interface CoverageSection {
  readonly key:
    | 'not_in_registry'
    | 'open_without_latest_row'
    | 'closed_with_latest_row'
    | 'no_operator'
    | 'outside_committees';
  /** Includes the count: `Heading (3)`. */
  readonly heading: string;
  readonly intro: string | null;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

/** `town/norwich` -> the registry's name, cased for reading; with no name on file, the last part of the slug. */
function districtName(slug: string, names: ReadonlyMap<string, string>): string {
  const known = names.get(slug);
  if (known !== undefined) return titleCase(known);
  return slugTail(slug)
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * The sections to draw, in order. An empty section is left out, except the first. If every list is
 * empty there are no sections and `nothing` holds the one sentence to print instead.
 */
export function coverageReport(
  cov: CompareCoverage,
  districtNames: ReadonlyMap<string, string>,
): { sections: CoverageSection[]; nothing: string | null } {
  const all: CoverageSection[] = [
    {
      key: 'not_in_registry',
      heading: `Schools in the state file that are not on our list (${cov.not_in_registry.length})`,
      intro:
        'These are older schools. Their pupils are left out of the years shown, and the districts near them are marked "may leave out closed schools".',
      columns: ['School ID', 'School', 'School years in the state file'],
      rows: cov.not_in_registry.map((s) => [s.id, s.name, schoolYearsText(s.years)]),
    },
    {
      key: 'open_without_latest_row',
      heading: `Open schools with no count in the latest year (${cov.open_without_latest_row.length})`,
      intro: null,
      columns: ['School ID', 'School'],
      rows: cov.open_without_latest_row.map((s) => [s.id, s.name]),
    },
    {
      key: 'closed_with_latest_row',
      heading: `Closed schools that still have a count in the latest year (${cov.closed_with_latest_row.length})`,
      intro: 'These schools closed after the count was taken. Their pupils still count for that year.',
      columns: ['School ID', 'School', 'Closed on'],
      rows: cov.closed_with_latest_row.map((s) => [s.id, s.name, s.closed]),
    },
    {
      key: 'no_operator',
      heading: `Schools with no district on our list (${cov.no_operator.length})`,
      intro: null,
      columns: ['School ID', 'School', 'School year', 'Pupils', 'In a group total?'],
      rows: cov.no_operator.map((s) => [
        s.id,
        s.name,
        schoolYearLabel(s.file_year),
        String(s.count),
        groupCountText(s.counted_in_group),
      ]),
    },
    {
      key: 'outside_committees',
      heading: `Schools whose district is on no committee (${cov.outside_committees.length})`,
      intro: 'These districts are not on any committee list, so their schools are on no compare page.',
      columns: ['School ID', 'School', 'District', 'Pupils'],
      rows: cov.outside_committees.map((s) => [s.id, s.name, districtName(s.operator, districtNames), String(s.count)]),
    },
  ];
  if (all.every((s) => s.rows.length === 0)) return { sections: [], nothing: COVERAGE_WORDS.nothing };
  return { sections: all.filter((s, i) => i === 0 || s.rows.length > 0), nothing: null };
}
