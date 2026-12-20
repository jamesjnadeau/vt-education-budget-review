/**
 * The notes /my/ and /combiner/ show where this site's math does not get the
 * homestead rate the Tax Department published for a town
 * (docs/superpowers/specs/2026-12-20-rate-residual-notes-design.md; owner decisions Q1-Q11, 2026-12-20).
 *
 * Which towns get a note, and both numbers, are worked out at build time: this
 * site's rate today (site/src/scripts/combiner-rates-today.ts) against the Tax
 * table's rate in combiner.json. Only the CAUSE of each gap is kept by hand,
 * keyed by town. A gap with no cause, or a cause with no gap, fails
 * rate-residuals.real.test.ts, so this table cannot go stale quietly.
 *
 * Only types come from site/src/scripts/ here, so combiner-view.ts can import
 * this file without a cycle (spec refinement 5).
 */
import { formatValue } from '@vt-budget/model';

import type { CombinerData } from '../scripts/combiner-view.ts';
import type { TownRateToday } from '../scripts/combiner-rates-today.ts';

/**
 * How far this site's rate today may sit from the State's published homestead
 * rate and still count as the same: half a hundredth of a cent, so rounding in
 * the State's four-decimal rates never shows as a difference. One constant for
 * /my/ and /combiner/ (owner decision Q6); keep it after #175 (Burlington and
 * South Burlington stay 0.0001 off there).
 */
export const PUBLISHED_RATE_GAP = 0.0005;

/** True when the two rates differ by more than PUBLISHED_RATE_GAP. */
export function differsFromPublished(mine: number, published: number): boolean {
  return Math.abs(mine - published) > PUBLISHED_RATE_GAP + 1e-9;
}

/**
 * Why the State's rate for a town is not what this site's math gets. Each cause
 * names its finding in docs/law-and-aoe-audit/tax-findings.md.
 * - exclusion (TAX-3): the published rate carries less of the excess-spending
 *   charge, or none; it fits costs left out of excess spending (such as bond
 *   payments). A reading, not confirmed: the amounts are not on file.
 * - gore (TAX-13): 16 V.S.A. § 4031(a) sets an unorganized gore's spending
 *   adjustment at one (model/statute/2026-12-20/16-vsa-4031.txt).
 * - modified_union (TAX-5): the State charges one rate across a modified union
 *   school district. `district` is the district's name as a reader knows it.
 *   No town has it today: the engine gives those towns no rate today.
 */
export type ResidualCause =
  | { readonly kind: 'exclusion'; readonly finding: 'TAX-3' }
  | { readonly kind: 'gore'; readonly finding: 'TAX-13' }
  | { readonly kind: 'modified_union'; readonly finding: 'TAX-5'; readonly district: string };

const EXCLUSION: ResidualCause = { kind: 'exclusion', finding: 'TAX-3' };

/**
 * The causes, by hand, keyed by town slug. Exactly the towns whose gap is above
 * PUBLISHED_RATE_GAP on the real build (rate-residuals.real.test.ts).
 */
export const RESIDUAL_CAUSES: Readonly<Record<string, ResidualCause>> = {
  // TAX-13: the § 4031 spending adjustment of one, which the engine does not apply.
  'town/buels-gore': { kind: 'gore', finding: 'TAX-13' },
  // TAX-3: published rate = the chain with no excess (Hartford), or with about $258 per
  // pupil left out (Canaan). A reading: the excluded amounts are not on file.
  'town/canaan': EXCLUSION,
  'town/hartford': EXCLUSION,
  // TAX-3: Mountain Views' seven towns, about $687 per pupil left out. Same reading.
  'town/barnard': EXCLUSION,
  'town/bridgewater': EXCLUSION,
  'town/killington': EXCLUSION,
  'town/plymouth': EXCLUSION,
  'town/pomfret': EXCLUSION,
  'town/reading': EXCLUSION,
  'town/woodstock': EXCLUSION,
};

/**
 * True when the cause can only make the State's rate lower than this site's
 * (an exclusion, the gore's adjustment of one). A modified union can go either way.
 */
export function causePredictsStateLower(cause: ResidualCause): boolean {
  return cause.kind !== 'modified_union';
}

