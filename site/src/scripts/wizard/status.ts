/**
 * How a node's status reads on a page: its label and its CSS class. Shared by
 * the `/model/` tool's "Show the work" list and the wizard's math box, so the
 * math box needs no import of the whole `/model/` tool.
 */

import type { CalcNode } from '@vt-budget/model';

// Four kinds of blank, four labels. The wording is doing real work: whose
// problem a blank is differs in each case, and a reader who cannot tell them
// apart will read every gap as our incompetence or as the State's.
export const STATUS_LABEL: Record<CalcNode['status'], string> = {
  ok: 'computed',
  unverified: 'blocked: parameter unverified',
  missing_input: 'blocked: figure not published',
  undetermined: 'undetermined: the State has not decided',
  not_computable: 'not computable from public data',
  contingent: 'contingent on legislation',
  estimated: 'estimated (from range)',
};

export const STATUS_CLASS: Record<CalcNode['status'], string> = {
  ok: 'ok',
  unverified: 'unverified',
  missing_input: 'missing-input',
  undetermined: 'undetermined',
  not_computable: 'not-computable',
  contingent: 'contingent',
  estimated: 'estimated',
};
