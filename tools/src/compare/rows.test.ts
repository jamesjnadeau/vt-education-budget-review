import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
import { parseCompareRows, readCompareRows } from './rows.ts';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'x',
  heading: 'who',
  label: 'X',
  source: 'not_loaded',
  dataset: 'D',
  unit: 'rate',
  ...over,
});
const heads = [{ id: 'who', label: 'Who goes here', state_term: null }];

describe('compare rows', () => {
  it('reads the real file: 6 headings, 16 rows, ids unique', () => {
    const { headings, rows } = readCompareRows(PATHS.compareRows);
    expect(headings.map((h) => h.id)).toEqual(['who', 'chances', 'doing', 'help', 'staff', 'money']);
    expect(rows).toHaveLength(16);
    expect(new Set(rows.map((r) => r.id)).size).toBe(16);
  });

  it('fills dataset and timing with null when absent', () => {
    const { rows } = parseCompareRows({
      headings: heads,
      rows: [row({ id: 'a', source: 'state_does_not_publish', dataset: undefined })],
    });
    expect(rows[0]).toMatchObject({ id: 'a', dataset: null, timing: null });
  });

  it('rejects a row with an unknown heading', () => {
    expect(() => parseCompareRows({ headings: [], rows: [row({ heading: 'nope' })] })).toThrow(/heading/);
  });

  it('rejects an enrollment row with no timing', () => {
    expect(() =>
      parseCompareRows({
        headings: heads,
        rows: [row({ source: 'enrollment_latest', dataset: undefined, unit: 'count' })],
      }),
    ).toThrow(/timing/);
  });

  it('rejects a not_loaded row with no dataset', () => {
    expect(() => parseCompareRows({ headings: heads, rows: [row({ dataset: undefined })] })).toThrow(/dataset/);
  });

  it('rejects a duplicate id', () => {
    expect(() => parseCompareRows({ headings: heads, rows: [row(), row()] })).toThrow(/duplicate/);
  });

  it('rejects an unknown key on a row', () => {
    expect(() => parseCompareRows({ headings: heads, rows: [row({ colour: 'red' })] })).toThrow(/unknown/);
  });
});
