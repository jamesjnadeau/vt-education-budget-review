/**
 * The lowest-counts switch's FY2026 inputs, frozen.
 *
 * Once the combiner pools every district on the AOE FY2026 weighting file's long-term counts
 * (plan 2026-12-19-combinable-districts, P1), no real district needs the switch any more. Its
 * tests run on this copy of the inputs it had before that change.
 *
 * How `combiner-lower-limit.fixture.json` was cut: from `site/src/generated/combiner.json`
 * built by `npm run build:data` at origin/main 9eb803e (its combiner data is the same as at
 * ce85cf2), keeping every district with `lower_limit_ok` (30), `town/alburgh`, the members of
 * study groups 13 and 17 (39 districts in all), every town those districts list (155, each
 * row whole, so `districts` can name districts not in the copy), their supervisory unions
 * (32, whole) and groupings 13 and 17. Nothing in it was edited.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { CombinerData } from '../combiner-view.ts';

export const LOWER_LIMIT_FIXTURE = fileURLToPath(new URL('./combiner-lower-limit.fixture.json', import.meta.url));

export function loadLowerLimitFixture(): CombinerData {
  return JSON.parse(readFileSync(LOWER_LIMIT_FIXTURE, 'utf8')) as CombinerData;
}
