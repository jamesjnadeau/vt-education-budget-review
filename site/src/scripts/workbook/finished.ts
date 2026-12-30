/**
 * Whether a step's number can be had yet, and the line that says what is blank when it cannot.
 * Pure: the click (`report/excel-actions.ts`) calls it before it makes anything.
 */

import { FOUNDATION_YEARS, type CalcNode } from '@vt-budget/model';

import type { PageId } from '../../lib/track.ts';
import type { ModelComputed } from '../model-compute.ts';
import type { Scenario } from '../share-link.ts';
import { bandBoxApplies } from '../state-parts.ts';
import { blankBoxes, boxApplies, schoolNamedFor } from '../wizard/boxes.ts';
import { needsLine } from '../wizard/formula.ts';
import { pageIdOf, stepSetFor } from '../wizard/page-steps.ts';

export type ExcelStep = 'result' | 'compare';

/** Said when a number is missing and neither a blank box nor the engine gives a reason. */
const NO_NUMBER = 'This step has no number yet.';

/** "A is blank" and "A, b and c are blank" (the page's own line) get a plain ask after them. */
function asked(line: string): string {
  if (/ is blank$/.test(line)) return `${line}. Fill it in, then download.`;
  if (/ are blank$/.test(line)) return `${line}. Fill them in, then download.`;
  return line;
}

/** Null when `step` is finished; otherwise what is blank, or the engine's own reason when no box is. */
export function missingFor(step: ExcelStep, page: PageId, computed: ModelComputed, scenario: Scenario): string | null {
  const result = computed.result;
  const set = stepSetFor(pageIdOf(page));
  const valueOf = (id: string): string => scenario[id] ?? '';
  const applies = (id: string): boolean =>
    bandBoxApplies(id, result.stateCounts) &&
    boxApplies(id, computed.parameters, computed.adjusted, schoolNamedFor(id, valueOf));
  const blank = blankBoxes(set.allBoxes, valueOf, applies);
  const check = (node: CalcNode, key: ExcelStep): string | null => {
    if (node.value !== null) return null;
    const line = needsLine(result.ctx, node, key, blank, set);
    return line === null ? NO_NUMBER : asked(line);
  };
  if (step === 'result') return check(result.billed, 'result');
  if (result.compare === null) return NO_NUMBER;
  for (const year of FOUNDATION_YEARS) {
    const line = check(result.compare.years[year].billedRate, 'compare');
    if (line !== null) return line;
  }
  return null;
}
