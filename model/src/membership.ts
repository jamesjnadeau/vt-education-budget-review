/**
 * Weighted long-term membership, per 16 V.S.A. § 4010.
 *
 * The structure here was corrected against the statute text snapshotted in
 * model/statute/2026-07-29/16-vsa-4010.txt. Three things about it are easy to
 * get wrong, and getting any of them wrong produces confident nonsense:
 *
 * 1. THE WEIGHTS ARE ADDITIVE, NOT MULTIPLICATIVE. § 4010(d)(6): "A school
 *    district's weighted long-term membership shall equal long-term membership
 *    plus the cumulation of the weights assigned by the Secretary under this
 *    subsection." A weight of 0.36 for grades 6-8 adds 0.36 per pupil on top of
 *    the pupil already being counted once. Treating it as a multiplier -- ADM
 *    times 0.36 -- would shrink the count rather than enlarge it.
 *
 *    The effective count per pupil is therefore 1 + the weight:
 *
 *        prekindergarten   1 - 0.54  =  0.46
 *        K-5               1 + 0     =  1.00
 *        grades 6-8        1 + 0.36  =  1.36
 *        grades 9-12       1 + 0.39  =  1.39
 *
 *    The prekindergarten line is the one that catches people. The statute says
 *    "prekindergarten—negative 0.54", which reads as though a prek pupil counts
 *    as -0.54. It does not: the pupil is already counted once, so the effective
 *    figure is 0.46 -- a prek pupil is 0.46 of a K-5 pupil. Reading it the other
 *    way flips the sign on every prekindergarten pupil in the state.
 *
 * 2. KINDERGARTEN THROUGH GRADE FIVE HAS NO WEIGHT. § 4010(d)(1) assigns grade
 *    weights only to prekindergarten, grades 6-8 and grades 9-12. K-5 is a
 *    counting category under § 4010(b)(1)(B) but carries zero, and is the
 *    baseline the other grade weights are increments against.
 *
 * 3. LONG-TERM MEMBERSHIP IS NOT A PLAIN AVERAGE. § 4001(7) defines it as the
 *    two-year average of average daily membership EXCLUDING State-placed
 *    students, plus the State-placed FTE for the most recent of the two years.
 *    State-placed students are added at their current-year count, not averaged.
 *
 * A fourth thing is date-scoped rather than permanent, and so lives in the
 * parameter files rather than in this code: § 4010(e) hold harmless floors a
 * district's weighted membership at 96.5 percent of its previous year. The
 * subsection is marked "not in effect July 1, 2025-June 30, 2029", so it binds
 * in FY2025 and is switched off for FY2026 through FY2029. Encoding that as
 * data means a back-year is computed correctly without anyone remembering to
 * special-case it.
 *
 * The prekindergarten weight is presently unverifiable: § 4010(d)(1) has a
 * version effective July 1, 2026 if the Act 73 contingency is met, in which
 * prekindergarten is repealed. That date falls inside FY2027. The parameter is
 * therefore left unverified, and this module will decline to produce a total
 * until someone establishes which version governs. That refusal is correct --
 * the answer genuinely is not known.
 */

import { demographicCounts, yearPeriod, type DemographicCountMethod, type YearPeriod } from './demographic-counts.ts';
import { applyWeight, greaterOf, input, mean, parameterNode, quotient, sum, type InputEstimate } from './node.ts';
import { smallSchoolSlot, tag, type NodeTag, type StepKey } from './tags.ts';
import type { CalcNode, EngineContext } from './types.ts';

/** Average daily membership by grade band, EXCLUDING State-placed students. */
export interface AdmYear {
  readonly fiscal_year: number;
  readonly prekindergarten: number | null;
  readonly kindergarten_through_5: number | null;
  readonly grades_6_through_8: number | null;
  readonly grades_9_through_12: number | null;
  /** Bands whose count is an estimate rather than a reported figure, with how it was worked out. */
  readonly estimates?: Readonly<Partial<Record<Band, string | InputEstimate>>>;
  /**
   * Poverty and English learner counts for this year. When any year carries
   * one, `computeWeightedMembership` takes the counts from these (see
   * `demographic_count_method`) instead of the top-level single values.
   */
  readonly poverty_185_fpl?: number | null;
  readonly english_learners?: number | null;
}

/**
 * Long-term membership by grade band as a published figure: already averaged over the
 * window (for example AOE's two-year average), not one year's count.
 */
export interface LongTermBands {
  readonly prekindergarten: number;
  readonly kindergarten_through_5: number;
  readonly grades_6_through_8: number;
  readonly grades_9_through_12: number;
}

/**
 * A district's weighted amounts as AOE published them (its FY2026 weighting file), each the extra
 * pupils one § 4010(d) weight adds, summed over the district's town rows. AOE rounds each row, so
 * recomputing them from counts times weights does not reproduce its LTWADM; taken as published,
 * long-term membership plus these is AOE's LTWADM (plan 2026-12-19-combiner-rate-today, Q42).
 *
 * Each part may be null: that part is then worked out from the counts exactly as with no
 * published amounts, and the others stay as published (plan 2026-12-20-model-matches-state).
 */
export interface PublishedWeights {
  readonly grade: {
    readonly prekindergarten: number | null;
    readonly grades_6_through_8: number | null;
    readonly grades_9_through_12: number | null;
  };
  readonly poverty: number | null;
  readonly english_learner: number | null;
  readonly sparsity: number | null;
  readonly small_school: number | null;
  /** AOE's published weighted long-term membership, for reference: the engine adds its own total. */
  readonly ltwadm: number;
  readonly source: string;
}

