/** Shared types for the group comparison document. Design: docs/superpowers/specs/2026-12-08-group-comparison-page-design.md. */

import type { GroupingBudgets } from '../grouping-budgets.ts';
import type { Registry } from '../registry/types.ts';
import type { AssessmentRead } from './assessment-read.ts';
import type { ChronicRead } from './chronic-read.ts';
import type { EnrollmentRead } from './enrollment-read.ts';
import type { SchoolRef } from './rollup.ts';
import type { StudentInfoRead } from './student-info-read.ts';

export type HeadingId = 'who' | 'chances' | 'doing' | 'help' | 'staff' | 'money';

export type RowSource =
  | 'pupils_live_here'
  | 'enrollment_latest'
  | 'enrollment_earlier'
  | 'education_spending'
  | 'homestead_rate'
  | 'not_loaded'
  | 'state_does_not_publish'
  | 'chronic_absence'
  | 'chronic_absence_union'
  | 'union_rate'
  | 'assessment'
  | 'assessment_union';

export type Subject = 'ela' | 'math';

/** Which supervisory-union figure a `union_rate` row reads. */
export type UnionMeasure = 'attendance' | 'graduation';

export type Timing = 'fall' | 'full_year';

export interface CompareRowDef {
  readonly id: string;
  readonly heading: HeadingId;
  readonly label: string;
  readonly source: RowSource;
  /** VED dataset name, for `not_loaded` rows. */
  readonly dataset: string | null;
  /** Required for `enrollment_*` rows and the three stage 2 sources. */
  readonly timing: Timing | null;
  readonly unit: 'count' | 'dollars' | 'rate' | 'percent';
  /** Required for `union_rate`, else null. */
  readonly measure: UnionMeasure | null;
  /** Required for the three new sources, else null. */
  readonly year: 'latest' | 'earlier' | null;
  /** Required for `assessment` and `assessment_union`, else null. */
  readonly subject: Subject | null;
}

export interface Heading {
  readonly id: HeadingId;
  readonly label: string;
  readonly state_term: string | null;
}

export type EarlierBasis = 'anchor' | 'earlier' | 'after_pandemic' | 'pandemic_year';

/** One column of a group's comparison table: one roster line. `key` is `slugs[0]`. */
export interface CompareMember {
  readonly key: string;
  readonly name: string;
  readonly slugs: readonly string[];
}

export interface CommitteeForCompare {
  readonly number: number;
  readonly name: string;
  readonly members: readonly (CompareMember & { readonly adm_as_published: number | null })[];
  readonly tech_centers: readonly string[]; // names as written
}

/** A district run jointly by two or more roster members; it is on no roster itself. */
export interface JointDistrict {
  readonly operator: string;
  readonly members: readonly string[];
  readonly note: string;
}

// ------------------------------------------------------------ the compare document

export type CellState =
  | 'value'
  | 'range'
  | 'no_school'
  | 'state_does_not_publish'
  | 'not_published'
  | 'not_loaded'
  | 'withheld'
  | 'not_totaled'
  | 'cannot_be_totaled'
  | 'hidden'
  /** The member's figure is in a shared cell. */
  | 'shown_in_union';

export type CellNote =
  | 'may_leave_out_closed_schools'
  | 'shared_school'
  | 'varies_by_town'
  /** A group total that counts a school with no district, which is in no member column; `schools` lists those schools. */
  | 'includes_school_without_district'
  | 'whole_union'
  | 'union_in_other_groups'
  /**
   * The state's file gives this percent to two decimal places as a fraction (0.43 for 43%), so the
   * count behind it is known only as a low and a high (a count that cuts off or rounds to it).
   */
  | 'rounded_in_source';

export type ReasonCode =
  | 'one_member'
  | 'part_missing'
  | 'mixed_years'
  | 'no_town_list'
  | 'town_without_rate'
  | 'two_records_one_figure'
  | 'part_withheld'
  | 'rate_only'
  | 'union_outside_group'
  | 'union_values_disagree'
  | null;

export interface SourceRef {
  readonly file: string;
  readonly sha256: string | null;
  readonly label: string;
  /**
   * Set only when `file` is our committed extract of a larger state file (the state test rows):
   * the extract's own sha256. `sha256` is then the full download's hash, which the label names.
   */
  readonly extract_sha256?: string;
}

