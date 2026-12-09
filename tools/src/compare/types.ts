/** Shared types for the group comparison document. Design: docs/superpowers/specs/2026-12-08-group-comparison-page-design.md. */

export type HeadingId = 'who' | 'chances' | 'doing' | 'help' | 'staff' | 'money';

export type RowSource =
  | 'pupils_live_here'
  | 'enrollment_latest'
  | 'enrollment_earlier'
  | 'education_spending'
  | 'homestead_rate'
  | 'not_loaded'
  | 'state_does_not_publish';

export type Timing = 'fall' | 'full_year';

export interface CompareRowDef {
  readonly id: string;
  readonly heading: HeadingId;
  readonly label: string;
  readonly source: RowSource;
  /** VED dataset name, for `not_loaded` rows. */
  readonly dataset: string | null;
  /** Required for `enrollment_*` rows. */
  readonly timing: Timing | null;
  readonly unit: 'count' | 'dollars' | 'rate';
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
