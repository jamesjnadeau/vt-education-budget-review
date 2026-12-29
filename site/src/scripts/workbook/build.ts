import { nodeIndex } from './nodes.ts';
import { resolveRefs } from './refs.ts';
import { sparseSheet } from './sheet-sparse.ts';
import { studentsSheet, weightsSheet } from './sheets-students.ts';
import type { Sheet, Workbook, WorkbookInput } from './types.ts';

/** The sheets with `{id}` references still in their formulas (what the tests evaluate). */
export function buildDraftWorkbook(input: WorkbookInput): Workbook {
  const index = nodeIndex(input.computed);
  const sheets: Sheet[] = [];
  sheets.push(studentsSheet(input, index, sheets));
  sheets.push(weightsSheet(input, index, sheets));
  sheets.push(sparseSheet(input, index, sheets));
  // More sheets are added in Tasks 6 to 9.
  return { sheets };
}

/** The finished workbook: references turned into cell addresses. */
export function buildModelWorkbook(input: WorkbookInput): Workbook {
  return resolveRefs(buildDraftWorkbook(input));
}
