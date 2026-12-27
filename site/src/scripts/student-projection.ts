/**
 * "Our projection": the change in students the new-formula card can use in
 * place of today's counts. Pure, no DOM; the numbers come from
 * `site/src/generated/town-projections.json` (tools/src/projection/site-data.ts).
 *
 * The page's own student boxes stay as they are. What this gives is a change:
 * projected students over AOE's count for the budget year loaded, for the
 * picked districts added together. If the reader edits a box, the same change
 * applies to the edited count.
 */

import { FOUNDATION_YEARS, type FoundationYear } from '@vt-budget/model';

import type { Mode } from './adjusted-mode.ts';

type BaseYear = '2025' | '2026' | '2027';

/** `town-projections.json`. */
export interface TownProjections {
  readonly start: { readonly fiscal_year: number; readonly status: string };
  readonly years: readonly number[];
  readonly districts: Readonly<
    Record<
      string,
      {
        readonly base: Readonly<Record<BaseYear, number | null>>;
        readonly students: Readonly<Record<string, { readonly mid: number; readonly low: number; readonly high: number }>>;
      }
    >
  >;
  readonly ranges: ReadonlyArray<{ readonly below: number | null; readonly by_years_ahead: readonly number[] }>;
}

type ByYear = Readonly<Record<FoundationYear, number>>;

export type ProjectionOffer =
  | {
      readonly ok: true;
      /** AOE's count for the districts in the budget year loaded. */
      readonly base: number;
      /** Projected students over `base`. */
      readonly factor: ByYear;
      readonly low: ByYear;
      readonly high: ByYear;
    }
  | { readonly ok: false; readonly reason: string };

/** The projection a result was built on, and the page's own count it was applied to. */
export interface ProjectionInUse {
  readonly offer: Extract<ProjectionOffer, { ok: true }>;
  readonly today: number;
}

export const NO_DISTRICT_REASON = 'Load a district first to use our projection.';
export const YEAR_REASON = 'Our projection works with budget years 2025 to 2027.';
export const noProjectionReason = (name: string): string => `We have no projection for ${name}.`;

/** Below this many students today, one number would say more than we know. */
export const RANGE_ONLY_BELOW = 100;

const isBaseYear = (year: number | null): year is 2025 | 2026 | 2027 => year === 2025 || year === 2026 || year === 2027;
const byYear = (f: (year: FoundationYear) => number): ByYear =>
  Object.fromEntries(FOUNDATION_YEARS.map((y) => [y, f(y)])) as Record<FoundationYear, number>;

/** The change in students for these districts together, or why there is none. */
export function offerProjection(
  data: TownProjections | null,
  districts: readonly string[],
  budgetYear: number | null,
  labelOf: (slug: string) => string,
): ProjectionOffer {
  if (districts.length === 0) return { ok: false, reason: NO_DISTRICT_REASON };
  if (!isBaseYear(budgetYear)) return { ok: false, reason: YEAR_REASON };
  let base = 0;
  const rows: Array<TownProjections['districts'][string]> = [];
  for (const slug of districts) {
    const row = data?.districts[slug];
    const count = row?.base[String(budgetYear) as BaseYear] ?? null;
    if (row === undefined || count === null || count <= 0) return { ok: false, reason: noProjectionReason(labelOf(slug)) };
    rows.push(row);
    base += count;
  }
  const { ranges, start } = data as TownProjections;
  const misses = (ranges.find((r) => r.below === null || base < r.below) as TownProjections['ranges'][number]).by_years_ahead;
  const total = (year: FoundationYear, which: 'mid' | 'low' | 'high'): number =>
    rows.reduce((n, r) => n + (r.students[String(year)] as { mid: number; low: number; high: number })[which], 0) / base;
  const miss = (year: FoundationYear): number => misses[year - start.fiscal_year - 1] as number;
  return {
    ok: true,
    base,
    factor: byYear((y) => total(y, 'mid')),
    low: byYear((y) => total(y, 'low') * (1 - miss(y))),
    high: byYear((y) => total(y, 'high') * (1 + miss(y))),
  };
}

type Offer = Extract<ProjectionOffer, { ok: true }>;

/** Projected students for a count of `today`. `mid` is null for a group too small for one number. */
export function projectedCounts(offer: Offer, year: FoundationYear, today: number): { mid: number | null; low: number; high: number } {
  const rangeOnly = Math.min(offer.base, today) < RANGE_ONLY_BELOW;
  return { mid: rangeOnly ? null : today * offer.factor[year], low: today * offer.low[year], high: today * offer.high[year] };
}

/** A projected count as we show it everywhere: 100 or more to the nearest 10; fewer to the nearest one. */
export const roundedStudents = (n: number): number => (n >= 100 ? Math.round(n / 10) * 10 : Math.round(n));
const words = (n: number): string => roundedStudents(n).toLocaleString('en-US');

export interface StudentsLine {
  /** True when the group is too small for one number of students. */
  readonly rangeOnly: boolean;
  readonly main: string;
  readonly range: string;
}

/** The card's two lines on students. `today` is the page's own count, edits included. */
export function studentsLine(offer: Offer, year: FoundationYear, today: number): StudentsLine {
  const { mid, low, high } = projectedCounts(offer, year, today);
  const now = `(${Math.round(today).toLocaleString('en-US')} today)`;
  if (mid === null) {
    return {
      rangeOnly: true,
      main: `Students in ${year}: likely between ${words(low)} and ${words(high)} ${now}`,
      range: 'This is too few students for one number. Small groups are hard to project.',
    };
  }
  return {
    rangeOnly: false,
    main: `Students in ${year}: about ${words(mid)} ${now}`,
    range: `Likely between ${words(low)} and ${words(high)}. In past tests, about 4 out of 5 landed in a range this wide.`,
  };
}

export interface SourceState {
  readonly projected: boolean;
  readonly disabled: boolean;
  /** Why the projection cannot be picked; empty when it can. */
  readonly status: string;
  readonly offer: Offer | null;
}

/** What the switch shows, from what the reader picked and whether there is a projection for what is loaded. */
export function sourceState(wanted: boolean, offer: ProjectionOffer): SourceState {
  if (!offer.ok) return { projected: false, disabled: true, status: offer.reason, offer: null };
  return { projected: wanted, disabled: false, status: '', offer: wanted ? offer : null };
}

/**
 * The foundation page's offer: one district, whose counts must be for the budget year on screen. After
 * a year change with no new load, the boxes still hold the old year's students.
 */
export function districtOffer(
  data: TownProjections | null,
  counts: { readonly district: string; readonly year: number } | null,
  mode: Mode,
  labelOf: (slug: string) => string,
): ProjectionOffer {
  if (counts === null) return { ok: false, reason: NO_DISTRICT_REASON };
  const year = mode.kind === 'live' ? mode.year : null;
  if (isBaseYear(year) && counts.year !== year) {
    return { ok: false, reason: `The student counts here are for FY${counts.year}. Load the district for FY${year} to use our projection.` };
  }
  return offerProjection(data, [counts.district], year, labelOf);
}

/** The card's option for a result: its student lines when it runs on a projection, nothing otherwise. */
export function projectionOptions(use: ProjectionInUse | null): { projection?: (year: FoundationYear) => StudentsLine } {
  return use === null ? {} : { projection: (year) => studentsLine(use.offer, year, use.today) };
}
