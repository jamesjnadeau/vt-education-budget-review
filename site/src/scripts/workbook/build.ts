import { nodeIndex } from './nodes.ts';
import { resolveRefs } from './refs.ts';
import { compareSheet } from './sheet-compare.ts';
import { startSheet } from './sheet-start.ts';
import { sparseSheet } from './sheet-sparse.ts';
import { resultSheet, spendingSheet, stateSheet } from './sheets-tax.ts';
import { studentsSheet, weightsSheet } from './sheets-students.ts';
import type { Sheet, Workbook, WorkbookInput } from './types.ts';

/** The sheets with `{id}` references still in their formulas (what the tests evaluate). */
export function buildDraftWorkbook(input: WorkbookInput): Workbook {
  const index = nodeIndex(input.computed);
  const sheets: Sheet[] = [startSheet(input)];
  sheets.push(studentsSheet(input, index, sheets));
  sheets.push(weightsSheet(input, index, sheets));
  sheets.push(sparseSheet(input, index, sheets));
  sheets.push(spendingSheet(input, index, sheets));
  sheets.push(stateSheet(input, index, sheets));
  if (input.page === 'funding_taxes') sheets.push(resultSheet(input, index, sheets));
  if (input.includeCompare && input.computed.result.compare !== null) sheets.push(compareSheet(input, index, sheets));
  return { sheets };
}

/** The finished workbook: references turned into cell addresses. */
export function buildModelWorkbook(input: WorkbookInput): Workbook {
  return resolveRefs(buildDraftWorkbook(input));
}
