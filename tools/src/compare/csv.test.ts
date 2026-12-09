import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { operativeGroupings, type GroupingsDoc } from '../committees.ts';
import { prefillSpending, type EdspendRecord } from '../edspend-prefill.ts';
import { walkFiles } from '../fs-walk.ts';
import { buildGroupingBudgets, type BudgetInput } from '../grouping-budgets.ts';
import { PATHS, rel } from '../paths.ts';
import { readRegistry } from '../registry/store.ts';
import { parseCsv } from '../small-sparse/enrollment.ts';
import { isBudgetRecordPath } from '../warehouse-budgets.ts';
import { buildGroupCompare } from './build.ts';
import { compareCsv } from './csv.ts';
import { readFallEnrollment } from './enrollment-read.ts';
import { readCompareRows } from './rows.ts';
import { committeesForCompare, readJointDistricts } from './rollup.ts';
import type { CompareCell, CompareInputs, CompareRow, GroupCompare, SourceRef } from './types.ts';

const HEADER = 'measure,member,value,value_low,value_high,range_reason,cell_state,school_year,source_file,file_sha256,note';

const cell = (over: Partial<CompareCell> = {}): CompareCell => ({
  state: 'value',
  value: 10,
  low: null,
  high: null,
  reason: null,
  notes: [],
  year: '2025-26',
  schools: [],
  ...over,
});
const SRC: SourceRef = { file: 'intake/x.csv', sha256: 'abc123', label: 'X' };

const rowOf = (over: Partial<CompareRow> = {}): CompareRow => ({
  id: 'r1',
  heading: 'who',
  label: 'Pupils',
  unit: 'count',
  dataset: null,
  fall_year: 2025,
  earlier_basis: null,
  source: SRC,
  cells: { 'town/a': cell() },
  shared: [],
  group: cell({ value: 10 }),
  ...over,
});

const groupOf = (rows: CompareRow[], names: Record<string, string> = { 'town/a': 'A' }): GroupCompare => ({
  number: 1,
  name: 'Group 1',
  members: Object.entries(names).map(([key, name]) => ({ key, name, slugs: [key] })),
  tech_centers: [],
  headings: [],
  rows,
});

const lines = (csv: string): string[][] => parseCsv(csv);

describe('compareCsv', () => {
  it('writes the header and one line per member, shared and group cell', () => {
    const g = groupOf(
      [
        rowOf({
          cells: { 'town/a': cell(), 'town/b': cell({ value: 5 }) },
          shared: [{ members: ['town/a', 'town/b'], label: 'x', cell: cell({ value: 3, notes: ['shared_school'] }) }],
        }),
      ],
      { 'town/a': 'Alpha', 'town/b': 'Beta' },
    );
    const csv = compareCsv(g);
    expect(csv.split('\n')[0]).toBe(HEADER);
    expect(csv.endsWith('\n')).toBe(true);
    const rows = lines(csv);
    expect(rows).toHaveLength(1 + 2 + 1 + 1);
    expect(rows.map((r) => r[1])).toEqual(['member', 'Alpha', 'Beta', 'Alpha + Beta', 'Whole group']);
    expect(rows[3]![10]).toBe('shared school');
    expect(rows[3]![2]).toBe('3');
  });

  it('quotes a member name with a comma, a quote or an ampersand so the row still has 11 fields', () => {
    const name = 'Lamoille North MUSD & Lamoille USD, "A"';
    const csv = compareCsv(groupOf([rowOf()], { 'town/a': name }));
    const line = lines(csv)[1]!;
    expect(line).toHaveLength(11);
    expect(line[1]).toBe(name);
    expect(csv).toContain('"Lamoille North MUSD & Lamoille USD, ""A"""');
  });

  it('quotes a measure with a newline and keeps 11 fields', () => {
    const csv = compareCsv(groupOf([rowOf({ label: 'Two\nlines' })]));
    for (const l of lines(csv)) expect(l).toHaveLength(11);
    expect(lines(csv)[1]![0]).toBe('Two\nlines');
  });

  it('a value fills value only; low, high and reason stay empty', () => {
    const line = lines(compareCsv(groupOf([rowOf()])))[1]!;
    expect(line).toEqual(['Pupils', 'A', '10', '', '', '', 'value', '2025-26', 'intake/x.csv', 'abc123', '']);
  });

  it('a range leaves value empty and fills low, high and "varies by town"', () => {
    const range = cell({ state: 'range', value: null, low: 1.2, high: 1.5, notes: ['varies_by_town'], year: 'FY2026' });
    const g = groupOf([rowOf({ unit: 'rate', cells: { 'town/a': cell() }, group: range })]);
    const line = lines(compareCsv(g))[2]!;
    expect(line.slice(2, 8)).toEqual(['', '1.2', '1.5', 'varies by town', 'range', 'FY2026']);
    expect(line[8]).toBe('intake/x.csv');
  });

  it('a no_school cell leaves value, low, high and reason empty and names its state', () => {
    const none = cell({ state: 'no_school', value: null, year: null });
    const line = lines(compareCsv(groupOf([rowOf({ cells: { 'town/a': none } })])))[1]!;
    expect(line.slice(2, 8)).toEqual(['', '', '', '', 'no_school', '']);
  });

  it('a not_loaded cell keeps its state, leaves value empty and adds no reason code to note', () => {
    const c = cell({ state: 'not_loaded', value: null, reason: 'no_town_list', year: null });
    const line = lines(compareCsv(groupOf([rowOf({ source: null, cells: { 'town/a': c } })])))[1]!;
    expect(line[2]).toBe('');
    expect(line[6]).toBe('not_loaded');
    expect(line[8]).toBe('');
    expect(line[10]).toBe('');
  });

  it('joins notes with "; " in words', () => {
    const c = cell({ notes: ['may_leave_out_closed_schools', 'shared_school'] });
    const line = lines(compareCsv(groupOf([rowOf({ cells: { 'town/a': c } })])))[1]!;
    expect(line[10]).toBe('may leave out closed schools; shared school');
  });

  it("a cell's own source beats the row's; a null hash is an empty field; a marker is written verbatim", () => {
    const own = cell({ source: { file: 'warehouse/aoe-edspend/fy2026.yaml', sha256: null, label: 'E' } });
    const total = cell({ value: 99, year: 'FY2026', source: { file: '(sum of the districts shown)', sha256: null, label: 'sum' } });
    const g = groupOf([rowOf({ source: null, cells: { 'town/a': own }, group: total })]);
    const rows = lines(compareCsv(g));
    expect(rows[1]!.slice(8, 10)).toEqual(['warehouse/aoe-edspend/fy2026.yaml', '']);
    expect(rows[2]!.slice(8, 10)).toEqual(['(sum of the districts shown)', '']);
  });

  it('every line with a value or range has a source_file and a school_year', () => {
    const range = cell({ state: 'range', value: null, low: 1, high: 2 });
    const g = groupOf([rowOf({ group: range })]);
    for (const l of lines(compareCsv(g)).slice(1)) {
      if (l[6] === 'value' || l[6] === 'range') {
        expect(l[8]).not.toBe('');
        expect(l[7]).not.toBe('');
      }
    }
  });
});