/** Whether every part of `w` is published (non-null): the district's weighted amounts are all AOE's. */
export function fullyPublished(w: PublishedWeights | null | undefined): boolean {
  if (!w) return false;
  return (
    w.grade.prekindergarten !== null &&
    w.grade.grades_6_through_8 !== null &&
    w.grade.grades_9_through_12 !== null &&
    w.poverty !== null &&
    w.english_learner !== null &&
    w.sparsity !== null &&
    w.small_school !== null
  );
}

/** Why a pool above the small-school density ceiling carries none of its members' small-school amounts. The ceiling is the parameter's, not a typed 55. */
export function carriedSmallSchoolAboveCeilingNote(ceiling: number): string {
  return (
    `The combined district has more than ${ceiling} people per square mile, so its small schools get no extra weight. ` +
    `The law gives that weight only where a district has ${ceiling} or fewer.`
  );
}

export interface SmallSchool {
  readonly name: string;
  /** § 4010(b)(3)(B): average enrollment of the two most recently completed school years. */
  readonly average_two_year_enrollment: number | null;
  /** The 1-based box this school was typed in; absent means "position in the list". */
  readonly row?: number;
}

export interface MembershipInput {
  readonly entity: string;
  /** Ordered oldest to newest; the two most recent are averaged. */
  readonly adm_years: readonly AdmYear[];
  /** § 4001(7)(B): State-placed FTE for the most recent year, added not averaged. */
  readonly state_placed_fte: number | null;
  /**
   * Long-term membership by band as already averaged by the State (AOE's weighting file).
   * When set, the bands are used as given and `adm_years` is not read for membership. When
   * `includes_state_placed` is true, State-placed students are already in the bands and none
   * are added.
   */
  readonly long_term?: {
    readonly bands: LongTermBands;
    readonly source: string;
    readonly includes_state_placed: boolean;
  } | null;
  readonly poverty_185_fpl: number | null;
  readonly english_learners: number | null;
  /**
   * How per-year poverty and EL counts (on `adm_years`) become the count that is
   * weighted: the statutory two-year average or AOE's newest-year-only practice.
   * Ignored when no year carries counts. Default 'two_year'.
   */
  readonly demographic_count_method?: DemographicCountMethod;
  /** § 4010(b)(2): persons per square mile within the district's boundaries. */
  readonly persons_per_square_mile: number | null;
  /** Counts that are stand-ins or suggestions, not reported figures, with how each was worked out. */
  readonly estimates?: Readonly<
    Partial<Record<'poverty_185_fpl' | 'english_learners' | 'persons_per_square_mile', string | InputEstimate>>
  >;
  readonly small_schools: readonly SmallSchool[];
  /**
   * AOE's own weighted amounts for this district. Each non-null part (prek, 6-8 and 9-12 grade
   * amounts, poverty, English learner, sparsity, small school) is one input taken as published;
   * a null part is worked out from the counts. A published grade or sparsity amount needs
   * `long_term`; a published poverty or English learner amount cannot be used with per-year
   * counts on `adm_years`. The density is read (and its input built) only when sparsity or small
   * school is worked out; a published small school weights no named school. The poverty and
   * English learner counts are always shown.
   */
  readonly published_weights?: PublishedWeights | null;
  /**
   * The members' published small-school amounts, summed, for a pool whose every member has
   * `published_weights`. Set only by `combineMembership`. Weighted only where the pooled
   * density is at or under the small-school ceiling; named schools are then not read.
   */
  readonly carried_small_school?: { readonly amount: number; readonly source: string } | null;
  /**
   * The district's actual weighted long-term membership in the previous year,
   * needed only where § 4010(e) hold harmless is in force. Supply null when it
   * is not known: in a year the floor applies, an unknown prior year makes the
   * result unknown rather than unfloored, because a floor that silently does
   * not bind is indistinguishable from one that does not exist.
   */
  readonly prior_year_weighted_membership?: number | null;
  readonly source: string;
}

export interface MembershipResult {
  readonly longTermMembership: CalcNode;
  /** The prekindergarten band's long-term membership: the node its weight increment is built on. */
  readonly prekindergartenMembership: CalcNode;
  /** The poverty count its weight is applied to (two-year average when counts are per year, else the single input). */
  readonly povertyCount: CalcNode;
  /** The English learner count its weight is applied to (same choice as `povertyCount`). */
  readonly englishLearnerCount: CalcNode;
  /** Each statutory weight, expressed as the pupils it adds. */
  readonly increments: readonly CalcNode[];
  /** The four § 4010(d)(1) grade-band increments: prek, K-5, 6-8, 9-12. */
  readonly gradeWeightIncrements: readonly CalcNode[];
  /** The remaining § 4010(d) weights: poverty, English learner, sparsity, small school. */
  readonly demographicWeightIncrements: readonly CalcNode[];
  /** Sum of the grade-band increments — extra pupils from grade weights. */
  readonly gradeWeightTotal: CalcNode;
  /** Sum of the demographic/district increments — extra pupils from those weights. */
  readonly demographicWeightTotal: CalcNode;
  /** Sum of every weight increment (grade + demographic). */
  readonly allWeightsTotal: CalcNode;
  /**
   * The plain student count entered across the averaged years, before averaging
   * and before State-placed students are added. Shown on the site so a reader
   * can see the two-year average halve it; not a statutory quantity itself.
   */
  readonly enteredHeadcountBothYears: CalcNode;
  /** Before the § 4010(e) floor. Equal to `total` in years the floor is off. */
  readonly beforeHoldHarmless: CalcNode;
  /** The § 4010(e) floor, or null in years it does not apply. */
  readonly holdHarmlessFloor: CalcNode | null;
  readonly total: CalcNode;
  /** Set only when the membership was built from `long_term` counts. */
  readonly fromLongTermCounts?: true;
  /** Set only when every weighted amount was taken as published (`fullyPublished(published_weights)`). */
  readonly fromPublishedWeights?: true;
}

