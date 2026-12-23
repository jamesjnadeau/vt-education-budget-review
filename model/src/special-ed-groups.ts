/**
 * Special education counts by AIR's four cost groups, from federal IDEA child counts.
 *
 * AIR's foundation formula weights students with disabilities in four groups
 * (low, medium, high, very high). Vol. IV Exhibit 12 (p. 37) sorts the 13
 * federal disability types into those groups ("Funding Category Based on
 * Study") and also gives the Act 73 category (A, B or C) of each type. IDEA
 * Part B reports the same 13 types, so a federal count by type can be sorted
 * into AIR's groups. For Vermont as a whole, ages 5 to 21, 2024-25, that
 * gives 58.0 / 11.9 / 28.9 / 1.2 percent against Exhibit 13's 57.9 / 12.0 / 28.9 / 1.2.
 *
 * The district files hide small counts. A hidden cell is a count of at least 1
 * (a zero is printed as 0), and nothing says how big it is. So a district's
 * count in a group is a RANGE, never a number, unless every cell in the group
 * is visible. The lower end is also a count the district certainly has, so it
 * can sit in an "at least" figure (see air-formula.ts) without overstating.
 *
 * Pure: no I/O. The mapping below is transcribed from the report's extracted
 * text, not read in a PDF viewer, and has not been signed off by the owner as a
 * parameter is; it is not a statutory value and the engine does not read it.
 */

export const DISABILITY_TYPES = [
  'autism',
  'deaf_blindness',
  'developmental_delay',
  'emotional_disturbance',
  'hearing_impairment',
  'intellectual_disability',
  'multiple_disabilities',
  'orthopedic_impairment',
  'other_health_impairment',
  'specific_learning_disability',
  'speech_or_language_impairment',
  'traumatic_brain_injury',
  'visual_impairment',
] as const;
export type DisabilityType = (typeof DISABILITY_TYPES)[number];

export const AIR_GROUPS = ['low', 'medium', 'high', 'very_high'] as const;
export type AirGroup = (typeof AIR_GROUPS)[number];

export const ACT73_CATEGORIES = ['A', 'B', 'C'] as const;
export type Act73Category = (typeof ACT73_CATEGORIES)[number];

/**
 * AIR Vol. IV Exhibit 12, "Average Costs by Disability Category", p. 37.
 * AIR's names differ from IDEA's for two types: AIR "Developmental Disability"
 * is IDEA "Developmental delay"; AIR "Deaf Hard of Hearing" is IDEA "Hearing impairment".
 */
export const AIR_EXHIBIT_12_SOURCE =
  'AIR, Education Finance in Vermont: Refining the Act 73 Foundation Formula, Vol. IV, Exhibit 12 (p. 37), columns "Funding Category Based on Study" and "Act 73 Category"';

export const TYPE_GROUPS: Readonly<Record<DisabilityType, { readonly air: AirGroup; readonly act73: Act73Category }>> = {
  specific_learning_disability: { air: 'low', act73: 'A' },
  speech_or_language_impairment: { air: 'low', act73: 'A' },
  other_health_impairment: { air: 'low', act73: 'B' },
  developmental_delay: { air: 'medium', act73: 'B' },
  visual_impairment: { air: 'medium', act73: 'C' },
  traumatic_brain_injury: { air: 'medium', act73: 'C' },
  autism: { air: 'high', act73: 'C' },
  hearing_impairment: { air: 'high', act73: 'C' },
  orthopedic_impairment: { air: 'high', act73: 'C' },
  emotional_disturbance: { air: 'high', act73: 'B' },
  intellectual_disability: { air: 'high', act73: 'B' },
  deaf_blindness: { air: 'very_high', act73: 'C' },
  multiple_disabilities: { air: 'very_high', act73: 'C' },
};

/** AIR Vol. IV Exhibit 13 (p. 38): share of statewide students with disabilities, percent. */
export const AIR_EXHIBIT_13_SHARES: Readonly<Record<AirGroup, number>> = {
  low: 57.9,
  medium: 12.0,
  high: 28.9,
  very_high: 1.2,
};

