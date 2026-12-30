/**
 * Merger Comparisons, the rows: for one study group, each town's tax rate if
 * each supervisory union (SU) merged and if the whole group merged, under
 * today's rules and under the new foundation formula.
 *
 * Pure: plain data in, plain rows out. It runs the engine code /combiner/ uses
 * (`runCombiner`, `foundationForTowns`, `cardModel`) once per SU and once for
 * the group, and copies none of that math.
 */
import { FOUNDATION_YEARS, runCombiner, type CombinerResult, type DeflatorRecord, type FoundationYear } from '@vt-budget/model';
import type { CombinerOptions, ParameterSet } from '@vt-budget/model';

import type { PrefillSpending } from './adm-prefill.ts';
import { combinerCardOptions, combinerFy2025, foundationForTowns, type CombinerFoundation } from './combiner-foundation.ts';
import { isListed, isUsable, nameOf, plainText, pooledAct84Start, stateDensity, toMember, townDistricts, type CombinerData } from './combiner-view.ts';
import { cardModel } from './foundation-card.ts';
import { foundationOrNull, foundationSetOf, toParameterSet, type RawParameterSet } from './foundation-params.ts';
import { townRatesToday, type TownRateToday } from './combiner-rates-today.ts';
import { homesteadBaseRate, liveSets, propertyYield, publishedStatewideAverage } from './model-tool.ts';

export interface MergerSources {
  data: CombinerData;
  /** The build's parameter sets, for each town's rate today (`townRatesToday`). */
  raw: readonly RawParameterSet[];
  /** The year's set joined to the foundation set. */
  parameters: ParameterSet;
  series: DeflatorRecord | null;
  spending: Readonly<Record<string, Readonly<Record<string, PrefillSpending>>>>;
  statewideAverage: number | null;
  /** Start of the State rate box. */
  baseRate: number | null;
  /** Start of the yield box. */
  yield: number | null;
}

/** Null when the build has no parameter set for data.fiscal_year. */
export function mergerSources(
  raw: readonly RawParameterSet[],
  data: CombinerData,
  spending: MergerSources['spending'],
  series: DeflatorRecord | null,
): MergerSources | null {
  const set = liveSets([...raw]).find((s) => s.fiscal_year === data.fiscal_year);
  if (set === undefined) return null;
  const year = toParameterSet(set);
  const joined = foundationOrNull(year, foundationSetOf(raw), false, series, () => undefined);
  const parameters = joined?.parameters ?? year;
  return {
    data,
    raw,
    parameters,
    series: joined?.series ?? series,
    spending,
    statewideAverage: publishedStatewideAverage(set),
    baseRate: homesteadBaseRate(year),
    yield: propertyYield(parameters),
  };
}

export interface MergerBoxes {
  suFactor: number;
  groupFactor: number;
  /** Null when its box is blank or bad: the new-formula cells are then dashes, today's rules still show. */
  statewideRate: number | null;
  supplementalYield: number | null;
}

export interface MergerRun {
  /** Usable members, as slugs. */
  districts: string[];
  /** One district: always run at factor 1. */
  single: boolean;
  result: CombinerResult;
  foundation: CombinerFoundation;
}

export function runMerger(districts: readonly string[], factor: number, boxes: MergerBoxes, sources: MergerSources): MergerRun {
  const { data } = sources;
  const single = districts.length === 1;
  const members = districts.map((slug) => toMember(data.districts[slug]!, data, [], 'published'));
  const options: CombinerOptions = {
    consolidation_factor: single ? 1 : factor,
    pooled_act84_decrease: pooledAct84Start(districts, data).value,
    pooled_persons_per_square_mile: stateDensity(districts, data)?.density ?? null,
    statewide_average_per_pupil: sources.statewideAverage,
    pooled_inputs: { state_placed_fte: null, poverty_185_fpl: null, english_learners: null },
    town_districts: townDistricts(data),
  };
  const result = runCombiner(sources.parameters, members, options);
  const foundation = foundationForTowns(result, {
    boxes: {
      fy2025Spending: combinerFy2025(districts, sources.spending)?.value ?? null,
      statewideRate: boxes.statewideRate,
      supplementalYield: boxes.supplementalYield,
    },
    series: sources.series,
  });
  return { districts: [...districts], single, result, foundation };
}

/** A rate, or the reason there is none: `reason` is set exactly when `value` is null. */
export interface RateCell {
  value: number | null;
  reason: string | null;
}
export interface RatePair {
  su: RateCell;
  group: RateCell;
  /** Group less SU, unrounded. */
  difference: number | null;
}
export interface MergerTownRow {
  town: string;
  su: string;
  /** The rate the town's own district bills today, the same figure /combiner/ shows as its rate today. */
  rateToday: RateCell;
  today: RatePair;
  years: Readonly<Record<FoundationYear, RatePair>>;
}
export interface SuMerger {
  su: string;
  label: string;
  run: MergerRun;
  /** Usable members of this SU that are not in the group. */
  outside: string[];
}

export type GroupComparison =
  | { kind: 'unknown_group' }
  | { kind: 'one_district'; number: number; name: string; district: string }
  | { kind: 'ready'; number: number; name: string; group: MergerRun; leftOut: string[]; sus: SuMerger[]; rows: MergerTownRow[] };

export const REASON_SECOND_DISTRICT = 'A school district outside this merger also taxes this town, so its rate can’t be shown as one number.';
export const REASON_NO_CLA = 'We have no common level of appraisal on file for this town.';
export const REASON_NO_RATE_TODAY = 'This town pays school tax to more than one district today, so it has no single rate today.';
export const REASON_NO_RATE_TODAY_OTHER = 'We could not work out today’s rate for this town.';
export const REASON_NOT_READY = 'The new formula’s numbers are not ready to show.';