/** Why a pool that mixes long-term and yearly counts is blank. */
export const MIXED_COUNTS_REASON =
  'Some of these districts have the State’s long-term counts and some have yearly counts. This page does not add the two kinds together.';

type Band = 'prekindergarten' | 'kindergarten_through_5' | 'grades_6_through_8' | 'grades_9_through_12';

/** The short band names the node tags use. */
type BandShort = 'prek' | 'k5' | 'g68' | 'g912';

const BANDS: ReadonlyArray<{
  readonly key: Band;
  readonly short: BandShort;
  readonly label: string;
  readonly weight: string;
}> = [
  { key: 'prekindergarten', short: 'prek', label: 'prekindergarten', weight: 'weights.grade.prekindergarten' },
  {
    key: 'kindergarten_through_5',
    short: 'k5',
    label: 'kindergarten through grade five',
    weight: 'weights.grade.kindergarten_through_5',
  },
  { key: 'grades_6_through_8', short: 'g68', label: 'grades six through eight', weight: 'weights.grade.6_through_8' },
  { key: 'grades_9_through_12', short: 'g912', label: 'grades nine through 12', weight: 'weights.grade.9_through_12' },
];

/** Tags one year's ADM input: the key says which band and year, the slot says which box (none for years older than the pair of boxes). */
function admTag(short: BandShort, period: YearPeriod, keyStem: string): NodeTag {
  return {
    step: 'students',
    key: `${keyStem}.${short}.${period}`,
    slot: period === 'older' ? null : `adm.${short}.${period}`,
  };
}

/**
 * Two-year average of a grade band's average daily membership.
 *
 * The window is a parameter rather than a literal 2, so a change to § 4001(7)
 * is a YAML edit. An unverified window blocks the average, because averaging
 * over the wrong number of years is simply the wrong number.
 */
function bandLongTermMembership(
  ctx: EngineContext,
  data: MembershipInput,
  bandInfo: (typeof BANDS)[number],
  blankReason?: string,
): CalcNode {
  const { key: band, short, label } = bandInfo;
  if (blankReason !== undefined) {
    return tag(ctx, input(ctx, `Long-term membership, ${label}`, null, 'pupils', { notes: [blankReason] }), {
      step: 'students',
      key: `students.band.${short}`,
      slot: null,
    });
  }
  const windowParam = ctx.parameters.parameters.get('membership.long_term_membership_years');
  const declared = typeof windowParam?.value === 'number' ? windowParam.value : null;
  const rule = parameterNode(ctx, 'membership.long_term_membership_years', 'years');

  if (data.long_term) {
    // Already averaged by the State: used as given, with the averaging rule's own
    // verification status folded in the same way as for yearly counts.
    const given = tag(
      ctx,
      input(ctx, `Long-term membership, ${label}`, data.long_term.bands[band], 'pupils', { source: data.long_term.source }),
      { step: 'students', key: `students.band_mean.${short}`, slot: null },
    );
    return tag(
      ctx,
      sum(
        ctx,
        `Long-term membership under the statutory averaging rule, ${label}`,
        [given, ruleAsZero(ctx, rule, { step: 'students', key: 'students.rule_window' })],
        'pupils',
      ),
      { step: 'students', key: `students.band.${short}` },
    );
  }

  const selected = data.adm_years.slice(-Math.max(1, declared ?? data.adm_years.length));
  const years = selected.map((y, i) =>
    tag(
      ctx,
      input(ctx, `FY${y.fiscal_year} average daily membership, ${label}`, y[band], 'pupils', {
        source: data.source,
        estimate: y.estimates?.[band],
      }),
      admTag(short, yearPeriod(i, selected.length), 'students.adm_average'),
    ),
  );

  if (years.length === 0) {
    return tag(
      ctx,
      input(ctx, `Long-term membership, ${label}`, null, 'pupils', {
        notes: ['No years of average daily membership were supplied for this district.'],
      }),
      { step: 'students', key: `students.band.${short}`, slot: null },
    );
  }

  const averaged = tag(ctx, mean(ctx, `Long-term membership, ${label}`, years, 'pupils'), {
    step: 'students',
    key: `students.band_mean.${short}`,
  });

  // Fold the rule's own verification status in without changing the arithmetic.
  return tag(
    ctx,
    sum(
      ctx,
      `Long-term membership under the statutory averaging rule, ${label}`,
      [averaged, ruleAsZero(ctx, rule, { step: 'students', key: 'students.rule_window' })],
      'pupils',
    ),
    { step: 'students', key: `students.band.${short}` },
  );
}

/**
 * Carries a parameter's blockers into a calculation while contributing nothing.
 *
 * Keyed off the node's BLOCKERS rather than its value: a rule can be perfectly
 * well established and still have no numeric value, as a boolean switch like
 * `hold_harmless_applies` does. Testing the value instead would read `false` as
 * "unknown" and null out the whole calculation.
 *
 * The copy gets its own tag (as a rule check), because it is the copy that
 * sits in the tree.
 */
function ruleAsZero(ctx: EngineContext, node: CalcNode, where: { readonly step: StepKey; readonly key: string }): CalcNode {
  const blocked = node.blockers.some((b) => b.kind !== 'contingent_parameter');
  return tag(
    ctx,
    {
      ...node,
      id: ctx.nextId(),
      label: `${node.label} (applied as a rule, contributing no pupils)`,
      value: blocked ? null : 0,
      unit: 'pupils',
      inputs: [],
    },
    { ...where, hint: 'rule_check' },
  );
}

