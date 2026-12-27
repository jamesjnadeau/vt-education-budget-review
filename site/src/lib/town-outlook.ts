/**
 * "Students in the years ahead" on a town page: our projection for one town, in
 * words and rows. Read when the page is built, from
 * `site/src/generated/town-outlook.json` (tools/src/projection/town-data.ts).
 */
import type { TownPage } from './journey.ts';
import { RANGE_ONLY_BELOW, roundedStudents } from '../scripts/student-projection.ts';

/** `town-outlook.json`. */
export interface TownOutlookData {
  readonly from_year: number;
  readonly years: readonly number[];
  readonly too_few: readonly string[];
  readonly towns: Readonly<
    Record<
      string,
      {
        readonly students: number;
        readonly with: readonly string[];
        readonly by_year: Readonly<Record<string, { readonly mid: number; readonly low: number; readonly high: number }>>;
      }
    >
  >;
}

/** The pages that carry it: the year growth is measured from, and the one after. An older page looks back, not ahead. */
export const OUTLOOK_YEARS: readonly number[] = [2026, 2027];

/**
 * Today's number (FY2026) averages the counts shown on the FY2025 and FY2026 pages. If the State hid either
 * one, printing the average beside the other would give it away, so both must be exact on their own pages.
 */
export const TODAY_RESTS_ON: readonly number[] = [2025, 2026];

/** The pages whose State count our starting number bears on: a range printed there must not be narrowed here. */
export const COUNT_YEARS: readonly number[] = [...new Set([...TODAY_RESTS_ON, ...OUTLOOK_YEARS])];

/**
 * How much of a town's count the State shows. `partly_hidden`: "at least 30". `mostly_hidden`: "4 to 40",
 * so few students that our own range would narrow the State's to a handful (owner decision, 2026-12-27).
 */
export type CountStatus = 'exact' | 'partly_hidden' | 'mostly_hidden';

export function countStatus(counts: ReadonlyArray<TownPage['students'] | undefined>): CountStatus {
  const sums = counts.map((c) => (c?.kind === 'sum' ? c.sum : null));
  if (sums.some((s) => s?.kind === 'range' && s.high !== null)) return 'mostly_hidden';
  return sums.every((s) => s?.kind === 'exact') ? 'exact' : 'partly_hidden';
}

export type TownOutlook =
  | { readonly kind: 'none'; readonly reason: string }
  | {
      readonly kind: 'projected';
      readonly lead: string;
      readonly notes: readonly string[];
      /** `about` is null in every row for a town too small for one number. */
      readonly rows: ReadonlyArray<{ readonly year: number; readonly about: string | null; readonly range: string }>;
    };

const words = (n: number): string => roundedStudents(n).toLocaleString('en-US');

/**
 * `count`: today's number is printed only when it is `exact`, and there is no projection when it is
 * `mostly_hidden`, though AOE's calculator prints a figure for these towns.
 */
export function townOutlook(data: TownOutlookData, slug: string, name: string, count: CountStatus, nameOf: (slug: string) => string): TownOutlook {
  if (count === 'mostly_hidden') return { kind: 'none', reason: `The State hides most of ${name}’s count to protect students’ privacy, so we do not project it.` };
  const countShown = count === 'exact';
  const town = data.towns[slug];
  if (town === undefined) {
    return {
      kind: 'none',
      reason: data.too_few.includes(slug) ? `${name} has too few students for us to project.` : `We do not have enough student counts for ${name} to make a projection.`,
    };
  }
  const rangeOnly = town.students < RANGE_ONLY_BELOW;
  const rows = Object.entries(town.by_year).map(([year, y]) => ({
    year: Number(year),
    about: rangeOnly ? null : words(y.mid),
    range: `${words(y.low)} to ${words(y.high)}`,
  }));
  const last = Math.max(...rows.map((r) => r.year));
  const end = town.by_year[last] as { mid: number; low: number; high: number };
  const today = Math.round(town.students).toLocaleString('en-US');
  const from = `FY${data.from_year}`;

  let lead: string;
  if (rangeOnly) {
    lead = `We project between ${words(end.low)} and ${words(end.high)} students in FY${last}.${countShown ? ` In ${from} there were ${today}.` : ''}`;
  } else {
    // Compared as the reader sees them, so "down" never sits beside two numbers that read the same.
    const change = roundedStudents(end.mid) - roundedStudents(town.students);
    const beside = change === 0 ? `, about the same as the ${today} in ${from}` : `, ${change < 0 ? 'down' : 'up'} from ${today} in ${from}`;
    lead = `We project about ${words(end.mid)} students in FY${last}${countShown ? beside : ''}. It will likely be between ${words(end.low)} and ${words(end.high)}.`;
  }

  const notes: string[] = [];
  // The small-town ranges for the later years are partly filled in, not tested, so they get no "4 out of 5".
  notes.push(
    rangeOnly
      ? 'This is too few students for one number, so we show only a range. Small towns are hard to project.'
      : 'In past tests, about 4 out of 5 towns landed in a range this wide.',
  );
  notes.push(
    countShown
      ? `The ${from} number is the State’s average of two school years, so it can differ from the count at the top of this page.`
      : 'The State hides part of this town’s count in some years to protect students’ privacy, so we do not show a number for today here.',
  );
  if (town.with.length > 0) notes.push(`We project ${name} together with ${town.with.map(nameOf).join(' and ')}, so we use the same rate of change for both.`);
  return { kind: 'projected', lead, notes, rows };
}
