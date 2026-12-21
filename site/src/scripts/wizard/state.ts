/**
 * The what-if wizard's state rules, kept pure so they are tested without a DOM:
 * which step a link opens at, which steps count as visited, how the step bar
 * marks each step, and the hash that names a step.
 */

import { decodeScenario, withoutDistrict } from '../share-link.ts';
import { COMPARE_BOXES } from './steps.ts';

/** The scenario field that picks the year or the example. A link with only this opens at Start. */
const MODE_FIELD = 'parameter-mode';

/** `#step-N` with N a plain positive whole number (1-based). */
const STEP_HASH = /^#step-([1-9]\d*)$/;

/** What a page can change about how a link picks its opening step. Each default is the what-if page's. */
export interface OpeningOptions {
  /**
   * The scenario fields a link carries, from its query string. Default: the keys of
   * `decodeScenario(search)` without the district (a choice of district, like the mode, is not a
   * box; plan 2026-12-20-model-matches-state, Task 9), so a link opens where it did before links
   * carried the district.
   */
  fieldsOf?: (search: string) => string[];
  /** The field that picks the year or the example; a link with only this opens at the first step. Default `'parameter-mode'`. */
  modeField?: string;
  /** The id of the step a link with fields opens at. Default `'result'`. */
  resultId?: string;
  /** The id of the step a link with only card boxes opens at. Default `'compare'`. */
  compareId?: string;
  /** The boxes that belong to that step. Default `COMPARE_BOXES`. */
  compareBoxes?: readonly string[];
}

/**
 * The 0-based step a page load opens at, given the step ids in order. A valid
 * `#step-N` (1..number of steps) wins. Otherwise, by the scenario fields the
 * link carries besides the mode:
 * - none: the first step;
 * - only the compare card's boxes: the compare step (the look ahead after
 *   Result), when the page has one;
 * - any other field: the Result step (or the last step, if there is no Result).
 *
 * `opts` changes where the fields, the mode, the Result and the compare step
 * come from; with none, this is the what-if page's rule.
 */
export function openingStep(
  search: string,
  hash: string,
  stepIds: readonly string[],
  opts: OpeningOptions = {},
): number {
  const {
    fieldsOf = (query: string) => Object.keys(withoutDistrict(decodeScenario(query))),
    modeField = MODE_FIELD,
    resultId = 'result',
    compareId = 'compare',
    compareBoxes = COMPARE_BOXES,
  } = opts;
  const stepCount = stepIds.length;
  const last = Math.max(stepCount - 1, 0);
  const fromHash = STEP_HASH.exec(hash);
  if (fromHash) {
    const n = Number(fromHash[1]);
    if (n <= stepCount) return n - 1;
  }
  const fields = fieldsOf(search).filter((id) => id !== modeField);
  if (fields.length === 0) return 0;
  const compare = stepIds.indexOf(compareId);
  if (compare >= 0 && fields.every((id) => compareBoxes.includes(id))) return compare;
  const result = stepIds.indexOf(resultId);
  return result >= 0 ? result : last;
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
