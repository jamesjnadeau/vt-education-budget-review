/**
 * Poverty and English learner counts, by one of two counting methods.
 *
 * 16 V.S.A. § 4010(d)(2)-(3) weight "each pupil included in long-term
 * membership", and § 4001(7) defines long-term membership as an average over
 * `membership.long_term_membership_years` years. So the statute's own count is
 * the average over that window (`two_year`). AOE's FY2026 files used the newest
 * year alone (`single_year`). The engine can compute either, and both go through
 * `demographicCounts` so the averaging rule lives in exactly one place.
 */

import { derive, input, mean, parameterNode } from './node.ts';
import { tag } from './tags.ts';
import type { CalcNode, EngineContext } from './types.ts';

export type DemographicCountMethod = 'single_year' | 'two_year';

export interface DemographicYear {
  readonly fiscal_year: number;
  readonly poverty_185_fpl: number | null;
  readonly english_learners: number | null;
}

const round2 = (x: number): number => Math.round(x * 100) / 100;

function windowYears(ctx: EngineContext): number | null {
  const v = ctx.parameters.parameters.get('membership.long_term_membership_years')?.value;
  return typeof v === 'number' ? v : null;
}

/** Where a year sits among the years being averaged: the newest is `later`, the one before it `earlier`. */
export type YearPeriod = 'earlier' | 'later' | 'older';

/** The period of the `index`th of `count` years, oldest first. */
export function yearPeriod(index: number, count: number): YearPeriod {
  const fromNewest = count - 1 - index;
  return fromNewest === 0 ? 'later' : fromNewest === 1 ? 'earlier' : 'older';
}

/** How one kind of count is tagged: the key stem for its year inputs, its slot stem, and the key of the count itself. */
interface CountTags {
  readonly yearKey: string;
  readonly slot: 'poverty_185' | 'english_learners';
  readonly countKey: string;
}

const POVERTY_TAGS: CountTags = { yearKey: 'weights.poverty_185', slot: 'poverty_185', countKey: 'weights.poverty_count' };
const ENGLISH_TAGS: CountTags = { yearKey: 'weights.english_learners', slot: 'english_learners', countKey: 'weights.english_count' };

function oneCount(
  ctx: EngineContext,
  years: readonly DemographicYear[],
  pick: (y: DemographicYear) => number | null,
  noun: string,
  method: DemographicCountMethod,
  source: string,
  tags: CountTags,
): CalcNode {
  const count = { step: 'extra_weight', key: tags.countKey, slot: null } as const;
  const newest = years[years.length - 1];
  if (!newest) {
    return tag(
      ctx,
      input(ctx, `${noun}, no years supplied`, null, 'pupils', {
        notes: [`No years of ${noun.toLowerCase()} counts were supplied.`],
      }),
      count,
    );
  }
  if (method === 'single_year') {
    return tag(
      ctx,
      input(ctx, `${noun}, FY${newest.fiscal_year} only (how AOE worked it out)`, pick(newest), 'pupils', { source }),
      { step: 'extra_weight', key: `${tags.yearKey}.later`, slot: `${tags.slot}.later` },
    );
  }
  const declared = windowYears(ctx);
  const window = Math.max(1, declared ?? years.length);
  const selected = years.slice(-window);
  if (selected.length < window) {
    return tag(
      ctx,
      input(ctx, `${noun}, average of ${window} years`, null, 'pupils', {
        notes: [
          `The statute averages ${noun.toLowerCase()} over ${window} years, but only ${selected.length} ` +
            `${selected.length === 1 ? 'year was' : 'years were'} supplied. The engine will not substitute a single year.`,
        ],
      }),
      count,
    );
  }
  const nodes = selected.map((y, i) => {
    const period = yearPeriod(i, selected.length);
    return tag(ctx, input(ctx, `FY${y.fiscal_year} ${noun.toLowerCase()}`, pick(y), 'pupils', { source }), {
      step: 'extra_weight',
      key: `${tags.yearKey}.${period}`,
      slot: period === 'older' ? null : `${tags.slot}.${period}`,
    });
  });
  return tag(
    ctx,
    mean(ctx, `${noun}, average of ${selected.map((y) => `FY${y.fiscal_year}`).join(' and ')}`, nodes, 'pupils'),
    count,
  );
}

/**
 * Poverty and EL counts as CalcNodes: the newest year alone, or the mean of the
 * same years long-term membership averages. A missing count in any averaged year
 * makes the two_year result not computable (never a silent single-year fallback).
 */
export function demographicCounts(
  ctx: EngineContext,
  years: readonly DemographicYear[],
  method: DemographicCountMethod,
  source: string,
): { poverty: CalcNode; englishLearners: CalcNode } {
  return {
    poverty: oneCount(ctx, years, (y) => y.poverty_185_fpl, 'Pupils in poverty', method, source, POVERTY_TAGS),
    englishLearners: oneCount(ctx, years, (y) => y.english_learners, 'English learner pupils', method, source, ENGLISH_TAGS),
  };
}

