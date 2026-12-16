/**
 * The what-if form's boxes as plain values: which boxes the Start choices
 * fill or clear, which boxes apply to a parameter set, and which are blank.
 * Pure, so it is tested without a DOM; the page reads the boxes and calls in.
 */

import type { ParameterSet } from '@vt-budget/model';

/**
 * The boxes that hold a district's own counts and figures. "Type my own"
 * clears them; "Use the example" puts back the made-up figures the page starts
 * with. The State's figure (`statewide-avg`) is not one: the year fills it.
 */
export const COUNT_BOXES: readonly string[] = [
  'prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2',
  'state-placed', 'econ', 'el', 'density', 'spending', 'cla',
];

/**
 * True when a box takes part in the math for this parameter set. Four boxes
 * apply only in some years: the Act 84 decrease where the set has the
 * transition, last year's membership where the hold harmless floor is on, and
 * the two older-year counts in an adjusted mode. The small school's enrollment
 * applies only when a small school is named (the tool weighs no unnamed
 * school). Every other box always applies.
 */
export function boxApplies(id: string, set: ParameterSet, adjusted: boolean, schoolNamed = true): boolean {
  switch (id) {
    case 'act84-decrease':
      return set.parameters.has('tax.transition.phase_out_share');
    case 'prior-year-membership':
      return set.parameters.get('membership.hold_harmless_applies')?.value === true;
    case 'econ-prior':
    case 'el-prior':
      return adjusted;
    case 'small-school-enrollment':
      return schoolNamed;
    default:
      return true;
  }
}

/**
 * The boxes, of `ids`, that are blank: empty (or only spaces) and applying.
 * `valueOf` gives null for a box that is hidden or not on the page, which is
 * never blank.
 */
export function blankBoxes(
  ids: readonly string[],
  valueOf: (id: string) => string | null,
  applies: (id: string) => boolean,
): Set<string> {
  return new Set(ids.filter((id) => valueOf(id)?.trim() === '' && applies(id)));
}

/** The count boxes' values for a Start choice. `defaults` are the values the page starts with. */
export function startValues(choice: 'example' | 'own', defaults: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(COUNT_BOXES.map((id) => [id, choice === 'own' ? '' : (defaults[id] ?? '')]));
}
