/**
 * The grouping is a display decision, so it is a tested one: the reader asked
 * for the entered and averaged student counts, then grade weights, demographic
 * weights, their total, and the everything-added-up total, in that order.
 */

import { describe, expect, it } from 'vitest';

import type { CalcNode, MembershipResult } from '@vt-budget/model';

import { studentSummarySections } from './student-summary.ts';

// A stub node is enough: the helper only reads and re-exposes nodes by identity,
// it does no arithmetic. The distinct values make each row identifiable.
const node = (value: number): CalcNode => ({ value, unit: 'pupils', status: 'ok' }) as unknown as CalcNode;

const membership = {
  enteredHeadcountBothYears: node(610),
  longTermMembership: node(310),
  gradeWeightTotal: node(92.5),
  demographicWeightTotal: node(56),
  allWeightsTotal: node(148.5),
  beforeHoldHarmless: node(458.5),
} as unknown as MembershipResult;

describe('studentSummarySections', () => {
  it('groups the figures into students, weights, and total', () => {
    const sections = studentSummarySections(membership);
    expect(sections.map((s) => s.heading)).toEqual([
      'Students',
      'Extra pupils added by weights',
      'Total',
    ]);
  });

  it('places each figure in the right row, in order', () => {
    const rows = studentSummarySections(membership).flatMap((s) => s.rows);
    expect(rows.map((r) => r.node.value)).toEqual([610, 310, 92.5, 56, 148.5, 458.5]);
  });

  it('shows both the entered and the averaged student counts', () => {
    const [students] = studentSummarySections(membership);
    expect(students!.rows).toHaveLength(2);
    expect(students!.rows[0]!.node.value).toBe(610);
    expect(students!.rows[1]!.node.value).toBe(310);
  });

  // With AOE's long-term counts (a loaded FY2026 district, plan 2026-12-20-model-matches-state Task 8) the
  // engine has no count per year: its both-years node is a blank display input, which would read
  // "blocked: figure not published". The State's two-year average is the count used, so it is labelled so.
  it('with the State’s long-term counts, shows only the average, labelled as the State’s figure', () => {
    const fromState = { ...membership, fromLongTermCounts: true } as unknown as MembershipResult;
    const [students, ...rest] = studentSummarySections(fromState);
    expect(students!.heading).toBe('Students');
    expect(students!.rows.map((r) => [r.label, r.node.value])).toEqual([
      ['Two-year average (the State’s figure, the count the formula uses)', 310],
    ]);
    // The weights and the total are as before.
    expect(rest.flatMap((s) => s.rows).map((r) => r.node.value)).toEqual([92.5, 56, 148.5, 458.5]);
  });

  it('without them, keeps both rows and the usual labels', () => {
    const [students] = studentSummarySections(membership);
    expect(students!.rows.map((r) => r.label)).toEqual([
      'Both years added together',
      'Two-year average (the count the formula uses)',
    ]);
  });
});
