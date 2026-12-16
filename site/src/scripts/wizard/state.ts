/**
 * The what-if wizard's state rules, kept pure so they are tested without a DOM:
 * which step a link opens at, which steps count as visited, how the step bar
 * marks each step, and the hash that names a step.
 */

import { decodeScenario } from '../share-link.ts';

/** The scenario field that picks the year or the example. A link with only this opens at Start. */
const MODE_FIELD = 'parameter-mode';

/** `#step-N` with N a plain positive whole number (1-based). */
const STEP_HASH = /^#step-([1-9]\d*)$/;

/**
 * The 0-based step a page load opens at. A valid `#step-N` (1..stepCount) wins.
 * Otherwise a link carrying any scenario field besides the mode opens at the
 * last step (the result); anything else opens at the first.
 */
export function openingStep(search: string, hash: string, stepCount: number): number {
  const last = Math.max(stepCount - 1, 0);
  const fromHash = STEP_HASH.exec(hash);
  if (fromHash) {
    const n = Number(fromHash[1]);
    if (n <= stepCount) return n - 1;
  }
  const carriesScenario = Object.keys(decodeScenario(search)).some((id) => id !== MODE_FIELD);
  return carriesScenario ? last : 0;
}

/** Every step from the first through the opening step counts as visited. */
export function visitedUpTo(opening: number): Set<number> {
  const visited = new Set<number>();
  for (let i = 0; i <= opening; i++) visited.add(i);
  return visited;
}

/** True when any box the step needs is blank. This marks a step; it never blocks Next. */
export function stepHasBlanks(
  requiredBoxes: readonly string[],
  isBlank: (id: string) => boolean,
): boolean {
  return requiredBoxes.some(isBlank);
}

/** How the step bar draws step `i`: the current step first, then visited, else ahead. */
export function barState(
  i: number,
  current: number,
  visited: ReadonlySet<number>,
): 'current' | 'visited' | 'ahead' {
  if (i === current) return 'current';
  return visited.has(i) ? 'visited' : 'ahead';
}

/** The hash that names a 0-based step, written 1-based: step 2 is `#step-3`. */
export function hashFor(stepIndex: number): string {
  return `#step-${stepIndex + 1}`;
}