/** § 4010(d)(4): density cutoffs (persons per square mile) between the sparsity bands. */
export const SPARSITY_DENSITY_CUTOFFS = [36, 55, 100] as const;

/** § 4010(d)(5): enrollment cutoffs between the small-school tiers. */
export const SMALL_SCHOOL_ENROLLMENT_CUTOFFS = [100, 250] as const;

/** § 4010(d)(4): the density band a district falls in, or null if none applies. */
export function sparsityBand(personsPerSquareMile: number | null): string | null {
  if (personsPerSquareMile === null) return null;
  if (personsPerSquareMile < SPARSITY_DENSITY_CUTOFFS[0]) return 'weights.sparsity.density_under_36';
  if (personsPerSquareMile < SPARSITY_DENSITY_CUTOFFS[1]) return 'weights.sparsity.density_36_to_55';
  if (personsPerSquareMile < SPARSITY_DENSITY_CUTOFFS[2]) return 'weights.sparsity.density_55_to_100';
  return null;
}

/** § 4010(d)(5): the small-school tier a school falls in, or null if none applies. */
export function smallSchoolTier(averageTwoYearEnrollment: number | null): string | null {
  if (averageTwoYearEnrollment === null) return null;
  if (averageTwoYearEnrollment < SMALL_SCHOOL_ENROLLMENT_CUTOFFS[0]) {
    return 'weights.small_school.enrollment_under_100';
  }
  if (averageTwoYearEnrollment < SMALL_SCHOOL_ENROLLMENT_CUTOFFS[1]) return 'weights.small_school.enrollment_100_to_250';
  return null;
}

/** § 4010(b)(2): the district's density, an input node of its own (the page's density box). */
function buildDensityInput(ctx: EngineContext, data: MembershipInput): void {
  tag(
    ctx,
    input(ctx, 'Persons per square mile in the district', data.persons_per_square_mile, 'count', {
      source: data.source,
      estimate: data.estimates?.persons_per_square_mile,
    }),
    { step: 'sparse_small', key: 'sparse.density', slot: 'density' },
  );
}

/**
 * § 4010(d)(4): the sparsity weight from the district's density. The density is an input node of
 * its own (the page's density box), built first, as it always has been.
 */
function pushSparsityWeight(ctx: EngineContext, data: MembershipInput, longTermMembership: CalcNode, out: CalcNode[]): void {
  buildDensityInput(ctx, data);
  const band = sparsityBand(data.persons_per_square_mile);
  if (band) {
    out.push(
      tag(ctx, applyWeight(ctx, 'Additional weighting for low population density', longTermMembership, band, 'pupils'), {
        step: 'sparse_small',
        key: 'sparse.weight',
      }),
    );
    return;
  }
  out.push(
    tag(
      ctx,
      input(
        ctx,
        'Additional weighting for low population density',
        data.persons_per_square_mile === null ? null : 0,
        'pupils',
        {
          source: 'computed from district population density',
          notes:
            data.persons_per_square_mile === null
              ? ['District population density was not supplied, so the sparsity weight cannot be determined.']
              : ['This district is at or above 100 persons per square mile, so no sparsity weight applies.'],
        },
      ),
      { step: 'sparse_small', key: 'sparse.weight', slot: null },
    ),
  );
}

/** AOE's published amount for one weighted grade band. */
function publishedGradeAmount(published: PublishedWeights, band: Band): number | null {
  if (band === 'prekindergarten') return published.grade.prekindergarten;
  if (band === 'grades_6_through_8') return published.grade.grades_6_through_8;
  if (band === 'grades_9_through_12') return published.grade.grades_9_through_12;
  return null;
}

/**
 * @param blankReason Set only by `combineMembership` for a pool it will not add up: every
 *   band is blank with this reason.
 */
