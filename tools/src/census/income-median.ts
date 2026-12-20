/**
 * Pure helpers for a COMBINED case (Granville-Hancock): a median household
 * income and a margin of error for several towns taken together.
 *
 * A median cannot be summed or averaged across towns. The combined median is
 * the 50th-percentile household of the pooled households, found from the
 * SUMMED income brackets by linear interpolation inside the bracket that holds
 * it. Summing across towns is the caller's job; this takes one list of
 * brackets.
 *
 * Bracket bounds are continuous: "$10,000 to $14,999" is lower 10000, upper
 * 15000, the way the Census Bureau's own grouped-data median treats it.
 *
 * THIS IS AN APPROXIMATION. It assumes households spread evenly inside a
 * bracket. It runs within about 1% of the published median for most towns, but
 * is off by several percent where a town has few households or an uneven
 * spread (docs/economics/income-brackets.md has the measured error). The ACS
 * publishes B19013 from finer-grained data than the 16 brackets, so a
 * single town's published median is the better number whenever a case is one
 * town.
 */

export interface IncomeBracket {
  readonly lower: number;
  /** null for the open-ended top bracket. */
  readonly upper: number | null;
  readonly households: number;
}

/**
 * Median household income from income brackets, or null when there is none to
 * give: no households, or the 50th-percentile household is in the open-ended
 * top bracket (no upper bound to interpolate to). Never a made-up number.
 *
 * The first bracket whose running total reaches half the households holds the
 * median, so a median that lands exactly on a seam is that seam, not the
 * middle of an empty gap.
 */
export function combinedMedianFromBrackets(brackets: readonly IncomeBracket[]): number | null {
  const sorted = [...brackets].sort((a, b) => a.lower - b.lower);
  for (const b of sorted) {
    if (!Number.isFinite(b.households) || b.households < 0) {
      throw new Error(`Bracket starting at ${b.lower} has ${b.households} households; a count is needed.`);
    }
  }
  const total = sorted.reduce((n, b) => n + b.households, 0);
  if (total <= 0) return null;

  const half = total / 2;
  let before = 0;
  for (const b of sorted) {
    if (b.households > 0 && before + b.households >= half) {
      if (b.upper === null) return null;
      return b.lower + ((half - before) / b.households) * (b.upper - b.lower);
    }
    before += b.households;
  }
  return null;
}

/**
 * Margin of error of a SUM of ACS estimates: the square root of the sum of the
 * squared margins. Null if any margin is null (one unknown margin makes the
 * sum's margin unknown; it is not guessed) or if there are none.
 */
export function sumMargins(moes: readonly (number | null)[]): number | null {
  if (moes.length === 0 || moes.some((m) => m === null)) return null;
  return Math.sqrt((moes as number[]).reduce((s, m) => s + m * m, 0));
}
