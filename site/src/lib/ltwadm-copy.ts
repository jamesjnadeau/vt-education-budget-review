/**
 * Plain-words copy for the FY2026 LTWADM page and the one-line notes on SU and
 * town pages (AGENT.md: 5th-grade reading level). Every sentence says "may
 * have". None says anyone was overcharged.
 *
 * Sign: `change` is the rate with the two-year average minus the rate as AOE
 * set it, in dollars per $100 of assessed value. Positive means the rate would
 * have been higher with the average.
 */

/**
 * Only the fields the copy reads. The full shapes (TownCopy, DistrictCopy) live in
 * tools/src/ltwadm-correction.ts; they satisfy these. Declared here so the site's typecheck
 * does not pull the tools importers in with it.
 */
export interface TownCopy {
  published_billed: number | null;
  change: number | null;
  rebuild_off: boolean;
  blended: boolean;
  billed_gap: number | null;
}
export interface DistrictCopy {
  pct_change: number | null;
  reason: string | null;
  over_threshold_as_administered?: boolean | null;
  over_threshold_two_year?: boolean | null;
}

/**
 * A short note for a district the two-year count moves across the excess spending line, else null.
 * A district over the line both ways, or under it both ways, gets nothing.
 */
export function spendingLineNote(d: DistrictCopy): string | null {
  const was = d.over_threshold_as_administered;
  const now = d.over_threshold_two_year;
  if (was === false && now === true) return 'With the two-year count this district would have gone over the spending line.';
  if (was === true && now === false) return 'With the two-year count this district would have dropped under the spending line.';
  return null;
}

/** Dollars per $100 to cents per $100, one decimal, no sign. */
export function centsPer100(change: number): string {
  return (Math.abs(change) * 100).toFixed(1);
}

function pct(n: number): string {
  return `${Math.abs(n).toFixed(2)}%`;
}

/** Plain statement of the error, said on town lines and SU lines. Names both groups; says one year, not two. */
export const LEAD =
  'In FY2026, the State used one year of counts of students from low-income families and English learners, where the law says to average two years.';

/** The sentence for one town, or null when the town has no figure. It links nothing. */
export function townLine(t: TownCopy, _statewidePct?: number | null): string | null {
  if (t.change === null) return null;
  const cents = centsPer100(t.change);
  const lead = LEAD;
  if (cents === '0.0') {
    return `${lead} With the average, this town's tax rate may have been about the same.`;
  }
  const dir = t.change > 0 ? 'higher' : 'lower';
  return `${lead} With the average, this town's tax rate may have been about ${cents} cents per $100 ${dir}.`;
}

/**
 * Where a district's weighted student count would have landed with the two-year
 * average, beside the state's. `statewidePct` is null when we can't work out
 * the state's total; then we say so and never compare against 0.
 */
export function districtComparison(d: DistrictCopy, statewidePct: number | null): string {
  if (d.pct_change === null) {
    return `We can't check this district yet. ${d.reason ?? ''}`.trim();
  }
  const own = d.pct_change;
  const dirOf = (n: number) => (n > 0 ? 'up' : 'down');
  const alone =
    own === 0 ? 'Its count would have stayed the same' : `Its count would have gone ${dirOf(own)} ${pct(own)}`;
  if (statewidePct === null) {
    return `${alone}. We can't compare it with the state's change yet.`;
  }
  const a = Number(Math.abs(own).toFixed(2));
  const s = Number(Math.abs(statewidePct).toFixed(2));
  const sameWay = Math.sign(own) === Math.sign(statewidePct);
  if (!sameWay && own !== 0) {
    return `${alone}, while the state's would have gone ${dirOf(statewidePct)} ${pct(statewidePct)}.`;
  }
  if (a === s) return `${alone}, about the same as the state's ${pct(statewidePct)}.`;
  return `${alone}, which is ${a > s ? 'more' : 'less'} than the state's ${pct(statewidePct)}.`;
}

/** A short flag for a row whose rebuild of the published rate is off, else null. */
export function rateFlag(t: TownCopy): string | null {
  if (!t.rebuild_off || t.billed_gap === null) return null;
  const abs = Math.abs(t.billed_gap).toFixed(4);
  const gap =
    abs === '0.0000' || abs === '0.0001'
      ? 'less than $0.0002 per $100'
      : `${t.billed_gap < 0 ? '−' : ''}$${abs} per $100`;
  return `Our rebuild of this town's published rate is off by ${gap}. The change is still shown.`;
}

/** The spread of town changes in one district, or null when no town has a figure. */
export function districtRateRange(towns: readonly TownCopy[]): string | null {
  const changes = towns.map((t) => t.change).filter((c): c is number => c !== null);
  if (changes.length === 0) return null;
  const lo = Math.min(...changes);
  const hi = Math.max(...changes);
  const word = (c: number) => `${centsPer100(c)} cents ${c > 0 ? 'higher' : 'lower'}`;
  const tail = 'per $100 with the two-year average';
  if (centsPer100(lo) === '0.0' && centsPer100(hi) === '0.0') {
    return `Town rates in this district may have been about the same ${tail}.`;
  }
  if (lo < 0 && hi > 0) {
    return `Town rates in this district may have been between ${word(lo)} and ${word(hi)} ${tail}.`;
  }
  const dir = hi > 0 ? 'higher' : 'lower';
  const [a, b] = [centsPer100(lo), centsPer100(hi)].sort((x, y) => Number(x) - Number(y));
  const range = a === b ? `about ${a}` : `between ${a} and ${b}`;
  return `Town rates in this district may have been ${range} cents ${dir} ${tail}.`;
}

const MINUS = '−';
const dollars = (tenThousandths: number) => `$${(Math.abs(tenThousandths) / 1e4).toFixed(4)}`;

/**
 * The three rate figures a table row shows, built so they add up exactly: the State's published rate,
 * plus the change (rounded to 4 places), is the "two-year" rate. `change` is the model's own two-year
 * minus as-administered, applied to the published rate (our as-administered rebuild can be off from
 * the published rate; see rateFlag). Null when the row has no figure. `*_n` are the same values in
 * ten-thousandths of a dollar, for sorting.
 */
export function displayRates(t: Pick<TownCopy, 'published_billed' | 'change'>): {
  published: string;
  change: string;
  two_year: string;
  published_n: number;
  change_n: number;
  two_year_n: number;
} | null {
  if (t.change === null || t.published_billed === null) return null;
  const p = Math.round(t.published_billed * 1e4);
  const c = Math.round(t.change * 1e4);
  return {
    published: dollars(p),
    change: c > 0 ? `+${dollars(c)}` : c < 0 ? `${MINUS}${dollars(c)}` : dollars(c),
    two_year: dollars(p + c),
    published_n: p,
    change_n: c,
    two_year_n: p + c,
  };
}

/** The "district's count" cell for a town row: never a percentage when the row has no figure. */
export function countCell(t: { change: number | null; blended: boolean }, districtPct: number | null): string {
  if (t.change === null) return '—';
  if (t.blended) return 'two districts';
  if (districtPct === null) return '—';
  return `${districtPct < 0 ? MINUS : districtPct > 0 ? '+' : ''}${Math.abs(districtPct).toFixed(2)}%`;
}

/** Said once on a district header and beside each unorganized town. */
export const NO_FIGURE_NOTE =
  'AOE counts unorganized towns and gores on one year of students, not two (its LTWADM guide says so), so we did not work them out.';