export function computeWeightedMembership(
  ctx: EngineContext,
  data: MembershipInput,
  blankReason?: string,
): MembershipResult {
  const longTerm = blankReason === undefined ? (data.long_term ?? null) : null;
  // AOE's own weighted amounts: each non-null part is taken as published, each null part is
  // worked out from the counts as if nothing were published.
  const published = blankReason === undefined ? (data.published_weights ?? null) : null;
  const perYearCounts = data.adm_years.some((y) => y.poverty_185_fpl !== undefined || y.english_learners !== undefined);
  if (published) {
    // Programming errors, not reader states: the page never builds these inputs.
    const publishedGrade =
      published.grade.prekindergarten !== null ||
      published.grade.grades_6_through_8 !== null ||
      published.grade.grades_9_through_12 !== null;
    if ((publishedGrade || published.sparsity !== null) && !data.long_term) {
      throw new Error('published_weights needs long_term counts (a published grade or sparsity amount was given without them)');
    }
    if (perYearCounts && (published.poverty !== null || published.english_learner !== null)) {
      throw new Error('published poverty and English learner amounts cannot be used with per-year counts');
    }
  }
  const publishedAmount = (label: string, value: number, where: { readonly step: StepKey; readonly key: string }): CalcNode =>
    tag(ctx, input(ctx, label, value, 'pupils', { source: (published as PublishedWeights).source }), { ...where, slot: null });
  // Grade and sparsity amounts are AOE's only with its long-term counts (the throw above makes
  // that always so for a non-null part); poverty, EL and small school need no long-term counts.
  const publishedSparsity = longTerm && published ? published.sparsity : null;
  const publishedPoverty = published?.poverty ?? null;
  const publishedEnglishLearner = published?.english_learner ?? null;
  const publishedSmallSchool = published?.small_school ?? null;
  // --- Long-term membership, § 4001(7) -------------------------------------
  const bandMemberships = new Map<Band, CalcNode>();
  for (const band of BANDS) {
    bandMemberships.set(band.key, bandLongTermMembership(ctx, data, band, blankReason));
  }

  const statePlaced = tag(
    ctx,
    longTerm?.includes_state_placed
      ? input(ctx, 'State-placed students, full-time equivalent, most recent year', 0, 'pupils', {
          source: longTerm.source,
          notes: [
            'State-placed students are already in the Agency of Education’s long-term count for this district, so none are added here.',
          ],
        })
      : input(ctx, 'State-placed students, full-time equivalent, most recent year', data.state_placed_fte, 'pupils', {
          source: data.source,
          notes: [
            'State-placed students are excluded from the two-year average and added at ' +
              'their most recent year’s count, per 16 V.S.A. § 4001(7)(B).',
          ],
        }),
    { step: 'students', key: 'students.state_placed', slot: 'state_placed' },
  );

  const longTermMembership = tag(
    ctx,
    sum(ctx, 'Long-term membership', [...bandMemberships.values(), statePlaced], 'pupils'),
    { step: 'students', key: 'students.total' },
  );

  // --- Weights, § 4010(d). Every one is an ADDITIONAL amount. --------------
  const prekindergartenMembership = bandMemberships.get('prekindergarten');
  if (!prekindergartenMembership) throw new Error('The prekindergarten band has no long-term membership node.');
  // Grade-band weights, § 4010(d)(1), kept as their own group so the site can
  // show grade weighting apart from the demographic and district weights.
  const gradeWeightIncrements: CalcNode[] = [];
  for (const band of BANDS) {
    const membership = bandMemberships.get(band.key);
    if (!membership) continue;
    // K-5 carries no weight and AOE prints no amount for it: it stays computed.
    const amount = published === null || longTerm === null || band.short === 'k5' ? null : publishedGradeAmount(published, band.key);
    gradeWeightIncrements.push(
      amount !== null
        ? publishedAmount(`Additional weighting for ${band.label}, as the Agency of Education published it`, amount, {
            step: 'extra_weight',
            key: `weights.grade.${band.short}.published`,
          })
        : tag(ctx, applyWeight(ctx, `Additional weighting for ${band.label}`, membership, band.weight, 'pupils'), {
            step: 'extra_weight',
            key: `weights.grade.${band.short}`,
          }),
    );
  }

  // Everything else § 4010(d) adds: poverty, English learner, sparsity, small school.
  const demographicWeightIncrements: CalcNode[] = [];

  const counts = perYearCounts
    ? demographicCounts(
        ctx,
        data.adm_years.map((y) => ({
          fiscal_year: y.fiscal_year,
          poverty_185_fpl: y.poverty_185_fpl ?? null,
          english_learners: y.english_learners ?? null,
        })),
        data.demographic_count_method ?? 'two_year',
        data.source,
      )
    : null;

  const povertyCount =
    counts?.poverty ??
    tag(
      ctx,
      input(ctx, 'Pupils whose family is at or below 185 percent of FPL', data.poverty_185_fpl, 'pupils', {
        source: data.source,
        estimate: data.estimates?.poverty_185_fpl,
      }),
      { step: 'extra_weight', key: 'weights.poverty_185.later', slot: 'poverty_185.later' },
    );
  demographicWeightIncrements.push(
    publishedPoverty !== null
      ? publishedAmount(
          'Additional weighting for pupils at or below 185 percent of the federal poverty level, as the Agency of Education published it',
          publishedPoverty,
          { step: 'extra_weight', key: 'weights.poverty.published' },
        )
      : tag(
          ctx,
          applyWeight(
            ctx,
            'Additional weighting for pupils at or below 185 percent of the federal poverty level',
            povertyCount,
            'weights.poverty_185_fpl',
            'pupils',
          ),
          { step: 'extra_weight', key: 'weights.poverty' },
        ),
  );

  const englishLearnerCount =
    counts?.englishLearners ??
    tag(
      ctx,
      input(ctx, 'English learner pupils', data.english_learners, 'pupils', {
        source: data.source,
        estimate: data.estimates?.english_learners,
      }),
      { step: 'extra_weight', key: 'weights.english_learners.later', slot: 'english_learners.later' },
    );
  demographicWeightIncrements.push(
    publishedEnglishLearner !== null
      ? publishedAmount('Additional weighting for English learner pupils, as the Agency of Education published it', publishedEnglishLearner, {
          step: 'extra_weight',
          key: 'weights.english.published',
        })
      : tag(
          ctx,
          applyWeight(
            ctx,
            'Additional weighting for English learner pupils',
            englishLearnerCount,
            'weights.english_learner',
            'pupils',
          ),
          { step: 'extra_weight', key: 'weights.english' },
        ),
  );

  // Sparsity applies to every pupil in a qualifying district, not a subset.
  if (publishedSparsity !== null) {
    // AOE's own amount: no density is read for it.
    demographicWeightIncrements.push(
      publishedAmount('Additional weighting for low population density, as the Agency of Education published it', publishedSparsity, {
        step: 'sparse_small',
        key: 'sparse.weight.published',
      }),
    );
  } else {
    pushSparsityWeight(ctx, data, longTermMembership, demographicWeightIncrements);
  }

  // Small schools, gated on the district's density, § 4010(d)(5).
  const ceiling = parameterNode(ctx, 'weights.small_school.density_ceiling', 'count');
  const eligibleForSmallSchool =
    ceiling.value !== null && data.persons_per_square_mile !== null
      ? data.persons_per_square_mile <= ceiling.value
      : null;

  // A worked-out small-school weight reads the density, so its box is built even when sparsity is
  // published (pushSparsityWeight builds it when sparsity is worked out).
  if (publishedSmallSchool === null && publishedSparsity !== null) buildDensityInput(ctx, data);

  if (publishedSmallSchool !== null) {
    // Used as given: AOE's amount already holds the district's schools (no ceiling check).
    demographicWeightIncrements.push(
      publishedAmount('Additional weighting for small schools, as the Agency of Education published it', publishedSmallSchool, {
        step: 'sparse_small',
        key: 'sparse.small_school.published',
      }),
    );
  } else if (data.carried_small_school && eligibleForSmallSchool !== null) {
    // A pool of members with AOE's amounts carries their small-school amounts (Q44), only where the
    // pooled density is at or under the ceiling. Named schools are not read: they are in the amounts.
    demographicWeightIncrements.push(
      tag(
        ctx,
        input(
          ctx,
          'Additional weighting for small schools, carried from the districts’ published amounts',
          eligibleForSmallSchool ? data.carried_small_school.amount : 0,
          'pupils',
          {
            source: data.carried_small_school.source,
            ...(eligibleForSmallSchool || ceiling.value === null ? {} : { notes: [carriedSmallSchoolAboveCeilingNote(ceiling.value)] }),
          },
        ),
        { step: 'sparse_small', key: 'sparse.small_school.carried', slot: null },
      ),
    );
  } else if (eligibleForSmallSchool === true) {
    for (const [index, school] of data.small_schools.entries()) {
      const tier = smallSchoolTier(school.average_two_year_enrollment);
      if (!tier) continue;
      demographicWeightIncrements.push(
        tag(
          ctx,
          applyWeight(
            ctx,
            `Additional weighting for the small school ${school.name}`,
            tag(
              ctx,
              input(ctx, `${school.name} average two-year enrollment`, school.average_two_year_enrollment, 'pupils', {
                source: data.source,
              }),
              { step: 'sparse_small', key: 'sparse.small_school.enrollment', slot: smallSchoolSlot(school.row ?? index + 1) },
            ),
            tier,
            'pupils',
          ),
          { step: 'sparse_small', key: 'sparse.small_school.weight' },
        ),
      );
    }
  } else if (eligibleForSmallSchool === null) {
    demographicWeightIncrements.push(
      tag(
        ctx,
        input(ctx, 'Additional weighting for small schools', null, 'pupils', {
          notes: [
            'District population density was not supplied, so small school eligibility ' +
              `cannot be determined. The weight applies only where the district has ${
                ceiling.value === null ? 'no more than the ceiling in the law' : `${ceiling.value} or fewer persons per square mile`
              }.`,
          ],
        }),
        { step: 'sparse_small', key: 'sparse.small_school.weight', slot: null },
      ),
    );
  }

  const increments = [...gradeWeightIncrements, ...demographicWeightIncrements];

  // The plain count entered across the averaged years, before averaging. Uses
  // the same averaging window the bands do, so the site can show the two-year
  // average halving it. Built from input nodes so a missing band blanks it.
  const windowParam = ctx.parameters.parameters.get('membership.long_term_membership_years');
  const declaredWindow = typeof windowParam?.value === 'number' ? windowParam.value : null;
  const windowYears = data.adm_years.slice(-Math.max(1, declaredWindow ?? data.adm_years.length));
  // With long-term counts there is no count per year to show: a display node only.
  const enteredHeadcountBothYears = longTerm
    ? tag(
        ctx,
        input(ctx, 'Students entered across the averaged years', null, 'pupils', {
          source: longTerm.source,
          notes: ['AOE published this district’s two-year average, not each year’s count.'],
        }),
        { step: 'students', key: 'students.entered', slot: null },
      )
    : tag(
        ctx,
        sum(
          ctx,
          'Students entered across the averaged years',
          windowYears.flatMap((y, i) =>
            BANDS.map((b) =>
              tag(
                ctx,
                input(ctx, `FY${y.fiscal_year} ${b.label}`, y[b.key], 'pupils', { source: data.source }),
                admTag(b.short, yearPeriod(i, windowYears.length), 'students.adm'),
              ),
            ),
          ),
          'pupils',
        ),
        { step: 'students', key: 'students.entered' },
      );

  // --- § 4010(d)(6) --------------------------------------------------------
  const beforeHoldHarmless = tag(
    ctx,
    sum(ctx, 'Weighted long-term membership before the hold harmless floor', [longTermMembership, ...increments], 'pupils'),
    { step: 'sparse_small', key: 'sparse.before_floor' },
  );

  // --- § 4010(e) hold harmless ---------------------------------------------
  const { floor, total } = applyHoldHarmless(ctx, beforeHoldHarmless, data);

  const gradeWeightTotal = tag(ctx, sum(ctx, 'Extra pupils from grade weights', gradeWeightIncrements, 'pupils'), {
    step: 'extra_weight',
    key: 'weights.grade_total',
  });
  const demographicWeightTotal = tag(
    ctx,
    sum(ctx, 'Extra pupils from demographic weights', demographicWeightIncrements, 'pupils'),
    { step: 'sparse_small', key: 'weights.demographic_total' },
  );
  const allWeightsTotal = tag(ctx, sum(ctx, 'Extra pupils from all weights', increments, 'pupils'), {
    step: 'sparse_small',
    key: 'weights.all_total',
  });

  return {
    longTermMembership,
    prekindergartenMembership,
    povertyCount,
    englishLearnerCount,
    increments,
    gradeWeightIncrements,
    demographicWeightIncrements,
    gradeWeightTotal,
    demographicWeightTotal,
    allWeightsTotal,
    enteredHeadcountBothYears,
    beforeHoldHarmless,
    holdHarmlessFloor: floor,
    total,
    ...(longTerm ? { fromLongTermCounts: true as const } : {}),
    ...(fullyPublished(published) ? { fromPublishedWeights: true as const } : {}),
  };
}

