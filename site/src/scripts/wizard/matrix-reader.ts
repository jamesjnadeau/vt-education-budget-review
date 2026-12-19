/**
 * Test-only: a matrix scenario's boxes (wizard/tree-matrix.ts) as the page's DOM
 * ids hold them, so a test can feed `computeModel` or a share link the same
 * figures the matrix built its trees from.
 */
import type { BoxReader } from '../model-compute.ts';
import type { Boxes, FoundationSetup } from './tree-matrix.ts';

const blankable = (n: number | null | undefined): string => (n === null || n === undefined ? '' : String(n));

/** Each box's text by the page's DOM id ('' for a blank box); the card boxes only when the scenario has the card. */
export function boxTexts(boxes: Boxes, foundation: FoundationSetup | null): Record<string, string> {
  const ids: Record<string, string> = {
    'prek-1': blankable(boxes.earlier.prek),
    'k5-1': blankable(boxes.earlier.k5),
    'g68-1': blankable(boxes.earlier.g68),
    'g912-1': blankable(boxes.earlier.g912),
    'prek-2': blankable(boxes.later.prek),
    'k5-2': blankable(boxes.later.k5),
    'g68-2': blankable(boxes.later.g68),
    'g912-2': blankable(boxes.later.g912),
    'state-placed': blankable(boxes.statePlaced),
    econ: blankable(boxes.poverty),
    el: blankable(boxes.english),
    'econ-prior': blankable(boxes.povertyEarlier),
    'el-prior': blankable(boxes.englishEarlier),
    density: blankable(boxes.density),
    'small-school-name': boxes.smallSchoolName,
    'small-school-enrollment': blankable(boxes.smallSchoolEnrollment),
    'prior-year-membership': blankable(boxes.priorYear),
    spending: blankable(boxes.spending),
    cla: blankable(boxes.cla),
    'statewide-avg': blankable(boxes.statewideAverage),
    'capital-reserve': blankable(boxes.capitalReserve),
    'bond-exclusion': blankable(boxes.bondExclusion),
    'act84-decrease': blankable(boxes.act84Decrease),
  };
  if (foundation !== null) {
    ids['fy2025-spending'] = blankable(foundation.boxes.fy2025Spending);
    ids['foundation-rate'] = blankable(foundation.boxes.statewideRate);
    ids['foundation-yield'] = blankable(foundation.boxes.supplementalYield);
  }
  return ids;
}

/** A reader over a matrix scenario's boxes, as `computeModel` takes it; null for a box the page does not have. */
export function readerFor(boxes: Boxes, foundation: FoundationSetup | null): BoxReader {
  const ids = boxTexts(boxes, foundation);
  return (id) => ids[id] ?? null;
}
