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
  change: number | null;
  rebuild_off: boolean;
  rebuild_gap: number | null;
}
export interface DistrictCopy {
  pct_change: number | null;
  reason: string | null;
}

/** Dollars per $100 to cents per $100, one decimal, no sign. */
export function centsPer100(change: number): string {
  return (Math.abs(change) * 100).toFixed(1);
}

function pct(n: number): string {
  return `${Math.abs(n).toFixed(2)}%`;
}

/** The sentence for one town, or null when the town has no figure. It links nothing. */
export function townLine(t: TownCopy, _statewidePct?: number | null): string | null {
  if (t.change === null) return null;
  const cents = centsPer100(t.change);
  const lead = 'In FY2026, the State used one year of pupil counts where the law says to average two.';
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
  if (!t.rebuild_off || t.rebuild_gap === null) return null;
  const gap = `${t.rebuild_gap < 0 ? '−' : ''}$${Math.abs(t.rebuild_gap).toFixed(4)}`;
  return `Our rebuild of this town's published rate is off by ${gap} per $100. The change is still shown.`;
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
