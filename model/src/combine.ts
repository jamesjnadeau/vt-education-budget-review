/**
 * The combiner: pools taxing districts into one hypothetical district and
 * compares every member town's homestead rate today with its rate pooled.
 *
 * Both sides of each comparison come from this engine's own chain (`tax.ts`),
 * never from the published rate. The engine and the Department of Taxes do not
 * agree for every district, so comparing a published "today" with a computed
 * "pooled" would mix that disagreement into the pooling effect. Holding both
 * sides to one chain means the change shown comes from pooling and the
 * assumptions listed with it, not from that disagreement.
 *
 * The rules this file keeps:
 *
 * - Membership is pooled band by band and year by year, and the weights run on
 *   the pooled counts (see `combineMembership`). Pooling is not a sum of the
 *   members' weighted membership.
 * - Only published figures are pooled. A blank in any member makes the pool
 *   blank, and the reason names the member it came from. Nothing is guessed.
 * - There is no `savings` field, as in `scenario.ts`. A town's change is a
 *   signed number, and it moves both ways with equal weight.
 * - Every assumption is a labelled register entry with its rationale.
 */

import {
  combineMembership,
  computeWeightedMembership,
  fullyPublished,
  MIXED_COUNTS_REASON,
  perPupilEducationSpending,
  type AdmYear,
  type MembershipInput,
  type MembershipResult,
  type SmallSchool,
} from './membership.ts';
import { collectBlockers, createContext, input, product, relabel, sum } from './node.ts';
import { defaultAssumptions, type Assumption } from './scenario.ts';
import { smallSchoolSlot, tag, type NodeTag } from './tags.ts';
import {
  excessSpendingInputLabels,
  townRate,
  type ExcessSpendingAdjustments,
  type TownRateResult,
  type TownTaxInput,
} from './tax.ts';
import type { Blocker, CalcNode, EngineContext, ParameterSet } from './types.ts';

export interface CombinerMember {
  /** The taxing district's slug, `ud/...` or `town/...`. Every blank is named by it. */
  readonly entity: string;
  readonly membership: MembershipInput;
  /** Published education spending (AOE EdSpend). */
  readonly education_spending: number | null;
  /** Where `education_spending` came from, for the walkthrough. */
  readonly spending_source?: string;
  /** The member's own FY2025 Act 84 decrease from the AOE worksheet; 0 when it is not listed. */
  readonly act84_decrease: number | null;
  /** The towns this member district taxes, each with its own CLA. */
  readonly towns: readonly TownTaxInput[];
}

/**
 * Pooled counts the visitor enters, for a figure some member did not publish.
 *
 * Used for the pool only, and only for a count where some member's figure is
 * null: where every member published one, their sum wins and the entry is
 * ignored. A null entry leaves the pool blocked. Each member's rate today
 * still uses its own published count.
 */
export interface CombinerPooledInputs {
  readonly state_placed_fte: number | null;
  readonly poverty_185_fpl: number | null;
  readonly english_learners: number | null;
}

export interface CombinerOptions {
  /** Applied to the members' combined published education spending; 1 is no change. */
  readonly consolidation_factor: number;
  /** The pooled district's FY2025 Act 84 decrease. The page starts it at the members' largest (Act 84 Sec. 3(g)(1)); see the assumption listed with the result. */
  readonly pooled_act84_decrease: number;
  /** Persons per square mile across the pooled district. Null leaves the sparsity weights blank. */
  readonly pooled_persons_per_square_mile: number | null;
  readonly statewide_average_per_pupil: number | null;
  /** Act 183 excess spending adjustments, applied to the pooled district only. */
  readonly adjustments?: ExcessSpendingAdjustments;
  readonly pooled_inputs?: CombinerPooledInputs;
  /**
   * Counts whose entered figure is the page's own estimate from AOE town-level
   * counts (a lower limit where counts were withheld), not a typed number. Only
   * read where a count is entered because a member did not publish one.
   */
  readonly pooled_inputs_estimated?: Partial<Record<'poverty_185_fpl' | 'english_learners', boolean>>;
  /**
   * Every district that taxes each town, keyed by town slug. A town with more
   * than one is not computed while any of them is outside the pool: its rate
   * blends those districts' rates, which this engine does not model. A town
   * that more than one member lists in its `towns` is treated the same way,
   * even if it is missing here. When every one of them is in the pool, the
   * pooled district would be the town's only district, so the town gets a
   * pooled rate and no rate today (`SHARED_TOWN_TODAY_NOTE`).
   */
  readonly town_districts: Readonly<Record<string, readonly string[]>>;
}

/**
 * Why a town every serving district joins has no rate today (`CombinerTownRow.todayNote`).
 * Public copy: the page shows it where the rate today would be.
 */
export const SHARED_TOWN_TODAY_NOTE =
  'Rate today is blank: this town pays school tax to more than one district today, so its rate mixes their rates. The rate if combined is for one district.';

