/**
 * The what-if tool's "Which numbers to use" picker, as plain values.
 *
 * A live year is its fiscal year ("2026"). An adjusted year ("2026-adjusted")
 * is the same parameter file, but the poverty and English-learner counts are
 * averaged over two years, the way the law says, instead of the one year AOE
 * used (AOE press release, 2026-12-11). Only years with AOE counts for both
 * that year and the year before get an adjusted option.
 */

export type Mode = { kind: 'example' } | { kind: 'live'; year: number; adjusted: boolean };

/** Years with AOE counts for the year and the year before (warehouse/aoe-weighting). */
export const ADJUSTED_YEARS: readonly number[] = [2026];

const SUFFIX = '-adjusted';

export function parseMode(value: string | null | undefined): Mode {
  if (!value || value === 'example') return { kind: 'example' };
  const adjusted = value.endsWith(SUFFIX);
  const year = Number(adjusted ? value.slice(0, -SUFFIX.length) : value);
  if (!Number.isInteger(year)) return { kind: 'example' };
  return { kind: 'live', year, adjusted: adjusted && ADJUSTED_YEARS.includes(year) };
}

export function modeValue(mode: Mode): string {
  if (mode.kind === 'example') return 'example';
  return mode.adjusted ? `${mode.year}${SUFFIX}` : String(mode.year);
}

/** The picker's live options: each year, with its adjusted option right after it. */
export function liveModeOptions(sets: ReadonlyArray<{ fiscal_year: number; label: string }>): { value: string; text: string }[] {
  const out: { value: string; text: string }[] = [];
  for (const s of sets) {
    out.push({ value: String(s.fiscal_year), text: s.label });
    if (ADJUSTED_YEARS.includes(s.fiscal_year)) {
      out.push({ value: `${s.fiscal_year}${SUFFIX}`, text: `Live: FY${s.fiscal_year} adjusted (poverty and English learner counts averaged over two years, as the law says)` });
    }
  }
  return out;
}

/**
 * The mode a district load moves the picker to. Loading a budget year sets the
 * picker to that year, but a reader already in that year's adjusted mode stays
 * in it.
 */
export function modeAfterLoad(planMode: string, current: string): string {
  const now = parseMode(current);
  if (now.kind === 'live' && now.adjusted && String(now.year) === planMode) return current;
  return planMode;
}
