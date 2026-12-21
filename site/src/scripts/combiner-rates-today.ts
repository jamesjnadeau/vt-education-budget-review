/**
 * Each town's rate today, as the combiner page works it out with the boxes as
 * the page fills them: every study group and every supervisory union pool is
 * planned and run, and each town row with a billed rate today is kept.
 *
 * The /my/ rate notes (site/src/lib/rate-residuals.ts) and the combiner's
 * published-rate test both read this, so the two pages flag the same towns
 * (owner decision Q1, docs/superpowers/specs/2026-12-20-rate-residual-notes-design.md).
 *
 * Pure: plain data in, a map out.
 */
import { runCombiner } from '@vt-budget/model';

import { liveSets, publishedStatewideAverage, toParameterSet, type RawParameterSet } from './model-tool.ts';
import { nextStatewideAverage } from './statewide-average.ts';
import { planCombiner, pooledAct84Start, readyPicks, stateDensity, type CombinerData } from './combiner-view.ts';
import type { CombinerShareState } from './combiner-share.ts';

export interface TownRateToday {
  /** The district whose row gave the rate (`ud/…` or `town/…`). */
  readonly district: string;
  /** The billed homestead rate today, per $100 of property value. */
  readonly billed: number;
}

/** The live parameter set for the combiner's year, or undefined when none is on file. */
function todaySet(data: Pick<CombinerData, 'fiscal_year'>, sets: readonly RawParameterSet[]): RawParameterSet | undefined {
  return liveSets([...sets]).find((s) => s.fiscal_year === data.fiscal_year);
}

/** The statewide-average box as the page fills it for the combiner's year, or null without a live set. */
export function todayAverage(data: Pick<CombinerData, 'fiscal_year'>, sets: readonly RawParameterSet[]): string | null {
  const set = todaySet(data, sets);
  return set ? (nextStatewideAverage(publishedStatewideAverage(set), '', null)?.field ?? '') : null;
}

/** Every pool the page offers: the study groups, then the supervisory unions. */
export function todayPools(data: CombinerData): string[][] {
  return [...data.groupings.map((g) => [...g.members]), ...Object.values(data.sus).map((s) => [...s.districts])];
}

/** The page's boxes for one pool, as it fills them on load. */
export function todayPlanState(members: readonly string[], data: CombinerData, avg: string): CombinerShareState {
  const density = stateDensity(members, data)?.density;
  return {
    year: data.fiscal_year,
    districts: [...members],
    factor: '1',
    // The page's start (Act 84 Sec. 3(g)(1)): it moves only the rate if combined, never a member's rate today.
    act84: String(pooledAct84Start(readyPicks(members, data), data).value),
    density: density === undefined ? '' : String(density),
    statePlaced: '',
    poverty: '',
    el: '',
    school: '',
    enrollment: '',
    schoolIn: '',
    avg,
    povertyEstimate: false,
    elEstimate: false,
  };
}

/**
 * Town slug -> its rate today. A town in several pools gets one rate; if two
 * pools ever disagree on it, this throws, naming the town. Empty when the
 * parameter files have no live set for `data.fiscal_year`.
 */
export function townRatesToday(data: CombinerData, sets: readonly RawParameterSet[]): ReadonlyMap<string, TownRateToday> {
  const out = new Map<string, TownRateToday>();
  const set = todaySet(data, sets);
  const avg = todayAverage(data, sets);
  if (!set || avg === null) return out;
  const params = toParameterSet(set);
  for (const members of todayPools(data)) {
    const plan = planCombiner(todayPlanState(members, data, avg), data);
    if (plan.kind !== 'ready') continue;
    for (const row of runCombiner(params, plan.members, plan.options).towns) {
      const billed = row.today?.billedRate.value;
      if (billed === null || billed === undefined) continue;
      addTownRate(out, row.town, { district: row.district, billed });
    }
  }
  return out;
}

/**
 * Adds one pool's rate for a town. The same town from a second pool must give
 * the same district and rate; otherwise this throws, naming the town.
 */
export function addTownRate(out: Map<string, TownRateToday>, town: string, rate: TownRateToday): void {
  const had = out.get(town);
  if (had && (had.billed !== rate.billed || had.district !== rate.district)) {
    throw new Error(
      `townRatesToday: ${town} gets ${had.billed} (${had.district}) in one pool and ${rate.billed} (${rate.district}) in another`,
    );
  }
  out.set(town, rate);
}
