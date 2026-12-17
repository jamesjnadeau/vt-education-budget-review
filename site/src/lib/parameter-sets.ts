/**
 * Helpers for the pages that list or total the parameter files.
 *
 * The foundation formula file holds the figures a draft law states, all unchecked.
 * Those are not "legal numbers the homestead calculations draw on", so the
 * per-district page leaves them out of its count. The methodology page lists
 * them, with a heading that says what they are.
 */

interface SetLike {
  readonly file: string;
  readonly fiscal_year: number;
  readonly unverified_count: number;
  readonly parameters: readonly unknown[];
}

const FOUNDATION_FILE = 'fy2030-foundation.yaml';

export function isFoundationSet(set: Pick<SetLike, 'file'>): boolean {
  return set.file.endsWith(FOUNDATION_FILE);
}

/** Unchecked and total counts over the sets the homestead calculations draw on (not the foundation formula). */
export function countStatutoryParameters(sets: readonly SetLike[]): { unverified: number; total: number } {
  const counted = sets.filter((s) => !isFoundationSet(s));
  return {
    unverified: counted.reduce((n, s) => n + s.unverified_count, 0),
    total: counted.reduce((n, s) => n + s.parameters.length, 0),
  };
}

const SUFFIX_LABEL: Readonly<Record<string, string>> = {
  foundation: 'the foundation formula if it starts (not law yet)',
  'small-sparse': 'small and sparse school grants (not law yet)',
};

/** A set's heading text. A main year file reads "FY2027"; a suffixed file says what it is. */
export function parameterSetLabel(set: Pick<SetLike, 'file' | 'fiscal_year'>): string {
  const m = /fy\d{4}-([a-z0-9-]+)\.yaml$/.exec(set.file);
  if (m === null) return `FY${set.fiscal_year}`;
  const suffix = m[1]!;
  const what = SUFFIX_LABEL[suffix];
  return what === undefined ? `FY${set.fiscal_year} (${suffix}.yaml)` : `FY${set.fiscal_year}, ${what}`;
}
