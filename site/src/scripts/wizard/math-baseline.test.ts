import { createHash } from 'node:crypto';

import { FOUNDATION_YEARS, type StepKey } from '@vt-budget/model';
import { expect, it } from 'vitest';

import { stepRows } from './formula.ts';
import { mathMarkup } from './math-view.ts';
import { WIZARD_STEPS } from './steps.ts';
import { treeMatrix } from './tree-matrix.ts';

/**
 * The math box's markup with no box selected, over every matrix scenario and
 * step, and the compare box over every foundation year. The hash was taken from
 * the code before the focus change, so a change that moves one byte of today's
 * markup fails here.
 *
 * Re-pinned 2026-12-19: fy2027.yaml's capital reserve multiplier was re-cited
 * from 32 V.S.A. § 5401(12) to 24 V.S.A. § 2804(b). A dump of every part before
 * and after reproduced the old hash (b2ddc8ec...) and differed only in that
 * entry's two citation strings (the law chip and the "Law:" line).
 *
 * Re-pinned 2026-12-20: the engine now rounds CLA over the statewide adjustment
 * and the equalized rate to 4 places and the excess spending threshold to a
 * whole dollar, as the State does. A dump of every part before and after
 * reproduced the old hash (f4e9a930...); 115 of 414 entries changed, each only
 * in its spend.cla_ratio, state.equalized and state.threshold rows (the new
 * "The State rounds this ..." hint line and a rounding clause at the end of the
 * row's explanation) and, in one entry ("spending over the threshold", result
 * step), the billed rate computed from them ($7.4932 -> $7.4931).
 *
 * Re-pinned 2026-12-21: fy2026.yaml's two yields and nonhomestead rate were
 * re-cited to the FY2026 yield act (2025 Acts No. 24, Sec. 1; audit item E7,
 * signed by James Nadeau). A dump of every part before and after reproduced the
 * old hash (de2768f3...); 7 of 414 parts differed, the State-figure step of the
 * seven "FY2026 file" scenarios, and only in the property yield's citation, 21
 * times: "32 V.S.A. § 5401(15) (Vermont law, title 32, section 5401)" became
 * "32 V.S.A. § 5402b(b); definition at § 5401(15) (Vermont law, title 32,
 * section 5402)". The wizard does not print the other two entries' citations.
 */
const BASELINE = '97e13c589107f8ff765ffefafa27f7e287c4d8aa144d1b7c232d1a6517cef064';

it('draws the same markup as before the focus change when no box is selected', () => {
  const parts: string[] = [];
  const none: ReadonlySet<string> = new Set();
  // FY2028's scenarios joined the matrix when its file was signed (2026-12-19);
  // they are new markup, not a change to the old, so the baseline covers the rest.
  // The same holds for the State's-figures scenario (plan 2026-12-20-model-matches-state).
  for (const s of treeMatrix().filter((m) => !m.name.startsWith('FY2028 ') && !m.name.includes("State's figures"))) {
    for (const step of WIZARD_STEPS) {
      if (step.id === 'start') continue;
      parts.push(`${s.name}|${step.id}|${mathMarkup(stepRows(s.ctx, s.roots, step.id as StepKey, none), step.id as StepKey, null, none)}`);
    }
    if (s.compare !== null) {
      for (const year of FOUNDATION_YEARS) {
        parts.push(`${s.name}|compare ${year}|${mathMarkup(stepRows(s.ctx, s.compare.rootsFor(year), 'compare', none), 'compare', null, none)}`);
      }
    }
  }
  expect(parts.length).toBeGreaterThan(400);
  expect(createHash('sha256').update(parts.join('\n')).digest('hex')).toBe(BASELINE);
});