/** The public sentence(s) for a cause (owner decision Q10; curly apostrophes, spec refinement 4). */
export function causeSentence(name: string, cause: ResidualCause): string {
  switch (cause.kind) {
    case 'exclusion':
      return (
        'The State may leave some costs, like paying back a loan for a school building, out of the extra charge for high spending. ' +
        'We don’t have those amounts yet, so this site’s math still counts them.'
      );
    case 'gore':
      return (
        `${name} is an unorganized gore, a place with no town government. ` +
        'State law (16 V.S.A. § 4031) sets one part of its school tax math, the spending adjustment, at one. ' +
        'This site’s math does not have that rule yet.'
      );
    case 'modified_union':
      return (
        `${name} is in ${cause.district}, a modified union school district. ` +
        'The State charges one rate to all the towns in it. This site’s math works out each town on its own.'
      );
  }
}

export interface RateResidual {
  readonly town: string;
  readonly name: string;
  /** The Tax table's homestead rate (what /my/ shows). */
  readonly published: number;
  /** This site's billed rate today. */
  readonly ours: number;
  readonly cause: ResidualCause | null;
}

/** The towns whose rate today differs from the published rate by more than PUBLISHED_RATE_GAP, by slug. */
export function rateResiduals(
  today: ReadonlyMap<string, TownRateToday>,
  data: Pick<CombinerData, 'towns'>,
  nameOf: (slug: string) => string,
): RateResidual[] {
  const out: RateResidual[] = [];
  for (const [town, { billed }] of today) {
    const published = data.towns[town]?.published_homestead_rate ?? null;
    if (published === null || !differsFromPublished(billed, published)) continue;
    const cause = Object.hasOwn(RESIDUAL_CAUSES, town) ? RESIDUAL_CAUSES[town]! : null;
    out.push({ town, name: nameOf(town), published, ours: billed, cause });
  }
  return out.sort((a, b) => a.town.localeCompare(b.town));
}

/** The town page's note, or null when the gap has no cause on file (owner decision Q7: no note then). */
export function residualNoteText(r: RateResidual): string | null {
  if (r.cause === null) return null;
  return (
    `The State’s rate for ${r.name} is ${formatValue(r.published, 'rate_per_100')}. ` +
    `This site’s math gets ${formatValue(r.ours, 'rate_per_100')}, which is ${r.ours > r.published ? 'higher' : 'lower'}. ` +
    causeSentence(r.name, r.cause)
  );
}

/** The district page's one line pointing to its towns' notes (owner decision Q5), or null for none. */
export function districtPointerText(count: number): string | null {
  if (count <= 0) return null;
  return count === 1
    ? 'The State’s rate for 1 town in this district is not what this site’s math gets. Its page says why.'
    : `The State’s rate for ${count} towns in this district is not what this site’s math gets. Each town’s page says why.`;
}

// ---------------------------------------------------------------------------
// Kept until the /my/ pages move to rateResidualsFor (next commit), then removed.
/** @deprecated */
export const RESIDUAL_YEAR = 2026;
const lower = (name: string, why: string): string =>
  `The State's published rate for ${name} is lower than what this site's math gets, ${why}.`;
const bondOrOther = 'which may be from a bond or other cost not counted here';
const leftOut = (perPupil: number): string =>
  `and the gap likely fits about $${perPupil} per pupil of spending left out, such as a bond or other cost not counted here`;
/** @deprecated */
export const RATE_RESIDUALS: Readonly<Record<string, string>> = {
  'town/buels-gore':
    "Buels Gore is an unorganized gore, a place with no town government, and State law sets its spending adjustment (one part of the school tax math) at one, which this site's math does not have yet.",
  'town/norwich': lower('Norwich', bondOrOther),
  'town/hartford': lower('Hartford', bondOrOther),
  'town/canaan': lower('Canaan', leftOut(258)),
  'ud/mountain-views': lower('Mountain Views', leftOut(687)),
};
/** @deprecated */
export function residualFor(districtSlug: string | null): string | null {
  if (!districtSlug) return null;
  return Object.hasOwn(RATE_RESIDUALS, districtSlug) ? (RATE_RESIDUALS[districtSlug] ?? null) : null;
}