/**
 * § 4010(e): weighted long-term membership may not fall below 96.5 percent of
 * the district's actual weighted long-term membership the previous year.
 *
 * Whether the floor is in force is itself a parameter, because it is date
 * scoped rather than permanent -- the subsection is marked "not in effect
 * July 1, 2025-June 30, 2029", so it binds in FY2025 and is switched off for
 * FY2026 through FY2029. Encoding that as data means the engine does the right
 * thing for a back-year without anyone remembering to special-case it.
 *
 * A district that is growing is unaffected: the floor only ever raises a
 * result, never lowers one. Where it binds, it is shown as its own step so the
 * walkthrough can say plainly that the figure is a statutory minimum rather
 * than the district's computed membership.
 */
function applyHoldHarmless(
  ctx: EngineContext,
  computed: CalcNode,
  data: MembershipInput,
): { floor: CalcNode | null; total: CalcNode } {
  const applies = parameterNode(ctx, 'membership.hold_harmless_applies', 'none');
  const appliesValue = ctx.parameters.parameters.get('membership.hold_harmless_applies')?.value;

  if (appliesValue !== true) {
    // Not in force. Relabel so the caller always has a node named for the
    // final figure, and carry the parameter's own verification status.
    return {
      floor: null,
      total: tag(
        ctx,
        sum(
          ctx,
          'Weighted long-term membership',
          [computed, ruleAsZero(ctx, applies, { step: 'sparse_small', key: 'sparse.rule_floor' })],
          'pupils',
        ),
        { step: 'sparse_small', key: 'sparse.weighted_total' },
      ),
    };
  }

  const prior = tag(
    ctx,
    input(ctx, 'Weighted long-term membership in the previous year', data.prior_year_weighted_membership ?? null, 'pupils', {
      source: data.source,
      notes: [
        'The hold harmless floor is in force this year, so the previous year’s ' +
          'figure is required. Without it the floor cannot be tested, and a floor ' +
          'that silently fails to bind is indistinguishable from one that does not exist.',
      ],
    }),
    { step: 'sparse_small', key: 'sparse.prior_year', slot: 'prior_year_membership' },
  );

  const floor = tag(ctx, applyWeight(ctx, 'Hold harmless floor', prior, 'membership.hold_harmless_floor', 'pupils'), {
    step: 'sparse_small',
    key: 'sparse.floor',
  });

  return {
    floor,
    total: tag(ctx, greaterOf(ctx, 'Weighted long-term membership', computed, floor, 'pupils'), {
      step: 'sparse_small',
      key: 'sparse.weighted_total',
    }),
  };
}