export interface CombinerTownRow {
  readonly town: string;
  /** The member district that taxes this town today (the first to list it, where several do). */
  readonly district: string;
  readonly cla: number | null;
  /** The member's own rate for this town through the engine; null when it cannot be worked out. */
  readonly today: TownRateResult | null;
  /** The pooled district's rate for this town; null when it cannot be worked out. */
  readonly pooled: TownRateResult | null;
  /** Pooled billed rate less today's, per $100. Signed. */
  readonly delta: number | null;
  readonly direction: 'up' | 'down' | 'none' | null;
  /**
   * Why a side is blank, naming the member or input. Null when both sides computed, and on a
   * town with `todayNote` when its pooled rate computed.
   */
  readonly notComputable: string | null;
  /**
   * Set only on a town served by more than one district, all of them in the pool: why it has
   * no rate today (`SHARED_TOWN_TODAY_NOTE`). Its pooled rate is worked out as any town's.
   */
  readonly todayNote?: string;
}

export interface CombinerMemberResult {
  readonly entity: string;
  readonly membership: MembershipResult;
  readonly spending: CalcNode;
  readonly perPupil: CalcNode;
  /** Why `perPupil` is blank, naming this member's missing figures. Empty when it computed. */
  readonly reasons: readonly string[];
}

export interface CombinerResult {
  readonly pooled: {
    readonly membership: MembershipResult;
    readonly spending: CalcNode;
    readonly perPupil: CalcNode;
    /** Why `perPupil` is blank, naming the member each gap comes from. Empty when it computed. */
    readonly reasons: readonly string[];
  };
  readonly members: CombinerMemberResult[];
  readonly towns: CombinerTownRow[];
  /**
   * The context every node on this result was built in. A page reads node tags
   * through it (`tagOf(ctx, node)`).
   */
  readonly ctx: EngineContext;
  /**
   * Both rate trees for each town the loop computed, in `towns` order, kept even
   * when a rate is blank (the row then holds null; the tree shows what is missing).
   * A town served by more than one district has a row but no entry here, unless
   * every one of them is in the pool: then it has a pooled tree and `today` is null.
   */
  readonly townTrees: ReadonlyArray<{
    readonly town: string;
    readonly today: TownRateResult | null;
    readonly pooled: TownRateResult;
  }>;
  readonly assumptions: Assumption[];
  readonly caveats: string[];
  /**
   * The student counts used at their lower limit: for each member in order, each year
   * of the averaging window, each band, where the member's count is a lower limit.
   * Empty when there are none.
   */
  readonly lowerLimits: readonly LowerLimitCount[];
}

/** One student count the State hid, taken at the total of the towns it did publish. */
export interface LowerLimitCount {
  readonly entity: string;
  readonly fiscal_year: number;
  readonly band: 'prekindergarten' | 'kindergarten_through_5' | 'grades_6_through_8' | 'grades_9_through_12';
  readonly value: number;
}

type Band = 'prekindergarten' | 'kindergarten_through_5' | 'grades_6_through_8' | 'grades_9_through_12';

/** The § 4010(d)(1) bands, with the labels `membership.ts` uses for them. */
const BANDS: ReadonlyArray<readonly [Band, string]> = [
  ['prekindergarten', 'prekindergarten'],
  ['kindergarten_through_5', 'kindergarten through grade five'],
  ['grades_6_through_8', 'grades six through eight'],
  ['grades_9_through_12', 'grades nine through 12'],
];

type PooledCount = keyof CombinerPooledInputs;

const COUNTS: ReadonlyArray<{ readonly key: PooledCount; readonly what: string; readonly unit: 'fte' | 'pupils' }> = [
  { key: 'state_placed_fte', what: 'State-placed students (full-time equivalent)', unit: 'fte' },
  { key: 'poverty_185_fpl', what: 'pupils at or below 185 percent of the federal poverty level', unit: 'pupils' },
  { key: 'english_learners', what: 'English learner pupils', unit: 'pupils' },
];

/** Blocker kinds that withhold a value; the others only qualify one (see `node.ts`). */
const BLOCKING: ReadonlySet<Blocker['kind']> = new Set([
  'unverified_parameter',
  'missing_input',
  'undetermined_determination',
  'not_computable',
]);

/** Below this a change in a rate per $100 is float noise, not a change. */
const NO_CHANGE = 1e-9;

