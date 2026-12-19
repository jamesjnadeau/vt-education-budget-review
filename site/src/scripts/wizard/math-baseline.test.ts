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
 */
const BASELINE = 'b2ddc8ec81fcbf86be2c39ae6b27c1551e5882a1f88fe1285c10aae5ff5e5043';

it('draws the same markup as before the focus change when no box is selected', () => {
  const parts: string[] = [];
  const none: ReadonlySet<string> = new Set();
  // FY2028's scenarios joined the matrix when its file was signed (2026-12-19);
  // they are new markup, not a change to the old, so the baseline covers the rest.
  for (const s of treeMatrix().filter((m) => !m.name.startsWith('FY2028 '))) {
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
