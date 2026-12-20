/**
 * The rate notes for one fiscal year, keyed by town slug: built from this
 * site's rate today and the Tax table rate in combiner.json. Notes exist only
 * for combiner.json's `fiscal_year` (owner decision Q11); any other year gets
 * none.
 *
 * Kept apart from rate-residuals.ts because it runs the combiner pass
 * (combiner-rates-today.ts imports combiner-view.ts, which imports
 * rate-residuals.ts): one file each way, no import cycle.
 */
import { nameOf, type CombinerData } from '../scripts/combiner-view.ts';
import { townRatesToday } from '../scripts/combiner-rates-today.ts';
import type { RawParameterSet } from '../scripts/model-tool.ts';
import { rateResiduals, type RateResidual } from './rate-residuals.ts';

export function rateResidualsForYear(
  year: number,
  data: CombinerData,
  sets: readonly RawParameterSet[],
): ReadonlyMap<string, RateResidual> {
  if (year !== data.fiscal_year) return new Map();
  const list = rateResiduals(townRatesToday(data, sets), data, (s) => nameOf(s, data));
  return new Map(list.map((r) => [r.town, r] as const));
}