export function runCombiner(
  params: ParameterSet,
  members: readonly CombinerMember[],
  opts: CombinerOptions,
): CombinerResult {
  const ctx = createContext(params);
  const transitionYear = params.parameters.has('tax.transition.phase_out_share');
  const holdHarmless = params.parameters.get('membership.hold_harmless_applies')?.value === true;
  const assumptions: Assumption[] = [consolidationAssumption(opts.consolidation_factor), act84Assumption(opts)];
  const enteredCounts: string[] = [];
  const estimatedCounts: string[] = [];

  // --- Pooled membership ---------------------------------------------------
  // Every member is given every fiscal year any member reports, so a member
  // missing a year blanks that year rather than letting the sum quietly count
  // the others alone.
  const allYears = [...new Set(members.flatMap((m) => m.membership.adm_years.map((y) => y.fiscal_year)))].sort(
    (a, b) => a - b,
  );
  const poolWindow = averagingWindow(params, allYears);
  const poolReasons: string[] = [];

  // A member fed the State's long-term counts has no yearly counts to check. A pool that
  // mixes the two kinds is blank (see `combineMembership`), and says so once.
  const longTermMembers = members.filter((m) => m.membership.long_term);
  if (longTermMembers.length > 0 && longTermMembers.length < members.length) poolReasons.push(MIXED_COUNTS_REASON);
  for (const y of poolWindow) {
    for (const m of members) {
      if (m.membership.long_term) continue;
      const year = m.membership.adm_years.find((a) => a.fiscal_year === y);
      if (!year) poolReasons.push(`${m.entity} has no average daily membership for FY${y}.`);
      else poolReasons.push(...withheldBands(m.entity, year));
    }
  }

  const counts: Partial<Record<PooledCount, number | null>> = {};
  for (const { key, what, unit } of COUNTS) {
    const missing = members
      .filter((m) => m.membership[key] === null && !(key === 'state_placed_fte' && includesStatePlaced(m)))
      .map((m) => m.entity);
    if (missing.length === 0) continue; // every member published one: their sum wins
    const entered = opts.pooled_inputs?.[key] ?? null;
    counts[key] = entered;
    if (entered === null) {
      for (const entity of missing) {
        poolReasons.push(`${entity}: the count of ${what} was not published, and no pooled figure was entered.`);
      }
    } else {
      const estimated = key !== 'state_placed_fte' && opts.pooled_inputs_estimated?.[key] === true;
      (estimated ? estimatedCounts : enteredCounts).push(what);
      assumptions.push({
        key: `pooled_inputs.${key}`,
        label: estimated
          ? `Pooled ${what}, estimated from AOE town-level counts, not published`
          : `Pooled ${what}, entered on this page, not published`,
        value: entered,
        unit,
        rationale:
          `${listed(missing)} did not publish a count of ${what}, so the pooled count cannot be ` +
          (estimated
            ? `summed from the members. This figure was estimated from AOE town-level counts (a lower limit where counts were withheld), not a published district figure, and is used for the pooled `
            : `summed from the members. This figure was entered on this page, not published, and is used for the pooled `) +
          `district only. Each member’s rate today still needs its own published count, so it is ` +
          `not worked out for ${listed(missing)}. Where every member publishes a count, their sum is ` +
          `used and an entry here is ignored.`,
        userAdjustable: true,
      });
    }
  }

  const priors = members.map((m) => m.membership.prior_year_weighted_membership ?? null);
  const pooledPrior = priors.every((p): p is number => p !== null) ? priors.reduce((a, b) => a + b, 0) : null;
  if (holdHarmless) {
    members.forEach((m, i) => {
      if (priors[i] === null) poolReasons.push(priorYearReason(m.entity));
    });
  }

  if (opts.pooled_persons_per_square_mile === null) {
    poolReasons.push(
      'The pooled district’s population density (persons per square mile) is blank, so the ' +
        'sparsity and small school weights cannot be worked out.',
    );
  }

  // Every member's named schools stay schools of the pooled district. When every member has AOE's
  // published amounts, its schools are already in them, and the pool carries those amounts instead.
  const allPublished = members.length > 0 && members.every((m) => fullyPublished(m.membership.published_weights));
  const pooledSchools = allPublished
    ? []
    : poolRows(
        members.flatMap((m) =>
          numberedSchools(m.membership.small_schools).map((school) => ({ entity: m.entity, school, source: m.membership.source })),
        ),
      );
  const pooledBlankSchools = smallSchoolWeightMayApply(params, opts.pooled_persons_per_square_mile)
    ? pooledSchools.filter(({ school }) => school.average_two_year_enrollment === null)
    : [];
  for (const { entity, school } of pooledBlankSchools) poolReasons.push(blankSchoolReason(entity, school));

  const pooledMembership = blockBlankSmallSchools(
    ctx,
    combineMembership(
      ctx,
      members.map((m) => ({
        ...m.membership,
        entity: m.entity,
        adm_years: allYears.map((y) => m.membership.adm_years.find((a) => a.fiscal_year === y) ?? blankYear(y)),
      })),
      {
        entity: 'pool',
        persons_per_square_mile: opts.pooled_persons_per_square_mile,
        small_schools: pooledSchools.map(({ school }) => school),
        ...counts,
        prior_year_weighted_membership: pooledPrior,
      },
    ),
    pooledBlankSchools,
  );

  // --- Spending --------------------------------------------------------------
  // Each member's spending has its own key, as its label names the member.
  const spendingNodes = members.map((m) =>
    tag(
      ctx,
      input(ctx, `${m.entity} education spending`, m.education_spending, 'usd', {
        source: m.spending_source ?? 'published education spending',
      }),
      { step: 'spending_town', key: `spend.member.${m.entity}`, slot: null },
    ),
  );
  for (const m of members) {
    if (m.education_spending === null) poolReasons.push(spendingReason(m.entity));
  }
  // The factor's box is not a `Slot`; a page maps it to its box by the key.
  const pooledSpending = tag(
    ctx,
    product(
      ctx,
      'Pooled education spending',
      tag(ctx, sum(ctx, 'Combined published education spending', spendingNodes, 'usd'), {
        step: 'spending_town',
        key: 'spend.pooled_base',
      }),
      tag(
        ctx,
        input(ctx, 'Consolidation factor', opts.consolidation_factor, 'multiplier', {
          source: 'an assumption set on this page; 1.0 is no change',
        }),
        { step: 'spending_town', key: 'spend.factor', slot: null },
      ),
      'usd',
    ),
    { step: 'spending_town', key: 'spend.pooled' },
  );
  const pooledPerPupil = perPupilEducationSpending(ctx, pooledSpending, pooledMembership.total);
  const pooledBlank = blankReasons(poolReasons, pooledPerPupil);

  // --- Each member alone, today ---------------------------------------------
  const memberResults: CombinerMemberResult[] = members.map((m, i) => {
    const ownSchools = numberedSchools(m.membership.small_schools);
    const membership = blockBlankSmallSchools(
      ctx,
      computeWeightedMembership(ctx, { ...m.membership, entity: m.entity, small_schools: ownSchools }),
      ownBlankSchools(params, m).map((school) => ({ school, source: m.membership.source })),
    );
    const spending = spendingNodes[i] as CalcNode;
    const perPupil = perPupilEducationSpending(ctx, spending, membership.total);
    const named = [...memberMembershipReasons(params, m, holdHarmless)];
    if (m.education_spending === null) named.push(spendingReason(m.entity));
    return { entity: m.entity, membership, spending, perPupil, reasons: blankReasons(named, perPupil) };
  });

  // --- Town by town ----------------------------------------------------------
  const pooledAdjustments: ExcessSpendingAdjustments = opts.adjustments
    ? { ...opts.adjustments, weightedMembership: opts.adjustments.weightedMembership ?? pooledMembership.total }
    : {};
  const averageReason =
    opts.statewide_average_per_pupil === null
      ? ['The statewide average per pupil education spending has not been published for this year.']
      : [];

  const rows: CombinerTownRow[] = [];
  const trees = new Map<string, { town: string; today: TownRateResult | null; pooled: TownRateResult }>();
  const multiDistrictTowns: string[] = [];
  const memberSlugs = new Set(members.map((m) => m.entity));
  // Towns every serving district joins (Q30), by row index: their pooled rates are built after
  // every other town's, so no other node's id moves.
  const fullyPooled: Array<{ index: number; town: TownTaxInput }> = [];
  const seen = new Set<string>();
  // Which members list each town. Two members listing one town means it is
  // taxed by both today, so its rate blends them, whatever town_districts says.
  const listedBy = new Map<string, string[]>();
  for (const m of members) {
    for (const t of m.towns) {
      const by = listedBy.get(t.town) ?? [];
      if (!by.includes(m.entity)) by.push(m.entity);
      listedBy.set(t.town, by);
    }
  }

  members.forEach((m, i) => {
    const member = memberResults[i] as CombinerMemberResult;
    for (const town of m.towns) {
      if (seen.has(town.town)) continue; // one row per town
      seen.add(town.town);

      const servedBy = [...new Set([...(opts.town_districts[town.town] ?? []), ...(listedBy.get(town.town) ?? [])])];
      if (servedBy.length > 1 && servedBy.every((d) => memberSlugs.has(d))) {
        fullyPooled.push({ index: rows.length, town });
        rows.push({ town: town.town, district: m.entity, cla: town.cla, today: null, pooled: null, delta: null, direction: null, notComputable: null });
        continue;
      }
      if (servedBy.length > 1) {
        multiDistrictTowns.push(town.town);
        rows.push({
          town: town.town,
          district: m.entity,
          cla: town.cla,
          today: null,
          pooled: null,
          delta: null,
          direction: null,
          notComputable: `not computable yet: rate blends more than one district (${servedBy.join(', ')})`,
        });
        continue;
      }

      const today = townRate(
        ctx,
        member.perPupil,
        town,
        opts.statewide_average_per_pupil,
        {},
        { fy2025RateDecrease: m.act84_decrease, source: `${m.entity}, AOE Act 84 tax rate discount worksheet` },
      );
      const pooled = townRate(ctx, pooledPerPupil, town, opts.statewide_average_per_pupil, pooledAdjustments, {
        fy2025RateDecrease: opts.pooled_act84_decrease,
        source: POOLED_ACT84_SOURCE,
      });

      trees.set(town.town, { town: town.town, today, pooled });

      const townReasons = [...averageReason];
      if (town.cla === null) townReasons.push(`${town.town}: the common level of appraisal is not on file.`);
      const todayNamed = [...member.reasons, ...townReasons];
      if (transitionYear && m.act84_decrease === null) {
        todayNamed.push(`${m.entity}: the FY2025 Act 84 homestead rate decrease was not supplied.`);
      }
      const pooledNamed = [...pooledBlank, ...townReasons];

      const todayRate = today.billedRate.value;
      const pooledRate = pooled.billedRate.value;
      const why: string[] = [];
      if (todayRate === null) {
        why.push(`Today’s rate cannot be worked out: ${blankReasons(todayNamed, today.billedRate).join(' ')}`);
      }
      if (pooledRate === null) {
        why.push(`The pooled rate cannot be worked out: ${blankReasons(pooledNamed, pooled.billedRate).join(' ')}`);
      }

      let delta: number | null = null;
      let direction: CombinerTownRow['direction'] = null;
      if (todayRate !== null && pooledRate !== null) {
        const change = pooledRate - todayRate;
        delta = Math.abs(change) < NO_CHANGE ? 0 : change;
        direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'none';
      }

      rows.push({
        town: town.town,
        district: m.entity,
        cla: town.cla,
        today: todayRate === null ? null : today,
        pooled: pooledRate === null ? null : pooled,
        delta,
        direction,
        notComputable: why.length > 0 ? why.join(' ') : null,
      });
    }
  });

  // The pooled district would be each such town's only district: its rate there is the pooled
  // rate through the town's own CLA, as for any town. There is no rate today to compare with.
  for (const { index, town } of fullyPooled) {
    const pooled = townRate(ctx, pooledPerPupil, town, opts.statewide_average_per_pupil, pooledAdjustments, {
      fy2025RateDecrease: opts.pooled_act84_decrease,
      source: POOLED_ACT84_SOURCE,
    });
    trees.set(town.town, { town: town.town, today: null, pooled });
    const townReasons = [...averageReason];
    if (town.cla === null) townReasons.push(`${town.town}: the common level of appraisal is not on file.`);
    const blank = pooled.billedRate.value === null;
    rows[index] = {
      ...(rows[index] as CombinerTownRow),
      pooled: blank ? null : pooled,
      notComputable: blank
        ? `The pooled rate cannot be worked out: ${blankReasons([...pooledBlank, ...townReasons], pooled.billedRate).join(' ')}`
        : null,
      todayNote: SHARED_TOWN_TODAY_NOTE,
    };
  }
  const townTrees = rows.flatMap((r) => {
    const tree = trees.get(r.town);
    return tree ? [tree] : [];
  });

  const lowerLimits = lowerLimitCounts(members, poolWindow);
  if (lowerLimits.length > 0) assumptions.push(lowerLimitAssumption(lowerLimits.length));

  return {
    pooled: {
      membership: pooledMembership,
      spending: pooledSpending,
      perPupil: pooledPerPupil,
      reasons: pooledBlank,
    },
    members: memberResults,
    towns: rows,
    ctx,
    townTrees,
    assumptions,
    caveats: caveats({
      fiscalYear: params.fiscal_year,
      transitionYear,
      enteredCounts,
      estimatedCounts,
      multiDistrictTowns,
      adjustments: opts.adjustments,
      anyToday: rows.some((r) => r.today !== null),
      lowerLimits,
    }),
    lowerLimits,
  };
}

