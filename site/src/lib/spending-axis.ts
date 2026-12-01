/**
 * Axis for the SU education-spending chart: a zero baseline and four ticks in
 * three equal gaps, each gap a round number of dollars (1, 2 or 5 times a
 * power of ten), so tick labels read cleanly. Zero-based so a few percent of
 * growth is not drawn as a steep climb.
 */
export interface SpendingAxis {
  /** Top of the axis, in dollars. */
  readonly hi: number;
  /** The four tick values, 0 first. */
  readonly ticks: readonly number[];
}

export function spendingAxis(max: number): SpendingAxis {
  if (!(max > 0)) return { hi: 3, ticks: [0, 1, 2, 3] };
  const raw = (max * 1.08) / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const gap = [1, 2, 5, 10].map((m) => m * pow).find((g) => g >= raw - 1e-9)!;
  return { hi: gap * 3, ticks: [0, gap, gap * 2, gap * 3] };
}

/** "$41.4M": a figure in millions, for labels beside points. */
export function millions(v: number, decimals = 1): string {
  return `$${(v / 1e6).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}M`;
}

/** Axis tick label: no decimals unless the gap is under a million dollars' whole steps. */
export function tickMillions(v: number, gap: number): string {
  const whole = Number.isInteger(Math.round((gap / 1e6) * 1e6) / 1e6);
  return millions(v, whole ? 0 : 1).replace('$0.0M', '$0').replace('$0M', '$0');
}
