/**
 * The districts and towns whose FY2026 rate the site's math does not reproduce, with a plain
 * reason for each. Keys are registry slugs. The site shows the State's published rate for these.
 *
 * Five are real (docs/law-and-aoe-audit/tax-findings.md, docs/act-127-transition.md):
 *  - Buels Gore: 16 V.S.A. § 4031(a) sets an unorganized gore's spending adjustment at one
 *    (model/statute/2026-12-20/16-vsa-4031.txt, TAX-13). It sets the adjustment, not the rate.
 *  - Norwich, Hartford: the published rate fits a bond or other excluded cost (TAX-3).
 *  - Canaan: fits about $258 per pupil left out of spending (TAX-3), likely a bond. A reading, not
 *    confirmed, because the bond amounts are not on file.
 *  - Mountain Views (seven towns): fits about $687 per pupil left out (TAX-3), likely the same.
 *
 * Six earlier entries (West River B, North Country Sr, Mountain View #94, Bellows Falls,
 * Mt. Anthony, Lamoille North B) were a join error: each "State's rate" was one member town's
 * rate (TAX-4). They are removed.
 *
 * Each reason compares the State's published rate (the one the page shows) with what this site's
 * own math gets. The page does not show that math, so each sentence says which one is lower.
 */
/** The only year this site's math was compared with the State's table. */
export const RESIDUAL_YEAR = 2026;

const lower = (name: string, why: string): string =>
  `The State's published rate for ${name} is lower than what this site's math gets, ${why}.`;

const bondOrOther = 'which may be from a bond or other cost not counted here';
const leftOut = (perPupil: number): string =>
  `and the gap likely fits about $${perPupil} per pupil of spending left out, such as a bond or other cost not counted here`;

export const RATE_RESIDUALS: Readonly<Record<string, string>> = {
  'town/buels-gore':
    "Buels Gore is an unorganized gore, a place with no town government, and State law sets its spending adjustment (one part of the school tax math) at one, which this site's math does not have yet.",
  'town/norwich': lower('Norwich', bondOrOther),
  'town/hartford': lower('Hartford', bondOrOther),
  'town/canaan': lower('Canaan', leftOut(258)),
  'ud/mountain-views': lower('Mountain Views', leftOut(687)),
};

/** The reason a district's rate is not reproduced, or null if it is. */
export function residualFor(districtSlug: string | null): string | null {
  if (!districtSlug) return null;
  return Object.hasOwn(RATE_RESIDUALS, districtSlug) ? (RATE_RESIDUALS[districtSlug] ?? null) : null;
}