/** Each member's lower-limit counts in the window: member, year (ascending), band order. */
function lowerLimitCounts(members: readonly CombinerMember[], window: readonly number[]): LowerLimitCount[] {
  const out: LowerLimitCount[] = [];
  for (const m of members) {
    for (const fiscal_year of window) {
      const year = m.membership.adm_years.find((a) => a.fiscal_year === fiscal_year);
      if (!year) continue;
      for (const [band] of BANDS) {
        const value = year[band];
        const estimate = year.estimates?.[band];
        if (typeof estimate === 'object' && estimate !== null && estimate.lowerLimit === true && typeof value === 'number') {
          out.push({ entity: m.entity, fiscal_year, band, value });
        }
      }
    }
  }
  return out;
}

function lowerLimitAssumption(count: number): Assumption {
  return {
    key: 'adm.lower_limits',
    label: 'Student counts at their lower limit',
    value: count,
    unit: 'count',
    rationale:
      `For ${count} count${count === 1 ? '' : 's'}, the State hid a town’s student count. We used the total of the towns it did publish, ` +
      'which is the least the real count could be. Nothing was added for the hidden part. ' +
      'The real counts are higher. More students means a lower rate, so the real rates are probably lower ' +
      'than these, or the same.',
    userAdjustable: false,
  };
}