/**
 * Weighted membership for a hypothetical combined district.
 *
 * Merging is not addition. Sparsity and small-school eligibility are properties
 * of the combined entity: density is recomputed across the merged land area,
 * and a merged district above 55 persons per square mile loses the small-school
 * weight its components may each have qualified for. The caller supplies the
 * combined density explicitly rather than having it guessed, and the assumption
 * is surfaced in the scenario's assumptions register.
 */
export function combineMembership(
  ctx: EngineContext,
  parts: readonly MembershipInput[],
  combined: {
    readonly entity: string;
    readonly persons_per_square_mile: number | null;
    /** Schools survive a merger unless a closure scenario removes them. */
    readonly small_schools: readonly SmallSchool[];
    /**
     * Combined counts to use instead of the parts' sum. Leave one out to sum
     * the parts (null if any part is null); a value given here, null included,
     * is used as given. A caller that supplies one is responsible for labelling
     * where it came from.
     */
    readonly state_placed_fte?: number | null;
    readonly poverty_185_fpl?: number | null;
    readonly english_learners?: number | null;
    /** The combined district's previous-year weighted membership, for § 4010(e). */
    readonly prior_year_weighted_membership?: number | null;
  },
): MembershipResult {
  const withLongTerm = parts.filter((p) => p.long_term);
  if (withLongTerm.length > 0) {
    const summed = (pick: (p: MembershipInput) => number | null): number | null =>
      parts.reduce<number | null>((acc, p) => addNullable(acc, pick(p)), 0);
    const pooledInput: MembershipInput = {
      entity: combined.entity,
      adm_years: [],
      state_placed_fte:
        combined.state_placed_fte !== undefined ? combined.state_placed_fte : summed((p) => p.state_placed_fte),
      poverty_185_fpl:
        combined.poverty_185_fpl !== undefined ? combined.poverty_185_fpl : summed((p) => p.poverty_185_fpl),
      english_learners:
        combined.english_learners !== undefined ? combined.english_learners : summed((p) => p.english_learners),
      persons_per_square_mile: combined.persons_per_square_mile,
      small_schools: combined.small_schools,
      ...(combined.prior_year_weighted_membership !== undefined
        ? { prior_year_weighted_membership: combined.prior_year_weighted_membership }
        : {}),
      source: `combined from ${parts.map((p) => p.entity).join(', ')}`,
    };
    // Some parts have the State's long-term counts and some yearly counts: two kinds of
    // count that are not added together.
    if (withLongTerm.length < parts.length) return computeWeightedMembership(ctx, pooledInput, MIXED_COUNTS_REASON);
    const band = (k: Band): number =>
      Math.round(withLongTerm.reduce((a, p) => a + p.long_term!.bands[k], 0) * 1e6) / 1e6;
    // Every member has AOE's own amounts, every part: the pool carries their small-school amounts
    // (Q44), and works the other weights out from the summed counts. A mix carries nothing.
    const withPublished = parts.filter((p) => fullyPublished(p.published_weights));
    const carried =
      withPublished.length === parts.length
        ? {
            amount: Math.round(withPublished.reduce((a, p) => a + (p.published_weights!.small_school ?? 0), 0) * 1e6) / 1e6,
            source: [...new Set(withPublished.map((p) => p.published_weights!.source))].join('; '),
          }
        : null;
    return computeWeightedMembership(ctx, {
      ...pooledInput,
      ...(carried ? { carried_small_school: carried, small_schools: [] } : {}),
      long_term: {
        bands: {
          prekindergarten: band('prekindergarten'),
          kindergarten_through_5: band('kindergarten_through_5'),
          grades_6_through_8: band('grades_6_through_8'),
          grades_9_through_12: band('grades_9_through_12'),
        },
        source: [...new Set(withLongTerm.map((p) => p.long_term!.source))].join('; '),
        includes_state_placed: withLongTerm.every((p) => p.long_term!.includes_state_placed),
      },
    });
  }

  const years = new Map<number, AdmYear>();
  // Per fiscal year and band: which parts carry an estimate, in part order.
  const estimated = new Map<number, Map<Band, { entity: string; lowerLimit: boolean }[]>>();
  for (const part of parts) {
    for (const y of part.adm_years) {
      const acc = years.get(y.fiscal_year) ?? {
        fiscal_year: y.fiscal_year,
        prekindergarten: 0,
        kindergarten_through_5: 0,
        grades_6_through_8: 0,
        grades_9_through_12: 0,
      };
      years.set(y.fiscal_year, {
        fiscal_year: y.fiscal_year,
        prekindergarten: addNullable(acc.prekindergarten, y.prekindergarten),
        kindergarten_through_5: addNullable(acc.kindergarten_through_5, y.kindergarten_through_5),
        grades_6_through_8: addNullable(acc.grades_6_through_8, y.grades_6_through_8),
        grades_9_through_12: addNullable(acc.grades_9_through_12, y.grades_9_through_12),
      });
      for (const { key } of BANDS) {
        const est = y.estimates?.[key];
        if (est === undefined) continue;
        const bands = estimated.get(y.fiscal_year) ?? new Map<Band, { entity: string; lowerLimit: boolean }[]>();
        const list = bands.get(key) ?? [];
        list.push({ entity: part.entity, lowerLimit: typeof est !== 'string' && est.lowerLimit === true });
        bands.set(key, list);
        estimated.set(y.fiscal_year, bands);
      }
    }
  }
  for (const [fiscalYear, bands] of estimated) {
    const year = years.get(fiscalYear);
    if (!year) continue;
    const estimates: Partial<Record<Band, InputEstimate>> = {};
    for (const [band, list] of bands) estimates[band] = pooledEstimate(list);
    years.set(fiscalYear, { ...year, estimates });
  }

  const summed = (pick: (p: MembershipInput) => number | null): number | null =>
    parts.reduce<number | null>((acc, p) => addNullable(acc, pick(p)), 0);

  return computeWeightedMembership(ctx, {
    entity: combined.entity,
    adm_years: [...years.values()].sort((a, b) => a.fiscal_year - b.fiscal_year),
    state_placed_fte:
      combined.state_placed_fte !== undefined ? combined.state_placed_fte : summed((p) => p.state_placed_fte),
    poverty_185_fpl:
      combined.poverty_185_fpl !== undefined ? combined.poverty_185_fpl : summed((p) => p.poverty_185_fpl),
    english_learners:
      combined.english_learners !== undefined ? combined.english_learners : summed((p) => p.english_learners),
    persons_per_square_mile: combined.persons_per_square_mile,
    small_schools: combined.small_schools,
    ...(combined.prior_year_weighted_membership !== undefined
      ? { prior_year_weighted_membership: combined.prior_year_weighted_membership }
      : {}),
    source: `combined from ${parts.map((p) => p.entity).join(', ')}`,
  });
}

