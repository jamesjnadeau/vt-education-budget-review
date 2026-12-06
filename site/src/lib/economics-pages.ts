/**
 * Plain helpers for the /economics/ pages: which routes exist, in what order the
 * towns are listed, and how a change is written in words. Pure, so the tests can
 * run them with a made-up publication.
 *
 * Rules kept here on purpose:
 * - No routes at all unless the launch gate is met (`published`).
 * - Towns are listed alphabetically by label. None comes first.
 * - A change is written as "up 21 people" or "down 2 businesses", never as a
 *   percent change. Shares are written in percentage points.
 * - The pages never say a closure "caused" anything or had an "effect".
 */
import type { CasePage, EconomicsPublication, MeasurePage } from './economics.ts';

export type EconProps = { kind: 'overview' } | { kind: 'method' } | { kind: 'case'; slug: string };

export interface EconRoute {
  params: { page: string | undefined };
  props: EconProps;
}

/** The slug the catch-all route uses for the method page. Reserved: no town may use it. */
export const METHOD_SLUG = 'method';

/** The cases in the order the overview lists them: A to Z by label. */
export function casesAlphabetical(pub: Pick<EconomicsPublication, 'cases'>): CasePage[] {
  return [...pub.cases].sort((a, b) => a.label.localeCompare(b.label) || a.slug.localeCompare(b.slug));
}

/**
 * `getStaticPaths` for site/src/pages/economics/[...page].astro. Empty when the
 * section is not published, so no page is built and nothing links to one.
 */
export function economicsPaths(pub: Pick<EconomicsPublication, 'published' | 'cases'>): EconRoute[] {
  if (!pub.published) return [];
  const slugs = casesAlphabetical(pub).map((c) => c.slug);
  if (slugs.includes(METHOD_SLUG)) throw new Error(`A case may not use the slug "${METHOD_SLUG}": it is the method page.`);
  return [
    { params: { page: undefined }, props: { kind: 'overview' } },
    { params: { page: METHOD_SLUG }, props: { kind: 'method' } },
    ...slugs.map((slug): EconRoute => ({ params: { page: slug }, props: { kind: 'case', slug } })),
  ];
}

/** "A", "A and B", "A, B and C". */
export function andList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** A small count in words ("four"), so a sentence does not start a number as a digit. Over ten it is the digits. */
export function numberWord(n: number): string {
  return Number.isInteger(n) && n >= 0 && n < NUMBER_WORDS.length ? NUMBER_WORDS[n]! : String(n);
}

/** "four", or "four or five" when the cases differ, or "three to five" when they span more than two counts. */
export function howManyWords(counts: readonly number[]): string {
  const distinct = [...new Set(counts)].sort((a, b) => a - b);
  if (distinct.length === 0) return numberWord(0);
  if (distinct.length === 1) return numberWord(distinct[0]!);
  const [lo, hi] = [distinct[0]!, distinct[distinct.length - 1]!];
  return distinct.length === 2 ? `${numberWord(lo)} or ${numberWord(hi)}` : `${numberWord(lo)} to ${numberWord(hi)}`;
}

/** Business, employer, job and registration measures are counts and are never written as percents. */
export function isBusinessMeasure(id: string): boolean {
  return /^(sos_|zbp_|dol_)/.test(id);
}

const grouped = (n: number, decimals: number) => n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** How many decimals a change needs: a whole number stays whole, others keep what they need. */
function decimalsFor(unit: MeasurePage['change_unit'], n: number): number {
  if (unit === 'dollars') return 0;
  if (unit === 'index') return 2;
  if (unit === 'points') return 1;
  return Number.isInteger(n) ? 0 : 1;
}

/**
 * A change in words: "up 21 people", "down $1,627 per pupil", "up 4.1
 * percentage points", "no change". `unitLabel` is the series file's label for the
 * measure ("people", "businesses", "per pupil", "index points", "Gini points").
 */
export function formatChange(unit: MeasurePage['change_unit'], unitLabel: string, n: number): string {
  const decimals = decimalsFor(unit, n);
  const abs = Math.abs(n);
  const rounded = Number(abs.toFixed(decimals));
  if (rounded === 0) return 'no change';
  const direction = n > 0 ? 'up' : 'down';
  const text = grouped(rounded, decimals);
  switch (unit) {
    case 'dollars':
      return `${direction} $${text}${unitLabel === 'per pupil' ? ' per pupil' : ''}`;
    case 'points':
      return `${direction} ${text} percentage points`;
    case 'index':
      return `${direction} ${text} ${unitLabel}`;
    case 'count':
      return `${direction} ${text} ${rounded === 1 ? singular(unitLabel) : unitLabel}`;
  }
}

const SINGULAR: Record<string, string> = {
  people: 'person',
  businesses: 'business',
  employers: 'employer',
  jobs: 'job',
  registrations: 'registration',
  names: 'name',
};

/** "businesses" becomes "business", "new registrations a year" becomes "new registration a year". */
function singular(label: string): string {
  return label.replace(/\b(people|businesses|employers|jobs|registrations|names)\b/, (w) => SINGULAR[w] ?? w);
}

export interface ChangeRow {
  label: string;
  years: string;
  town: string;
  comparison: string;
  sure: boolean;
}

/**
 * The side-by-side rows under a chart: the town's change and the comparison
 * towns' middle change over the same two years. Only changes that have numbers
 * get a row. A change inside the margin of error still shows its numbers, marked
 * as not sure.
 */
export function changeRows(m: MeasurePage): ChangeRow[] {
  const rows: ChangeRow[] = [];
  for (const c of m.changes) {
    if (c.kind === 'not_enough' || c.case_change === null || c.comparison_median_change === null || c.y0 === null || c.y1 === null) continue;
    rows.push({
      label: c.label,
      years: `${c.y0} to ${c.y1}`,
      town: formatChange(m.change_unit, m.unit_label, c.case_change),
      comparison: formatChange(m.change_unit, m.unit_label, c.comparison_median_change),
      sure: c.kind === 'change',
    });
  }
  return rows;
}

/** "in 2009" when only the year is on file, "on March 5, 2012" when the day is. */
export function voteWhen(v: { year: number; date: string | null }): string {
  return v.date ? `on ${voteText(v)}` : `in ${v.year}`;
}

/** One plain line under a chart's title saying what its numbers are (a share of homes is not a share of people). */
export function unitText(m: Pick<MeasurePage, 'id' | 'unit' | 'unit_label'>): string {
  switch (m.unit) {
    case 'share':
      if (m.id.startsWith('seasonal')) return 'Percent of all homes.';
      if (m.id === 'poverty_rate') return 'Percent of people living below the poverty line.';
      return 'Percent of all residents.';
    case 'rate':
      return 'Gini index: 0 means every household earns the same. 1 means one household earns it all.';
    case 'count':
      return `Number of ${m.unit_label}.`;
    case 'dollars':
      return m.unit_label === 'per pupil' ? 'Dollars per pupil, in each year\u2019s own dollars. Not adjusted for price changes.' : 'Dollars of that year, not adjusted for price changes.';
    case 'index':
      return 'Index: 1.00 means the same as the state\u2019s base rate.';
  }
}

/** The date of a vote in words, or just its year when no date is on file. */
export function voteText(v: { year: number; date: string | null }): string {
  if (!v.date) return String(v.year);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.date);
  if (!m) return String(v.year);
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${months[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}