/** The years § 4001(7) averages: the last N, selected as `membership.ts` selects them. */
function averagingWindow<T>(params: ParameterSet, years: readonly T[]): readonly T[] {
  const declared = params.parameters.get('membership.long_term_membership_years')?.value;
  return years.slice(-Math.max(1, typeof declared === 'number' ? declared : years.length));
}

function blankYear(fiscal_year: number): AdmYear {
  return {
    fiscal_year,
    prekindergarten: null,
    kindergarten_through_5: null,
    grades_6_through_8: null,
    grades_9_through_12: null,
  };
}

/** True when the member's long-term counts already hold its State-placed students. */
function includesStatePlaced(m: CombinerMember): boolean {
  return m.membership.long_term?.includes_state_placed === true;
}

function withheldBands(entity: string, year: AdmYear): string[] {
  return BANDS.filter(([band]) => year[band] === null).map(
    ([, label]) =>
      `${entity}: FY${year.fiscal_year} average daily membership for ${label} is withheld or was not published.`,
  );
}

/** Named reasons a member's own weighted membership is blank. */
function memberMembershipReasons(params: ParameterSet, m: CombinerMember, holdHarmless: boolean): string[] {
  const out: string[] = [];
  if (!m.membership.long_term) {
    const window = averagingWindow(params, m.membership.adm_years);
    if (window.length === 0) out.push(`${m.entity} has no average daily membership.`);
    for (const year of window) out.push(...withheldBands(m.entity, year));
  }
  // AOE's published amounts need no density, no poverty or EL count and no school enrollment.
  const published = fullyPublished(m.membership.published_weights);
  for (const { key, what } of COUNTS) {
    if (key === 'state_placed_fte' && includesStatePlaced(m)) continue;
    if (published && key !== 'state_placed_fte') continue;
    if (m.membership[key] === null) out.push(`${m.entity}: the count of ${what} was not published.`);
  }
  if (!published && m.membership.persons_per_square_mile === null) {
    out.push(
      `${m.entity}: population density (persons per square mile) is blank, so the sparsity and ` +
        `small school weights cannot be worked out.`,
    );
  }
  for (const school of ownBlankSchools(params, m)) out.push(blankSchoolReason(m.entity, school));
  if (holdHarmless && (m.membership.prior_year_weighted_membership ?? null) === null) {
    out.push(priorYearReason(m.entity));
  }
  return out;
}

