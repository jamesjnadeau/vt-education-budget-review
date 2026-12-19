/**
 * Each new formula card line, paired with the engine node it prints
 * (foundation-payment.ts's `FoundationYearResult`; the card's `line()` calls in
 * foundation-card.ts use the same nodes). Both report models read it, so a
 * card line's figure in an export is the figure the card shows.
 */
import type { CalcNode, FoundationResult, FoundationYear } from '@vt-budget/model';

import type { CardLine } from '../foundation-card.ts';

export function cardNumbers(result: FoundationResult, year: FoundationYear): Record<CardLine['id'], CalcNode> {
  const y = result.years[year];
  return {
    payment: y.payment,
    extra_spending: y.supplemental,
    limit: y.cap,
    statewide_part: y.statewidePartBilled,
    extra_part: y.extraPartBilled,
    compare: y.difference,
  };
}

/** The rate under today's rules the card compares with: the difference node's second input (as `cardModel` reads it). */
export function todayNode(result: FoundationResult, year: FoundationYear): CalcNode | null {
  return result.years[year].difference.inputs[1] ?? null;
}