export interface CompareCell {
  readonly state: CellState;
  readonly value: number | null;
  readonly low: number | null;
  readonly high: number | null;
  readonly reason: ReasonCode;
  readonly notes: readonly CellNote[];
  /** "2025-26" for school years, "FY2026" for money. */
  readonly year: string | null;
  /** For enrollment cells; [] otherwise. */
  readonly schools: readonly SchoolRef[];
  /** How many of `schools` are hidden. */
  readonly withheld_schools?: number;
  /** With note `union_in_other_groups`. */
  readonly other_groups?: readonly number[];
  /**
   * The source of this one figure. When set it overrides the row's `source`; read
   * `cell.source ?? row.source`. Spending cells set it (each member's figure comes from its own file).
   */
  readonly source?: SourceRef | null;
}

export interface CompareRow {
  readonly id: string;
  readonly heading: HeadingId;
  readonly label: string;
  readonly unit: CompareRowDef['unit'];
  readonly dataset: string | null;
  /** "2025-26"; null for stage 1 rows. */
  readonly school_year: string | null;
  readonly year: 'latest' | 'earlier' | null;
  /** Calendar year of the fall count, for the label. */
  readonly fall_year: number | null;
  readonly earlier_basis: EarlierBasis | null;
  readonly source: SourceRef | null;
  /** By member key. */
  readonly cells: Readonly<Record<string, CompareCell>>;
  readonly shared: readonly {
    readonly members: readonly string[];
    readonly label: string;
    readonly cell: CompareCell;
  }[];
  readonly group: CompareCell;
}

export interface GroupCompare {
  readonly number: number;
  readonly name: string;
  readonly members: readonly CompareMember[];
  readonly tech_centers: readonly string[];
  readonly headings: readonly Heading[];
  readonly rows: readonly CompareRow[];
}

export interface GroupCompareDoc {
  readonly generated: string;
  readonly groups: readonly GroupCompare[];
}

export interface CompareCoverage {
  readonly latest_file_year: number;
  readonly not_in_registry: readonly { id: string; name: string; years: readonly number[] }[];
  readonly open_without_latest_row: readonly { id: string; name: string }[];
  readonly closed_with_latest_row: readonly { id: string; name: string; closed: string }[];
  readonly no_operator: readonly {
    id: string;
    name: string;
    file_year: number;
    count: number;
    su: string | null;
    counted_in_group: number | null;
  }[];
  readonly outside_committees: readonly { id: string; name: string; operator: string; count: number }[];
  readonly skipped_rows: number;
  readonly conflicting_school_years: number;
  readonly unknown_collections: readonly string[];
  /** One entry per file with rows (chronic absence, student information, state tests). */
  readonly datasets: readonly CompareDatasetCoverage[];
}

export interface CompareDatasetCoverage {
  /** The row definitions' dataset name. */
  readonly dataset: string;
  readonly latest_file_year: number;
  readonly earlier_file_year: number | null;
  /** Schools with a row in the latest year. */
  readonly schools_latest: number;
  /** Of those, schools whose figure the state hides. */
  readonly withheld_latest: number;
  /** School ids in the file that the registry does not know, with the years they have rows. */
  readonly not_in_registry: readonly { id: string; name: string; years: readonly number[] }[];
}

export interface CompareInputs {
  readonly committees: readonly CommitteeForCompare[];
  /** The facilitators' list. */
  readonly rosterSource: SourceRef;
  readonly registry: Registry;
  readonly defs: { readonly headings: readonly Heading[]; readonly rows: readonly CompareRowDef[] };
  readonly enrollment: EnrollmentRead;
  readonly enrollmentSource: SourceRef;
  readonly chronic: ChronicRead;
  readonly chronicSource: SourceRef;
  readonly studentInfo: StudentInfoRead;
  readonly studentInfoSource: SourceRef;
  /** The state test extracts, one per file year, each with its source (warehouse/aoe-assessment/). */
  readonly assessments: readonly { readonly read: AssessmentRead; readonly source: SourceRef }[];
  readonly joint: readonly JointDistrict[];
  readonly groupingBudgets: readonly GroupingBudgets[];
  readonly taxRates: {
    readonly fiscal_year: number;
    readonly source: string;
    readonly sha256: string;
    readonly towns: readonly { readonly town: string; readonly homestead_rate?: number | null }[];
  };
  /** YYYY-MM-DD */
  readonly today: string;
  readonly generated: string;
}