/** A school with no name is no school, as on `/model`: it is dropped, not weighted. */
function namedSchools(schools: readonly SmallSchool[]): SmallSchool[] {
  return schools.filter((s) => s.name.trim() !== '');
}

/** A named school with the row whose box its enrollment stands for (`smallSchoolSlot`). */
type NumberedSchool = SmallSchool & { readonly row: number };

/**
 * A district's named schools, each with its row: its own `row`, or else its place among the named
 * schools, as `membership.ts` numbers a school with no `row`. Numbered before any filter, so a blank
 * school keeps its place among all the schools, not among the blank ones.
 */
function numberedSchools(schools: readonly SmallSchool[]): NumberedSchool[] {
  return namedSchools(schools).map((s, i) => ({ ...s, row: s.row ?? i + 1 }));
}

/**
 * The pool's schools keep their rows (a page numbers its rows across the members). Where two share a
 * row (two members' row-1 schools), the pool's list is numbered by position instead, so no two of its
 * schools point at one box.
 *
 * Limits, for callers other than the combiner page: more than `SMALL_SCHOOL_CAP` schools given without
 * a `row` (in one member, or pooled and so renumbered) throws in `smallSchoolSlot` once a school past
 * the cap has its enrollment tagged (it earns a weight, or is blank where the weight could apply). A
 * member's list that mixes given and missing rows can repeat a slot there (`numberedSchools` numbers a
 * row-less school by its place, which may be a row another school gave); the pool renumbers such a
 * repeat, the member's own math does not. The combiner never builds such a list: row 1 carries no row
 * and is always first in its district's list, and rows 2..10 always carry theirs.
 */
function poolRows<T extends { readonly school: NumberedSchool }>(list: readonly T[]): T[] {
  const rows = new Set(list.map(({ school }) => school.row));
  if (rows.size === list.length) return [...list];
  return list.map((entry, i) => ({ ...entry, school: { ...entry.school, row: i + 1 } }));
}

/**
 * Whether a district's density is at or under the § 4010(d)(5) ceiling, so a
 * small school weight could apply. False where the density or the ceiling is
 * unknown: `membership.ts` already blocks the total on that blank.
 */
function smallSchoolWeightMayApply(params: ParameterSet, density: number | null): boolean {
  const ceiling = params.parameters.get('weights.small_school.density_ceiling')?.value;
  return typeof ceiling === 'number' && density !== null && density <= ceiling;
}