/**
 * The pooled label for one band and year: a lower limit when any part is one,
 * and a `how` that names every estimated part. Parts that are lower limits and
 * parts that are other estimates are named apart, so neither is mislabelled.
 */
function pooledEstimate(parts: readonly { entity: string; lowerLimit: boolean }[]): InputEstimate {
  const phrase = (names: readonly string[], one: string, many: string): string => {
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join('');
    return `${list} ${names.length === 1 ? one : many}`;
  };
  const limits = parts.filter((p) => p.lowerLimit).map((p) => p.entity);
  const others = parts.filter((p) => !p.lowerLimit).map((p) => p.entity);
  const clauses: string[] = [];
  if (others.length > 0) clauses.push(phrase(others, 'is an estimate', 'are estimates'));
  if (limits.length > 0) clauses.push(phrase(limits, 'is a lower limit', 'are lower limits'));
  const how = `the sum of the members’ counts; ${clauses.join('; ')}`;
  return limits.length > 0 ? { how, lowerLimit: true } : { how };
}

/** Null is contagious: one district's missing count makes the combined count unknown. */
function addNullable(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  return a + b;
}

/** § 4010(f): per pupil education spending = education spending / weighted long-term membership. */
export function perPupilEducationSpending(
  ctx: EngineContext,
  educationSpending: CalcNode,
  weightedMembership: CalcNode,
): CalcNode {
  return tag(
    ctx,
    quotient(ctx, 'Per pupil education spending', educationSpending, weightedMembership, 'usd_per_pupil'),
    { step: 'spending_town', key: 'spend.per_pupil' },
  );
}

/** Retained for callers using the previous name. */
export const perWeightedPupil = perPupilEducationSpending;
