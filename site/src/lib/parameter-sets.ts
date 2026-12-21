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
const AIR_FILE = 'fy2030-air-recommended.yaml';

export function isFoundationSet(set: Pick<SetLike, 'file'>): boolean {
  return set.file.endsWith(FOUNDATION_FILE);
}

/** The JFO/AIR recommended formula: a report's recommendation, not law. Unsigned until the owner signs it. */
export function isRecommendationSet(set: Pick<SetLike, 'file'>): boolean {
  return set.file.endsWith(AIR_FILE);
}

/**
 * A year whose property yield the General Assembly has not set yet (FY2028
 * before its yield act): the file carries the yield as an estimate, value null.
 * No published rate rests on such a year, so the per-district count leaves it
 * out; the methodology page lists it under its own heading.
 */
export function isForecastSet(set: Pick<SetLike, 'parameters'>): boolean {
  return set.parameters.some((p) => {
    if (p === null || typeof p !== 'object') return false;
    const q = p as { key?: unknown; value?: unknown };
    return q.key === 'yield.property_dollar_equivalent' && q.value === null;
  });
}

/** Unchecked and total counts over the sets the homestead calculations draw on (not the foundation formula, not a forecast year). */
export function countStatutoryParameters(sets: readonly SetLike[]): { unverified: number; total: number } {
  const counted = sets.filter((s) => !isFoundationSet(s) && !isRecommendationSet(s) && !isForecastSet(s));
  return {
    unverified: counted.reduce((n, s) => n + s.unverified_count, 0),
    total: counted.reduce((n, s) => n + s.parameters.length, 0),
  };
}

const SUFFIX_LABEL: Readonly<Record<string, string>> = {
  foundation: 'the foundation formula if it starts (not law yet)',
  'small-sparse': 'small and sparse school grants (not law yet)',
  'air-recommended': 'the AIR recommended formula (a report’s recommendation, not law)',
};

/** A set's heading text. A main year file reads "FY2027"; a suffixed file says what it is; a forecast year says its yields are not set. */
export function parameterSetLabel(set: Pick<SetLike, 'file' | 'fiscal_year'> & Partial<Pick<SetLike, 'parameters'>>): string {
  const m = /fy\d{4}-([a-z0-9-]+)\.yaml$/.exec(set.file);
  if (m === null) {
    const forecast = set.parameters !== undefined && isForecastSet({ parameters: set.parameters });
    return forecast ? `FY${set.fiscal_year} (the state has not set its yields yet)` : `FY${set.fiscal_year}`;
  }
  const suffix = m[1]!;
  const what = SUFFIX_LABEL[suffix];
  return what === undefined ? `FY${set.fiscal_year} (${suffix}.yaml)` : `FY${set.fiscal_year}, ${what}`;
}
