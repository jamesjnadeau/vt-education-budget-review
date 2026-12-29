/**
 * The what-if form's boxes as plain values: which boxes the Start choices
 * fill or clear, which boxes apply to a parameter set, and which are blank.
 * Pure, so it is tested without a DOM; the page reads the boxes and calls in.
 */

import type { ParameterSet } from '@vt-budget/model';

import { ownNameBoxFor, rowId, rowNumbers } from '../small-school-rows.ts';

/**
 * Whether `id`'s own small-school row has a name: for an enrollment box, its own row's name box
 * (enrollment-n reads name-n, never row 1's). True for every other box (the flag is unused there).
 */
export function schoolNamedFor(id: string, valueOf: (id: string) => string | null): boolean {
  const nameBox = ownNameBoxFor(id);
  return nameBox === null ? true : (valueOf(nameBox) ?? '').trim() !== '';
}

/** Every small-school row's enrollment box (`small-school-enrollment`, `-2` .. `-10`). */
const SCHOOL_ENROLLMENT_BOXES: ReadonlySet<string> = new Set(rowNumbers().map((n) => rowId('small-school-enrollment', n)));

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
 * The foundation compare card's own boxes: the district's FY2025 spending, the
 * statewide rate to assume and the yield for extra spending. They sit outside
 * the `<form>`, on the compare step's panel, but in no step's `boxes` list (so
 * `WIZARD_STEPS[].boxes`, and the blank-box set built from it, never hold
 * them), and "Type my own" does not
 * clear them. The share link carries them (`SHARE_FIELDS`).
 */
export const EXTRA_BOXES: readonly string[] = ['fy2025-spending', 'foundation-rate', 'foundation-yield'];

/**
 * True when a box takes part in the math for this parameter set. Five boxes
 * apply only in some years: the Act 84 decrease where the set has the
 * transition, last year's membership where the hold harmless floor is on, the
 * two older-year counts in an adjusted mode, and the State's figure (the
 * statewide average) where excess spending is not paused: a paused year never
 * reads it (the same lookup as `tax.ts`). The small school's enrollment applies
 * only when a small school is named (the tool weighs no unnamed school). Every
 * other box always applies.
 */
export function boxApplies(id: string, set: ParameterSet, adjusted: boolean, schoolNamed = true): boolean {
  switch (id) {
    case 'act84-decrease':
      return set.parameters.has('tax.transition.phase_out_share');
    case 'prior-year-membership':
      return set.parameters.get('membership.hold_harmless_applies')?.value === true;
    case 'statewide-avg':
      return set.parameters.get('tax.excess_spending_suspended')?.value !== true;
    case 'econ-prior':
    case 'el-prior':
      return adjusted;
    default:
      // A small school's enrollment applies only when that row has a name (the tool weighs no unnamed school).
      return SCHOOL_ENROLLMENT_BOXES.has(id) ? schoolNamed : true;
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

/**
 * The count boxes' values for a Start card, after the card has cleared any
 * loaded district. `defaults` are the values the page starts with.
 * "Use the example" puts those back; "Type my own" empties every count box;
 * "Load a district" empties them only when a district was loaded before (its
 * numbers must not stay behind), and otherwise leaves them for the load to fill.
 */
export function startValues(
  choice: 'example' | 'own' | 'district',
  defaults: Readonly<Record<string, string>>,
  districtWasLoaded = false,
): Record<string, string> {
  if (choice === 'district' && !districtWasLoaded) return {};
  return Object.fromEntries(COUNT_BOXES.map((id) => [id, choice === 'example' ? (defaults[id] ?? '') : '']));
}
