/**
 * Pick the comparison ("earlier") year for a row. Owner decision: fall 2019 when possible,
 * avoid 2020-21. File year N is school year N-1 to N.
 *
 * Order: the anchor (fall count: file year 2020; full-year measure: 2019); then the largest
 * year within three years before the anchor; then the smallest year from 2021-22 on (file
 * year 2022) that is before `latest`; then, for full-year measures only, 2019-20 (file year
 * 2020, pandemic-affected); then 2020-21 (file year 2021); else null.
 */
import type { EarlierBasis, Timing } from './types.ts';

const ANCHOR: Record<Timing, number> = { fall: 2020, full_year: 2019 };
const FIRST_AFTER_PANDEMIC = 2022;
const WINDOW = 3;

export function pickEarlierYear(
  available: readonly number[],
  timing: Timing,
  latest: number,
): { file_year: number; basis: EarlierBasis } | null {
  const years = new Set(available.filter((y) => y < latest));
  const anchor = ANCHOR[timing];

  if (years.has(anchor)) return { file_year: anchor, basis: 'anchor' };

  let nearest: number | null = null;
  for (const y of years) if (y >= anchor - WINDOW && y <= anchor - 1 && (nearest === null || y > nearest)) nearest = y;
  if (nearest !== null) return { file_year: nearest, basis: 'earlier' };

  let after: number | null = null;
  for (const y of years) if (y >= FIRST_AFTER_PANDEMIC && (after === null || y < after)) after = y;
  if (after !== null) return { file_year: after, basis: 'after_pandemic' };

  if (timing === 'full_year' && years.has(2020)) return { file_year: 2020, basis: 'pandemic_year' };
  if (years.has(2021)) return { file_year: 2021, basis: 'pandemic_year' };
  return null;
}