describe('compareCsv on the committed data', () => {
  const csvPath = join(PATHS.intake, 'aoe-enrollment/2026-dashboard/Vermont-Education-Dashboard-Enrollment-2004-2026.csv');
  const csvText = readFileSync(csvPath, 'utf8');
  const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
  const registry = readRegistry();
  const groupingsText = readFileSync(PATHS.groupings, 'utf8');
  const groupings = parseYaml(groupingsText) as GroupingsDoc;
  const budgets = walkFiles(PATHS.warehouse, (n) => n.endsWith('.yaml') || n.endsWith('.json'))
    .filter((file) => isBudgetRecordPath(rel(file)))
    .map((file) => {
      const text = readFileSync(file, 'utf8');
      return { ...(file.endsWith('.json') ? JSON.parse(text) : parseYaml(text)), _file: rel(file) } as BudgetInput;
    });
  const edspend = walkFiles(join(PATHS.warehouse, 'aoe-edspend'), (n) => /^fy\d{4}\.yaml$/.test(n)).map(
    (file) => parseYaml(readFileSync(file, 'utf8')) as EdspendRecord,
  );
  const { doc } = buildGroupCompare({
    committees: committeesForCompare(groupings, registry),
    rosterSource: { file: rel(PATHS.groupings), sha256: null, label: 'Merger study committee list' },
    registry,
    defs: readCompareRows(PATHS.compareRows),
    enrollment: readFallEnrollment(csvText),
    enrollmentSource: { file: rel(csvPath), sha256: sha(csvText), label: 'AOE enrollment file' },
    joint: readJointDistricts(PATHS.jointDistricts),
    groupingBudgets: buildGroupingBudgets(operativeGroupings(groupings), registry, budgets, prefillSpending(edspend)),
    taxRates: parseYaml(readFileSync(join(PATHS.warehouse, 'tax-rates', 'fy2026.yaml'), 'utf8')) as CompareInputs['taxRates'],
    today: '2026-12-08',
    generated: '2026-12-08T00:00:00Z',
  });

  it('every group file has 11 fields on every line, one line per cell, and a source and year on every figure', () => {
    expect(doc.groups).toHaveLength(18);
    for (const g of doc.groups) {
      const csv = compareCsv(g);
      expect(csv.split('\n')[0]).toBe(HEADER);
      const rows = parseCsv(csv);
      const cells = g.rows.reduce((n, r) => n + Object.keys(r.cells).length + r.shared.length + 1, 0);
      expect(rows, `group ${g.number}`).toHaveLength(1 + cells);
      rows.forEach((l, i) => expect(l, `group ${g.number} line ${i}`).toHaveLength(11));
      for (const l of rows.slice(1)) {
        if (l[6] === 'value' || l[6] === 'range') {
          expect(l[8], `group ${g.number} ${l[0]} ${l[1]}`).not.toBe('');
          expect(l[7], `group ${g.number} ${l[0]} ${l[1]}`).not.toBe('');
        }
        if (l[6] === 'value') expect(l[2]).not.toBe('');
        if (l[6] === 'range') {
          expect(l[2]).toBe('');
          expect(l[5]).toBe('varies by town');
        }
      }
    }
  });
});
