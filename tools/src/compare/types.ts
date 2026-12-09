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