/** One federal cell: a count, or the reason there is none. */
export type IdeaCell = number | 'suppressed' | 'flagged' | 'not_reported';

export interface IdeaCounts {
  /** Students ages 5 to 21 with any disability. */
  readonly school_age_total: IdeaCell;
  readonly by_type: Readonly<Record<DisabilityType, IdeaCell>>;
}

export interface CountRange {
  /** Students the district certainly has in the group. */
  readonly min: number;
  /** Most it could have, or null when the file does not say. */
  readonly max: number | null;
  /** True when every cell in the group is visible, so min equals max. */
  readonly exact: boolean;
}

export interface GroupRanges {
  readonly groups: Readonly<Record<AirGroup, CountRange>>;
  /** False when the hidden cells cannot fit in what the total leaves over: the file disagrees with itself. */
  readonly consistent: boolean;
}

/** The least a hidden cell can be. A suppressed cell is a count of 1 or more; the other codes say nothing. */
function leastIn(cell: IdeaCell): number {
  return cell === 'suppressed' ? 1 : 0;
}

function visible(cell: IdeaCell): cell is number {
  return typeof cell === 'number';
}

export function groupRanges(counts: IdeaCounts): GroupRanges {
  const cells = DISABILITY_TYPES.map((t) => ({ type: t, group: TYPE_GROUPS[t].air, cell: counts.by_type[t] }));
  const shown = cells.reduce((n, c) => n + (visible(c.cell) ? c.cell : 0), 0);
  const hidden = cells.filter((c) => !visible(c.cell));
  const hiddenLeast = hidden.reduce((n, c) => n + leastIn(c.cell), 0);
  const total = counts.school_age_total;
  const leftOver = visible(total) ? total - shown : null;
  const consistent = leftOver === null || leftOver >= hiddenLeast;

  const groups = {} as Record<AirGroup, CountRange>;
  for (const g of AIR_GROUPS) {
    const inGroup = cells.filter((c) => c.group === g);
    const seen = inGroup.reduce((n, c) => n + (visible(c.cell) ? c.cell : 0), 0);
    const hiddenHere = inGroup.filter((c) => !visible(c.cell));
    if (hiddenHere.length === 0) {
      groups[g] = { min: seen, max: seen, exact: true };
      continue;
    }
    const min = seen + hiddenHere.reduce((n, c) => n + leastIn(c.cell), 0);
    const leastElsewhere = hiddenLeast - hiddenHere.reduce((n, c) => n + leastIn(c.cell), 0);
    const max = leftOver === null || !consistent ? null : seen + leftOver - leastElsewhere;
    groups[g] = { min, max, exact: false };
  }
  return { groups, consistent };
}

/** Statewide (or any complete) counts by type to AIR's groups. Every cell must be a count. */
export function groupTotals(byType: Readonly<Record<DisabilityType, number>>): Record<AirGroup, number> {
  const out: Record<AirGroup, number> = { low: 0, medium: 0, high: 0, very_high: 0 };
  for (const t of DISABILITY_TYPES) out[TYPE_GROUPS[t].air] += byType[t];
  return out;
}

/** Each group's percent of the total, to one decimal place, the way Exhibit 13 prints it. */
export function groupShares(totals: Readonly<Record<AirGroup, number>>): Record<AirGroup, number> {
  const all = AIR_GROUPS.reduce((n, g) => n + totals[g], 0);
  const out = {} as Record<AirGroup, number>;
  for (const g of AIR_GROUPS) out[g] = all === 0 ? 0 : Math.round((totals[g] / all) * 1000) / 10;
  return out;
}

/**
 * The four lower bounds in the order the AIR formula's typed counts take them
 * (low, medium, high, very high). Safe to use as an "at least" figure.
 */
export function airLowerBounds(counts: IdeaCounts): [number, number, number, number] {
  const r = groupRanges(counts).groups;
  return [r.low.min, r.medium.min, r.high.min, r.very_high.min];
}