function ownBlankSchools(params: ParameterSet, m: CombinerMember): NumberedSchool[] {
  // AOE's published small-school amount already holds the district's schools.
  if (fullyPublished(m.membership.published_weights)) return [];
  if (!smallSchoolWeightMayApply(params, m.membership.persons_per_square_mile)) return [];
  return numberedSchools(m.membership.small_schools).filter((s) => s.average_two_year_enrollment === null);
}

/**
 * Closes a silent zero. `membership.ts` skips a small school whose average
 * two-year enrollment is blank: it adds no weight and no blocker, so the school
 * quietly counts for nothing. Where the weight could apply, each such school is
 * added to the total here as a blank weight instead, which blocks the total and
 * names the school. `/model` and `combineMembership` keep their own behaviour.
 */
function blockBlankSmallSchools(
  ctx: EngineContext,
  membership: MembershipResult,
  blank: ReadonlyArray<{ readonly school: NumberedSchool; readonly source: string }>,
): MembershipResult {
  if (blank.length === 0) return membership;
  // Each rebuilt total keeps the label of the one it replaces and gets a key of
  // its own: the rebuilt total adds to the old one, so both sit in one tree. A
  // school's weight goes under `school.` so no school name meets a total's key.
  const sparse = (key: string): NodeTag => ({ step: 'sparse_small', key: `sparse.blank_school.${key}` });
  const weights = blank.map(({ school, source }) =>
    tag(
      ctx,
      relabel(
        ctx,
        `Additional weighting for the small school ${school.name}`,
        // The same box as a typed school's enrollment in `membership.ts`: its own row's.
        tag(ctx, input(ctx, `${school.name} average two-year enrollment`, null, 'pupils', { source }), {
          step: 'sparse_small',
          key: 'sparse.small_school.enrollment',
          slot: smallSchoolSlot(school.row),
        }),
        'pupils',
      ),
      sparse(`school.${school.name}`),
    ),
  );
  const demographic = [...membership.demographicWeightIncrements, ...weights];
  const increments = [...membership.increments, ...weights];
  return {
    ...membership,
    increments,
    demographicWeightIncrements: demographic,
    demographicWeightTotal: tag(
      ctx,
      sum(ctx, membership.demographicWeightTotal.label, demographic, 'pupils'),
      sparse('demographic_total'),
    ),
    allWeightsTotal: tag(ctx, sum(ctx, membership.allWeightsTotal.label, increments, 'pupils'), sparse('all_weights_total')),
    beforeHoldHarmless: tag(
      ctx,
      sum(ctx, membership.beforeHoldHarmless.label, [membership.beforeHoldHarmless, ...weights], 'pupils'),
      sparse('before_floor'),
    ),
    total: tag(ctx, sum(ctx, membership.total.label, [membership.total, ...weights], 'pupils'), sparse('total')),
  };
}

function blankSchoolReason(entity: string, school: SmallSchool): string {
  return (
    `${entity}: the small school ${school.name} has no average two-year enrollment, so its ` +
    `small school weight cannot be worked out.`
  );
}

function priorYearReason(entity: string): string {
  return (
    `${entity}: the previous year’s weighted long-term membership was not supplied, and the ` +
    `hold harmless floor is in force this year.`
  );
}

function spendingReason(entity: string): string {
  return `${entity}: education spending was not published.`;
}

/**
 * Why a blank node is blank: the named reasons first, then anything they do not
 * cover. A named reason only ever describes a missing figure, so when there
 * are some, only the blockers of other kinds (an unverified parameter, an
 * undetermined decision) are added; when there are none, every blocking
 * blocker's own detail is used, so a blank is never left unexplained.
 */
function blankReasons(named: readonly string[], node: CalcNode): string[] {
  if (node.value !== null) return [];
  const blocking = collectBlockers(node).filter((b) => BLOCKING.has(b.kind));
  const extra =
    named.length > 0
      ? blocking.filter((b) => b.kind === 'unverified_parameter' || b.kind === 'undetermined_determination')
      : blocking;
  const out = [...new Set([...named, ...extra.map((b) => b.detail)])];
  return out.length > 0 ? out : [`${node.label} could not be worked out.`];
}

function listed(entities: readonly string[]): string {
  if (entities.length <= 1) return entities.join('');
  return `${entities.slice(0, -1).join(', ')} and ${entities[entities.length - 1]}`;
}

function consolidationAssumption(value: number): Assumption {
  const base = defaultAssumptions().find((a) => a.key === 'consolidation_factor');
  if (!base) throw new Error('The consolidation_factor assumption is missing from defaultAssumptions().');
  return { ...base, value };
}

/**
 * Where the pooled district's FY2025 Act 84 decrease comes from: the law's rule for a merged district, quoted from the
 * snapshot model/statute/2026-10-22/act-2024-183-secs-16-17-25.txt (a test checks the quote against it). The page starts
 * the box at the members' largest decrease; a figure typed there replaces it.
 */