/** One district, one fiscal year, as AOE published it. */
export interface PublishedComponents {
  readonly entity: string;
  readonly fiscal_year: number;
  readonly source: string;
  /** Member rows of the district. `grade_weighted` is prek + middle + secondary weighted amounts. */
  readonly rows: readonly {
    readonly lt_adm: number;
    readonly grade_weighted: number;
    readonly sparsity_weighted: number;
    readonly small_school_weighted: number;
    readonly poverty_count: number;
    readonly el_count: number;
  }[];
  /** Prior-year district totals. */
  readonly prior_year_counts: { readonly poverty_185_fpl: number | null; readonly english_learners: number | null };
}

export interface MethodResult {
  readonly total: CalcNode;
  readonly method: DemographicCountMethod;
}

/**
 * LTWADM from AOE's published non-demographic components plus poverty/EL
 * computed by `method`.
 *
 * single_year: per row, round2(count × weight), summed (AOE's own rounding).
 * two_year: the same total with the poverty and EL amounts replaced by
 * round2(w × mean count) at district level, where the mean is of the prior-year
 * district total and the sum of this year's row counts. The result is rounded
 * to 2 decimals.
 */
export function weightedMembershipFromComponents(
  ctx: EngineContext,
  c: PublishedComponents,
  method: DemographicCountMethod,
): MethodResult {
  const sumOf = (pick: (r: PublishedComponents['rows'][number]) => number): number =>
    c.rows.reduce((a, r) => a + pick(r), 0);

  const published = input(
    ctx,
    `${c.entity} long-term membership with grade, sparsity and small-school weights, as AOE published them`,
    sumOf((r) => r.lt_adm + r.grade_weighted + r.sparsity_weighted + r.small_school_weighted),
    'pupils',
    { source: c.source },
  );
  const wPov = parameterNode(ctx, 'weights.poverty_185_fpl', 'multiplier');
  const wEl = parameterNode(ctx, 'weights.english_learner', 'multiplier');

  let povertyAmount: CalcNode;
  let elAmount: CalcNode;

  if (method === 'single_year') {
    const amountPerRow = (label: string, w: CalcNode, pick: (r: PublishedComponents['rows'][number]) => number) =>
      derive(ctx, {
        op: 'sum',
        label,
        unit: 'pupils',
        inputs: [
          w,
          ...c.rows.map((r, i) => input(ctx, `${c.entity} row ${i + 1} count, FY${c.fiscal_year}`, pick(r), 'pupils', { source: c.source })),
        ],
        compute: ([weight, ...counts]) => counts.reduce((a, n) => a + round2((weight as number) * n), 0),
        explain: (value) =>
          `${label} is ${value === null ? '—' : value.toFixed(2)}: each member row's count times the weight, rounded to hundredths as AOE rounds it, then added up.`,
      });
    povertyAmount = amountPerRow('Extra pupils from poverty weight, row by row', wPov, (r) => r.poverty_count);
    elAmount = amountPerRow('Extra pupils from English learner weight, row by row', wEl, (r) => r.el_count);
  } else {
    const counts = demographicCounts(
      ctx,
      [
        { fiscal_year: c.fiscal_year - 1, ...c.prior_year_counts },
        {
          fiscal_year: c.fiscal_year,
          poverty_185_fpl: sumOf((r) => r.poverty_count),
          english_learners: sumOf((r) => r.el_count),
        },
      ],
      'two_year',
      c.source,
    );
    const amountOfMean = (label: string, w: CalcNode, count: CalcNode) =>
      derive(ctx, {
        op: 'product',
        label,
        unit: 'pupils',
        inputs: [count, w],
        compute: ([n, weight]) => round2((n as number) * (weight as number)),
        explain: (value) =>
          `${label} is ${value === null ? '—' : value.toFixed(2)}: the two-year average count times the weight, rounded to hundredths.`,
      });
    povertyAmount = amountOfMean('Extra pupils from poverty weight, on the two-year average', wPov, counts.poverty);
    elAmount = amountOfMean('Extra pupils from English learner weight, on the two-year average', wEl, counts.englishLearners);
  }

  const label = `${c.entity} weighted long-term membership, FY${c.fiscal_year} (${
    method === 'two_year' ? 'poverty and EL counts averaged over two years' : 'poverty and EL counts from FY' + c.fiscal_year + ' only'
  })`;
  const total = derive(ctx, {
    op: 'sum',
    label,
    unit: 'pupils',
    inputs: [published, povertyAmount, elAmount],
    compute: (ops) => round2(ops.reduce((a, b) => a + b, 0)),
    explain: (value) => `${label} is ${value === null ? '—' : value.toFixed(2)}, rounded to hundredths.`,
  });
  return { total, method };
}

