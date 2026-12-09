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

/**
 * The school years (as file years, the year a school year ends) the compare pages show: the
 * year of every row's count, `fall_year + 1`. Sorted, no repeats.
 */
export function comparisonFileYears(groups: readonly { rows: readonly { fall_year: number | null }[] }[]): number[] {
  const years = new Set<number>();
  for (const g of groups) for (const r of g.rows) if (r.fall_year !== null) years.add(r.fall_year + 1);
  return [...years].sort((a, b) => a - b);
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
  /** The id of the heading; the table names it as its label. */
  readonly headingId: string;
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
  comparisonYears: readonly number[] = [],
): { sections: CoverageSection[]; nothing: string | null } {
  // "No count in the years shown" is a claim about the data, so it is worked out here, never assumed.
  // With no comparison years known it cannot be made.
  const shown = new Set([...comparisonYears, ...(cov.latest_file_year > 0 ? [cov.latest_file_year] : [])]);
  const noneShown = comparisonYears.length > 0 && cov.not_in_registry.every((s) => !s.years.some((y) => shown.has(y)));
  const all: Omit<CoverageSection, 'headingId'>[] = [
    {
      key: 'not_in_registry',
      heading: `Schools in the state file that are not on our list (${cov.not_in_registry.length})`,
      intro: noneShown
        ? 'None of these schools has a count in the years shown, so they change no number on the compare pages.'
        : 'These are older schools. Their pupils are left out of the years shown, and the districts near them are marked "may leave out closed schools".',
      columns: ['School ID', 'School', 'School years in the state file'],
      rows: cov.not_in_registry.map((s) => [s.id, s.name, schoolYearsText(s.years)]),
    },
    {
      key: 'open_without_latest_row',
      heading: `Open schools with no count in the latest year (${cov.open_without_latest_row.length})`,
      intro: `These schools are open now, but the state's file has no count for them${cov.latest_file_year > 0 ? ` in ${schoolYearLabel(cov.latest_file_year)}` : ''}.`,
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
      // Matches rollup.ts: a school with no operator is added to a group total when the districts of its
      // supervisory union that are on a committee list are all in one group.
      intro:
        "We do not have a district for these schools yet, so they sit in no district's column. A school like this is added to a group total only when every district of its supervisory union that is on a committee list is in that one group.",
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
  const withIds: CoverageSection[] = all.map((s) => ({ ...s, headingId: `coverage-${s.key}` }));
  if (withIds.every((s) => s.rows.length === 0)) return { sections: [], nothing: COVERAGE_WORDS.nothing };
  return { sections: withIds.filter((s, i) => i === 0 || s.rows.length > 0), nothing: null };
}

/** One section per stage 2 file: its name, one sentence of counts, then its schools not on our list. */
export interface DatasetSection {
  /** The dataset's name, as the row definitions give it. */
  readonly heading: string;
  readonly headingId: string;
  readonly text: string;
  /** Names the table, for a reader that lists tables. */
  readonly tableTitle: string;
  readonly columns: readonly string[];
  /** Empty when every school in the file is on our list: the page then draws no table. */
  readonly rows: readonly (readonly string[])[];
}

/** Some old rows in the state's files have the word "null" where the school's name goes. */
function schoolNameText(name: string): string {
  return name.trim() === '' || name.trim().toLowerCase() === 'null' ? 'No name in the file' : name;
}

export function datasetSections(cov: CompareCoverage): DatasetSection[] {
  return cov.datasets.map((d, i) => ({
    heading: d.dataset,
    headingId: `coverage-dataset-${i + 1}`,
    text: `Latest year: ${schoolYearLabel(d.latest_file_year)}. Schools: ${d.schools_latest}. Schools with a hidden figure: ${d.withheld_latest}.`,
    tableTitle: `Schools in this file that are not on our list (${d.not_in_registry.length})`,
    columns: ['School ID', 'School', 'School years in the state file'],
    rows: d.not_in_registry.map((s) => [s.id, schoolNameText(s.name), schoolYearsText(s.years)]),
  }));
}