const POOLED_ACT84_SOURCE =
  '2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17: “the combined district shall receive the greatest ' +
  'decrease under the section available to any of the merged districts”. The page starts the box at the largest decrease ' +
  'of the districts picked, and a figure typed there replaces it';

function act84Assumption(opts: CombinerOptions): Assumption {
  return {
    key: 'pooled_act84_decrease',
    label: 'FY2025 Act 84 homestead rate decrease for the pooled district',
    value: opts.pooled_act84_decrease,
    unit: 'rate_per_100',
    rationale:
      'The Act 84 transition decrease is a figure the Agency of Education worked out once, ' +
      'district by district, from the drop in each district’s share of long-term weighted ' +
      'membership (2024 Acts No. 84, Sec. 3(b)). A pooled district does not exist, so ' +
      'it is not on the Agency’s FY2025 worksheet. The law says what a merged district gets: ' +
      '“the combined district shall receive the greatest decrease under the section available ' +
      'to any of the merged districts” (2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts ' +
      'No. 183, Sec. 17, in effect on passage). So it starts at the largest FY2025 decrease of the ' +
      'members on the worksheet (0 when none has one), and you can change it. Each member’s rate ' +
      'today uses its own published decrease. In a year without the transition it has no effect.',
    userAdjustable: true,
  };
}

function caveats(args: {
  /** The parameter set's fiscal year: the bond note names the Act 169 date from FY2028. */
  readonly fiscalYear: number;
  readonly transitionYear: boolean;
  readonly enteredCounts: readonly string[];
  readonly estimatedCounts: readonly string[];
  readonly multiDistrictTowns: readonly string[];
  readonly adjustments: ExcessSpendingAdjustments | undefined;
  /** True when at least one town row has a rate today; only then is there a change to explain. */
  readonly anyToday: boolean;
  readonly lowerLimits: readonly LowerLimitCount[];
}): string[] {
  const out = [
    args.anyToday
      ? 'This engine’s rates can differ from the rates the Department of Taxes published for some ' +
        'districts. Where a town has both a rate today and a pooled rate here, both come from this ' +
        'engine, so the change shown comes from pooling and the assumptions listed. The published ' +
        'rate is not the starting point.'
      : 'No rate today was worked out for any town here, so no change is shown. The pooled rates ' +
        'rest on figures entered on this page, and they can differ a lot from the rates the ' +
        'Department of Taxes published. They cannot be compared with the published rates.',
    'Spending is held at the members’ combined published education spending times the ' +
      'consolidation factor. It is not a forecast of what a pooled board would budget.',
    'Sparsity and small school weights belong to the pooled district, not its members, so ' +
      'the pooled district’s population density is an input. Pooling can gain or lose those ' +
      'weights.',
  ];
  if (args.transitionYear) {
    out.push(
      'This year the Act 84 transition lowers some districts’ rates. Each member keeps its own ' +
        'decrease today. The pooled district uses the decrease set on this page. It starts at the ' +
        'largest decrease of the districts combined, because the law gives a combined district that decrease.',
    );
  }
  if (args.enteredCounts.length > 0) {
    out.push(
      `Some pooled counts were entered on this page, not published: ${listed(args.enteredCounts)}. ` +
        'They are labelled in the assumptions.',
    );
  }
  if (args.estimatedCounts.length > 0) {
    out.push(
      `Some pooled counts were estimated from AOE town-level counts, not published for the districts: ${listed(args.estimatedCounts)}. ` +
        'They are labelled in the assumptions.',
    );
  }
  if (args.multiDistrictTowns.length > 0) {
    out.push(
      `Some towns are taxed by more than one district, and their rate blends those districts’ ` +
        `rates: ${listed(args.multiDistrictTowns)}. The engine does not model that blend yet, so ` +
        `they are shown as not computable rather than given a number.`,
    );
  }
  const adj = args.adjustments;
  if (
    adj &&
    ((adj.capitalReserveFivePlusYears !== undefined && adj.capitalReserveFivePlusYears !== null) ||
      (adj.bondExclusionPreJuly2024 !== undefined && adj.bondExclusionPreJuly2024 !== null))
  ) {
    out.push(
      'The excess spending adjustments you entered (capital reserve draws, bonds approved before ' +
        `${excessSpendingInputLabels(args.fiscalYear).bondCutoffDate}) are applied to the pooled district only. Each member’s rate today is ` +
        'worked out without them.',
    );
  }
  if (args.lowerLimits.length > 0) {
    const districts = new Set(args.lowerLimits.map((l) => l.entity)).size;
    out.push(
      'Some student counts are lower limits: the State hid a town’s count, so we used the towns it did publish. ' +
        'The real counts are higher, so the pooled rates are probably lower than shown, or the same. ' +
        `Lower limits used: ${args.lowerLimits.length}, in ${districts} district${districts === 1 ? '' : 's'}.`,
    );
  }
  return out;
}