const blockedCard = (run: MergerRun): boolean => {
  const built = run.foundation.district ?? run.foundation.towns[0]?.foundation;
  if (built === undefined) return true;
  return cardModel(built, 2034, new Set(), combinerCardOptions(run.foundation)).blocked !== 'none';
};

/** Why a town has no rate under today's rules in this run. */
function todayReason(run: MergerRun, town: string, data: CombinerData): string {
  const row = run.result.towns.find((r) => r.town === town);
  const others = (data.towns[town]?.districts ?? []).filter((d) => isListed(d, data) && !run.districts.includes(d));
  if (others.length > 0) return REASON_SECOND_DISTRICT;
  if (row === undefined || row.cla === null) return REASON_NO_CLA;
  return plainText(row.notComputable ?? 'not worked out', data);
}

function todayCell(run: MergerRun, town: string, data: CombinerData): RateCell {
  const value = run.result.towns.find((r) => r.town === town)?.pooled?.billedRate.value ?? null;
  return value === null ? { value: null, reason: todayReason(run, town, data) } : { value, reason: null };
}

function yearCell(run: MergerRun, town: string, year: FoundationYear, blocked: boolean, today: RateCell, data: CombinerData): RateCell {
  if (today.value === null) return { value: null, reason: today.reason };
  if (blocked) return { value: null, reason: REASON_NOT_READY };
  const value = run.foundation.towns.find((t) => t.town === town)?.foundation.years[year].billedRate.value ?? null;
  if (value === null) {
    const why = run.foundation.towns.find((t) => t.town === town)?.foundation.years[year].billedRate.blockers[0]?.detail;
    return { value: null, reason: why === undefined ? REASON_NOT_READY : plainText(why, data) };
  }
  return { value, reason: null };
}

const pair = (su: RateCell, group: RateCell): RatePair => ({
  su,
  group,
  difference: su.value !== null && group.value !== null ? group.value - su.value : null,
});

const andNames = (slugs: readonly string[], data: CombinerData): string => {
  const n = slugs.map((s) => nameOf(s, data));
  return n.length <= 1 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
};

const todayCache = new WeakMap<MergerSources, ReadonlyMap<string, TownRateToday>>();
/** Every town's rate today, worked out once for these sources. */
function ratesToday(sources: MergerSources): ReadonlyMap<string, TownRateToday> {
  let m = todayCache.get(sources);
  if (m === undefined) {
    m = townRatesToday(sources.data, sources.raw);
    todayCache.set(sources, m);
  }
  return m;
}

function rateTodayCell(town: string, sources: MergerSources): RateCell {
  const have = ratesToday(sources).get(town);
  if (have !== undefined) return { value: have.billed, reason: null };
  const districts = (sources.data.towns[town]?.districts ?? []).filter((d) => isListed(d, sources.data));
  return { value: null, reason: districts.length > 1 ? REASON_NO_RATE_TODAY : REASON_NO_RATE_TODAY_OTHER };
}

export function compareMergers(groupNumber: number, boxes: MergerBoxes, sources: MergerSources): GroupComparison {
  const { data } = sources;
  const g = data.groupings.find((x) => x.number === groupNumber);
  if (g === undefined) return { kind: 'unknown_group' };
  const usable = (slug: string): boolean => slug in data.districts && isListed(slug, data) && isUsable(data.districts[slug], 'published', data);
  const members = g.members.filter(usable);
  const leftOut = g.members.filter((m) => !usable(m));
  if (members.length === 0) return { kind: 'unknown_group' };
  if (members.length === 1) return { kind: 'one_district', number: g.number, name: g.name, district: members[0]! };

  const group = runMerger(members, boxes.groupFactor, boxes, sources);
  const groupBlocked = blockedCard(group);

  const suOf = (d: string): string => data.districts[d]?.su ?? d;
  const suSlugs = [...new Set(members.map(suOf))];
  const sus: SuMerger[] = suSlugs.map((su) => {
    const all = (data.sus[su]?.districts ?? members.filter((d) => suOf(d) === su)).filter(usable);
    const run = runMerger(all, boxes.suFactor, boxes, sources);
    return { su, label: data.sus[su]?.label ?? `Supervisory union of ${andNames(members.filter((d) => suOf(d) === su), data)}`, run, outside: all.filter((d) => !members.includes(d)) };
  });
  const suBlocked = new Map(sus.map((s) => [s.su, blockedCard(s.run)] as const));

  const rows: MergerTownRow[] = [];
  for (const s of sus) {
    // The group's towns this SU's group members tax. A town two SUs share is listed under each.
    const own = new Set(members.filter((d) => suOf(d) === s.su).flatMap((d) => data.districts[d]!.towns));
    for (const row of group.result.towns) {
      if (!own.has(row.town)) continue;
      const town = row.town;
      const todaySu = todayCell(s.run, town, data);
      const todayGroup = todayCell(group, town, data);
      const years = Object.fromEntries(
        FOUNDATION_YEARS.map((y) => [
          y,
          pair(yearCell(s.run, town, y, suBlocked.get(s.su) === true, todaySu, data), yearCell(group, town, y, groupBlocked, todayGroup, data)),
        ]),
      ) as Record<FoundationYear, RatePair>;
      rows.push({ town, su: s.su, rateToday: rateTodayCell(town, sources), today: pair(todaySu, todayGroup), years });
    }
  }
  return { kind: 'ready', number: g.number, name: g.name, group, leftOut, sus, rows };
}
