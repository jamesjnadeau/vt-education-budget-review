/**
 * The step lists, one per page that runs the wizard, as values.
 *
 * `/model/` (Funding & Taxes) has every step. `/model/foundation/` (Foundation
 * Formula Best Guess) has the same steps without Result: every kept step keeps
 * all of its boxes. A page names its list with `data-page` on `[data-wizard]`;
 * `pageIdOf` turns that value into a page id, and a missing or unknown value
 * gets the full list. Pure data: no DOM.
 */

import { EXTRA_BOXES } from './boxes.ts';
import { COMPARE_BOXES, WIZARD_STEPS, type StepDef } from './steps.ts';

export type PageId = 'funding_taxes' | 'foundation_best_guess';

export interface StepSet {
  readonly page: string;
  readonly steps: readonly StepDef[];
  /** The step ids, in order. */
  readonly ids: readonly string[];
  /** The form boxes of the page's steps, in step order. */
  readonly boxes: readonly string[];
  /** `boxes` plus `EXTRA_BOXES`: every box a share link or a reset touches. */
  readonly allBoxes: readonly string[];
  /** `boxes` plus the compare card's boxes, for listing blank boxes in order. */
  readonly boxOrder: readonly string[];
  /** The step each box is on. The compare card's boxes are on `compare`. */
  readonly stepOfBox: ReadonlyMap<string, string>;
  /** The 1-based position of the step on the page; 0 when the page does not have it. */
  numberOf(step: string): number;
  /** The step's title; `''` when the page does not have the step. */
  titleOf(step: string): string;
}

/** The ids each page drops from the full list. */
const DROPPED: Record<PageId, readonly string[]> = {
  funding_taxes: [],
  foundation_best_guess: ['result'],
};

/**
 * A step set from a page's own step list. `compareBoxes` sit on the step whose
 * id is `compare`, outside the form, so a page that passes any must have that step.
 */
export function makeStepSet(input: {
  page: string;
  steps: readonly StepDef[];
  compareBoxes: readonly string[];
  extraBoxes: readonly string[];
}): StepSet {
  const { page, steps, compareBoxes, extraBoxes } = input;
  if (compareBoxes.length > 0 && !steps.some((s) => s.id === 'compare')) {
    throw new Error(`makeStepSet: page "${page}" has compare boxes but no compare step`);
  }
  const boxes = steps.flatMap((s) => s.boxes);
  return {
    page,
    steps,
    ids: steps.map((s) => s.id),
    boxes,
    allBoxes: [...boxes, ...extraBoxes],
    boxOrder: [...boxes, ...compareBoxes],
    stepOfBox: new Map<string, string>([
      ...steps.flatMap((s) => s.boxes.map((box) => [box, s.id] as const)),
      ...compareBoxes.map((box) => [box, 'compare'] as const),
    ]),
    numberOf: (step) => steps.findIndex((s) => s.id === step) + 1,
    titleOf: (step) => steps.find((s) => s.id === step)?.title ?? '',
  };
}

function build(page: PageId): StepSet {
  const steps = WIZARD_STEPS.filter((s) => !DROPPED[page].includes(s.id));
  return makeStepSet({ page, steps, compareBoxes: COMPARE_BOXES, extraBoxes: EXTRA_BOXES });
}

const SETS: Record<PageId, StepSet> = {
  funding_taxes: build('funding_taxes'),
  foundation_best_guess: build('foundation_best_guess'),
};

export function stepSetFor(page: PageId): StepSet {
  return SETS[page];
}

/** Every step: the list `/model/` shows, and the default wherever a set is not passed. */
export const FULL_STEP_SET: StepSet = stepSetFor('funding_taxes');

/** The page id a `data-page` value names. A missing or unknown value is the full page. */
export function pageIdOf(value: string | null | undefined): PageId {
  return value === 'foundation_best_guess' ? 'foundation_best_guess' : 'funding_taxes';
}
