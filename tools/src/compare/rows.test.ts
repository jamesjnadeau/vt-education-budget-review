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
  it('reads the real file: 6 headings, 26 rows, ids unique', () => {
    const { headings, rows } = readCompareRows(PATHS.compareRows);
    expect(headings.map((h) => h.id)).toEqual(['who', 'chances', 'doing', 'help', 'staff', 'money']);
    expect(rows).toHaveLength(26);
    expect(new Set(rows.map((r) => r.id)).size).toBe(26);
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

  const parseOne = (over: Record<string, unknown>) =>
    parseCompareRows({ headings: heads, rows: [row(over)] });
  const newRow = (over: Record<string, unknown> = {}) =>
    row({
      source: 'chronic_absence',
      dataset: 'Chronic Absenteeism',
      year: 'latest',
      timing: 'full_year',
      unit: 'percent',
      ...over,
    });

  it('the real file carries the seven new rows with their measure, year and timing', () => {
    const { rows } = readCompareRows(PATHS.compareRows);
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by.chronic_absence).toMatchObject({
      source: 'chronic_absence',
      year: 'latest',
      timing: 'full_year',
      unit: 'percent',
      measure: null,
    });
    expect(by.chronic_absence_earlier).toMatchObject({
      source: 'chronic_absence',
      year: 'earlier',
      label: 'Same measure',
    });
    expect(by.chronic_absence_union).toMatchObject({
      source: 'chronic_absence_union',
      year: 'latest',
    });
    expect(by.attendance).toMatchObject({
      source: 'union_rate',
      measure: 'attendance',
      year: 'latest',
      dataset: 'Student Information',
    });
    expect(by.attendance_earlier).toMatchObject({
      measure: 'attendance',
      year: 'earlier',
    });
    expect(by.graduation).toMatchObject({
      measure: 'graduation',
      year: 'latest',
      label: 'Finished high school in four years',
    });
    expect(by.graduation_earlier).toMatchObject({
      measure: 'graduation',
      year: 'earlier',
    });
    expect(
      rows.filter((r) => r.source === 'not_loaded').map((r) => r.id),
    ).not.toContain('chronic_absence');
    expect(
      rows.filter((r) => r.source === 'not_loaded').map((r) => r.id),
    ).not.toContain('graduation');
  });

  it('defaults measure and year to null on a stage 1 row', () => {
    const { rows } = parseOne({
      source: 'state_does_not_publish',
      dataset: undefined,
    });
    expect(rows[0]).toMatchObject({ measure: null, year: null });
  });

  it('accepts unit percent', () => {
    expect(parseOne(newRow()).rows[0]).toMatchObject({
      unit: 'percent',
      year: 'latest',
      timing: 'full_year',
    });
  });

  it('rejects a union_rate row with no measure', () => {
    expect(() => parseOne(newRow({ source: 'union_rate' }))).toThrow(/measure/);
  });

  it('rejects an unknown measure', () => {
    expect(() =>
      parseOne(newRow({ source: 'union_rate', measure: 'tests' })),
    ).toThrow(/measure/);
  });

  it.each(['chronic_absence', 'chronic_absence_union', 'union_rate'])(
    'rejects a %s row with no year or no timing',
    (source) => {
      const extra = source === 'union_rate' ? { measure: 'attendance' } : {};
      expect(() =>
        parseOne(newRow({ source, ...extra, year: undefined })),
      ).toThrow(/year/);
      expect(() =>
        parseOne(newRow({ source, ...extra, timing: undefined })),
      ).toThrow(/timing/);
      expect(parseOne(newRow({ source, ...extra })).rows).toHaveLength(1);
    },
  );

  it('rejects an unknown year', () => {
    expect(() => parseOne(newRow({ year: 'next' }))).toThrow(/year/);
  });

  it.each([
    'pupils_live_here',
    'enrollment_latest',
    'education_spending',
    'homestead_rate',
    'not_loaded',
    'state_does_not_publish',
  ])('rejects measure or year on the stage 1 source %s', (source) => {
    const base = {
      source,
      timing: source === 'enrollment_latest' ? 'fall' : undefined,
      dataset: 'D',
    };
    expect(() => parseOne({ ...base, year: 'latest' })).toThrow(/has a measure or year/);
    expect(() => parseOne({ ...base, measure: 'attendance' })).toThrow(/has a measure or year/);
  });

  it('rejects a measure on a chronic_absence row', () => {
    expect(() => parseOne(newRow({ measure: 'attendance' }))).toThrow(
      /measure/,
    );
  });

  const testRow = (over: Record<string, unknown> = {}) =>
    row({
      source: 'assessment',
      dataset: 'Assessment',
      subject: 'ela',
      year: 'latest',
      timing: 'full_year',
      unit: 'percent',
      ...over,
    });

  it('the real file replaces `assessment` with six state test rows', () => {
    const { rows } = readCompareRows(PATHS.compareRows);
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by.assessment).toBeUndefined();
    expect(rows.map((r) => r.id).filter((id) => /goal/.test(id))).toEqual([
      'ela_goal', 'ela_goal_union', 'ela_goal_union_earlier',
      'math_goal', 'math_goal_union', 'math_goal_union_earlier',
    ]);
    expect(by.ela_goal).toMatchObject({ source: 'assessment', subject: 'ela', year: 'latest', timing: 'full_year', unit: 'percent', dataset: 'Assessment', heading: 'doing', label: "Met the state's goal in reading and writing" });
    expect(by.ela_goal_union).toMatchObject({ source: 'assessment_union', subject: 'ela', year: 'latest', label: "Met the state's goal in reading and writing, by supervisory union" });
    expect(by.ela_goal_union_earlier).toMatchObject({ source: 'assessment_union', subject: 'ela', year: 'earlier', label: 'Same measure' });
    expect(by.math_goal).toMatchObject({ source: 'assessment', subject: 'math', year: 'latest', label: "Met the state's goal in math" });
    expect(by.math_goal_union).toMatchObject({ source: 'assessment_union', subject: 'math', year: 'latest' });
    expect(by.math_goal_union_earlier).toMatchObject({ source: 'assessment_union', subject: 'math', year: 'earlier', label: 'Same measure' });
  });

  it('defaults subject to null on an earlier row', () => {
    const { rows } = parseOne({ source: 'state_does_not_publish', dataset: undefined });
    expect(rows[0]).toMatchObject({ subject: null });
  });

  it('accepts both new sources', () => {
    expect(parseOne(testRow()).rows[0]).toMatchObject({ source: 'assessment', subject: 'ela' });
    expect(parseOne(testRow({ source: 'assessment_union', year: 'earlier', subject: 'math' })).rows[0]).toMatchObject({
      source: 'assessment_union', subject: 'math', year: 'earlier',
    });
  });

  for (const source of ['assessment', 'assessment_union']) {
    it(`rejects a ${source} row with no subject`, () => {
      expect(() => parseOne(testRow({ source, subject: undefined }))).toThrow(/subject/);
    });
    it(`rejects a ${source} row with an unknown subject`, () => {
      expect(() => parseOne(testRow({ source, subject: 'science' }))).toThrow(/subject/);
    });
    it(`rejects a ${source} row with no year`, () => {
      expect(() => parseOne(testRow({ source, year: undefined }))).toThrow(/year/);
    });
    it(`rejects a ${source} row with no timing`, () => {
      expect(() => parseOne(testRow({ source, timing: undefined }))).toThrow(/timing/);
    });
  }

  it('rejects a subject on any other source', () => {
    expect(() => parseOne(newRow({ subject: 'ela' }))).toThrow(/subject/);
    expect(() => parseOne({ source: 'state_does_not_publish', dataset: undefined, subject: 'math' })).toThrow(/subject/);
  });

  it('rejects a district test row for the earlier year', () => {
    expect(() => parseOne(testRow({ source: 'assessment', year: 'earlier' }))).toThrow(/district.*earlier|earlier/);
  });
});
