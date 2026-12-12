import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { beforeAll, describe, expect, it } from 'vitest';

import { operativeGroupings, type GroupingsDoc } from '../committees.ts';
import { prefillSpending, type EdspendRecord } from '../edspend-prefill.ts';
import { walkFiles } from '../fs-walk.ts';
import { buildGroupingBudgets, type BudgetInput } from '../grouping-budgets.ts';
import { PATHS, rel } from '../paths.ts';
import { readRegistry } from '../registry/store.ts';
import { parseCsv } from '../small-sparse/enrollment.ts';
import { isBudgetRecordPath } from '../warehouse-budgets.ts';
import { readAssessments } from './assessment-rows.ts';
import { buildGroupCompare } from './build.ts';
import { readChronicAbsence } from './chronic-read.ts';
import { compareCsv, REASON_WORDS } from './csv.ts';
import { readFallEnrollment } from './enrollment-read.ts';
import { readCompareRows } from './rows.ts';
import { committeesForCompare, readJointDistricts } from './rollup.ts';
import { readStudentInfo } from './student-info-read.ts';
import type { CompareCell, CompareInputs, CompareRow, GroupCompare, GroupCompareDoc, ReasonCode, SourceRef } from './types.ts';

const HEADER = 'measure,member,value,value_low,value_high,range_reason,cell_state,school_year,source_file,file_sha256,note,extract_sha256';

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
const X26 = '275dde18e17f17a0befc0534dd2e8d7dbfd87d94373e03ca6a08999509c1c9b2';
const X24 = '94ee27706a6b0276c8775ad9f806299b51b1c2a8a6b7d348f03ca58a6d61338e';
const FULL26 = '263406663117134162324e7007968cef6472facce3e7687589147fe6abfbd60c';
const FULL24 = '57ba53f7d7b8b790aac6ebecf643841526e8e4728bd6e79033a520b71b6f82da';

const rowOf = (over: Partial<CompareRow> = {}): CompareRow => ({
  id: 'r1',
  heading: 'who',
  label: 'Pupils',
  unit: 'count',
  dataset: null,
  school_year: null,
  year: null,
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

  describe('a school shared by two members', () => {
    const shared = (members: string[]) => ({ members, label: 'Jay/Westfield School', cell: cell({ value: 67, notes: ['shared_school' as const] }) });
    const noSchool = cell({ state: 'no_school', value: null });

    it('says on each member line that the school is on the combined line', () => {
      const g = groupOf(
        [rowOf({ cells: { 'town/a': noSchool, 'town/b': noSchool, 'town/c': cell({ value: 4 }) }, shared: [shared(['town/a', 'town/b'])] })],
        { 'town/a': 'Jay', 'town/b': 'Westfield', 'town/c': 'Other' },
      );
      const rows = lines(compareCsv(g));
      expect(rows[1]![1]).toBe('Jay');
      expect(rows[1]![6]).toBe('no_school');
      expect(rows[1]![10]).toBe('shares a school with Westfield; see the combined line');
      expect(rows[2]![10]).toBe('shares a school with Jay; see the combined line');
      expect(rows[3]![10]).toBe(''); // Other is not in the shared cell
      expect(rows[4]![1]).toBe('Jay + Westfield');
    });

    it('names every other member of a school shared by three', () => {
      const g = groupOf(
        [rowOf({ cells: { 'town/a': noSchool, 'town/b': noSchool, 'town/c': noSchool }, shared: [shared(['town/a', 'town/b', 'town/c'])] })],
        { 'town/a': 'A', 'town/b': 'B', 'town/c': 'C' },
      );
      expect(lines(compareCsv(g))[1]![10]).toBe('shares a school with B + C; see the combined line');
    });

    it('puts the sharing words after any other note on the line', () => {
      const g = groupOf(
        [rowOf({ cells: { 'town/a': cell({ state: 'no_school', value: null, notes: ['may_leave_out_closed_schools'] }), 'town/b': noSchool }, shared: [shared(['town/a', 'town/b'])] })],
        { 'town/a': 'A', 'town/b': 'B' },
      );
      expect(lines(compareCsv(g))[1]![10]).toBe('may leave out closed schools; shares a school with B; see the combined line');
    });
  });

  describe('the supervisory union rows', () => {
    const union = (over: Partial<CompareCell> = {}) => cell({ value: 0.9, notes: ['whole_union'], ...over });
    const inUnion = cell({ state: 'shown_in_union', value: null });

    it('a shown_in_union member line has an empty value and the note "see the supervisory union line"', () => {
      const g = groupOf(
        [rowOf({ cells: { 'town/a': inUnion, 'town/b': inUnion }, shared: [{ members: ['town/a', 'town/b'], label: 'A Union', cell: union() }] })],
        { 'town/a': 'Alpha', 'town/b': 'Beta' },
      );
      const rows = lines(compareCsv(g));
      for (const l of rows.slice(1, 3)) {
        expect(l[2]).toBe('');
        expect(l[6]).toBe('shown_in_union');
        expect(l[10]).toBe('see the supervisory union line');
      }
      expect(rows[3]![1]).toBe('Alpha + Beta');
    });

    it('a one-member union says the same, never "shares a school"', () => {
      const g = groupOf([rowOf({ cells: { 'town/a': inUnion }, shared: [{ members: ['town/a'], label: 'A Union', cell: union() }] })]);
      expect(lines(compareCsv(g))[1]![10]).toBe('see the supervisory union line');
    });

    it('whole_union is "whole supervisory union"', () => {
      const g = groupOf([rowOf({ cells: { 'town/a': inUnion }, shared: [{ members: ['town/a'], label: 'A Union', cell: union() }] })]);
      expect(lines(compareCsv(g))[2]![10]).toBe('whole supervisory union');
    });

    it('union_in_other_groups is "also has districts in group <n>"; several are "groups <n> and <m>"', () => {
      const one = union({ notes: ['whole_union', 'union_in_other_groups'], other_groups: [7] });
      const two = union({ notes: ['whole_union', 'union_in_other_groups'], other_groups: [11, 20] });
      const g = groupOf([rowOf({ cells: { 'town/a': inUnion }, shared: [{ members: ['town/a'], label: 'A Union', cell: one }] })]);
      expect(lines(compareCsv(g))[2]![10]).toBe('whole supervisory union; also has districts in group 7');
      const h = groupOf([rowOf({ cells: { 'town/a': inUnion }, shared: [{ members: ['town/a'], label: 'A Union', cell: two }] })]);
      expect(lines(compareCsv(h))[2]![10]).toBe('whole supervisory union; also has districts in groups 11 and 20');
    });

    it('union_in_other_groups with no other_groups stops: a note with no group would say nothing', () => {
      const bad = union({ notes: ['whole_union', 'union_in_other_groups'] });
      const g = groupOf([rowOf({ cells: { 'town/a': inUnion }, shared: [{ members: ['town/a'], label: 'A Union', cell: bad }] })]);
      expect(() => compareCsv(g)).toThrow(/other groups/);
    });

    it('part_withheld, rate_only and union_outside_group say why in note', () => {
      const words: [NonNullable<ReasonCode>, CompareCell['state'], string][] = [
        ['part_withheld', 'cannot_be_totaled', 'the state hides the count for one or more schools'],
        ['rate_only', 'not_totaled', 'the state gives a percent, not counts, so the parts cannot be added up'],
        ['union_outside_group', 'not_totaled', 'a supervisory union here also has districts in another group'],
      ];
      for (const [reason, state, text] of words) {
        const g = groupOf([rowOf({ group: cell({ state, value: null, reason }) })]);
        const l = lines(compareCsv(g))[2]!;
        expect(l[6]).toBe(state);
        expect(l[2]).toBe('');
        expect(l[10]).toBe(text);
      }
    });

    it('a withheld cell keeps its state and leaves value empty', () => {
      const g = groupOf([rowOf({ cells: { 'town/a': cell({ state: 'withheld', value: null, withheld_schools: 1 }) } })]);
      const l = lines(compareCsv(g))[1]!;
      expect(l[6]).toBe('withheld');
      expect(l[2]).toBe('');
    });
  });

  it('stops, naming the group and the measure, when a member has no cell', () => {
    const g = groupOf([rowOf({ cells: {} })]);
    expect(() => compareCsv(g)).toThrow(/group 1.*Pupils.*A/s);
  });

  it('quotes a member name with a comma, a quote or an ampersand so the row still has 12 fields', () => {
    const name = 'Lamoille North MUSD & Lamoille USD, "A"';
    const csv = compareCsv(groupOf([rowOf()], { 'town/a': name }));
    const line = lines(csv)[1]!;
    expect(line).toHaveLength(12);
    expect(line[1]).toBe(name);
    expect(csv).toContain('"Lamoille North MUSD & Lamoille USD, ""A"""');
  });

  it('quotes a measure with a newline and keeps 12 fields', () => {
    const csv = compareCsv(groupOf([rowOf({ label: 'Two\nlines' })]));
    for (const l of lines(csv)) expect(l).toHaveLength(12);
    expect(lines(csv)[1]![0]).toBe('Two\nlines');
  });

  it('a value fills value only; low, high and reason stay empty', () => {
    const line = lines(compareCsv(groupOf([rowOf()])))[1]!;
    expect(line).toEqual(['Pupils', 'A', '10', '', '', '', 'value', '2025-26', 'intake/x.csv', 'abc123', '', '']);
  });

  it('a range leaves value empty and fills low, high and "varies by town"', () => {
    const range = cell({ state: 'range', value: null, low: 1.2, high: 1.5, notes: ['varies_by_town'], year: 'FY2026' });
    const g = groupOf([rowOf({ unit: 'rate', cells: { 'town/a': cell() }, group: range })]);
    const line = lines(compareCsv(g))[2]!;
    expect(line.slice(2, 8)).toEqual(['', '1.2', '1.5', 'varies by town', 'range', 'FY2026']);
    expect(line[8]).toBe('intake/x.csv');
  });

  it("a range with note rounded_in_source says \"two decimal places in the state's file\" in range_reason, and the note in words", () => {
    const range = cell({ state: 'range', value: null, low: 0.39, high: 0.41, notes: ['whole_union', 'rounded_in_source'], year: '2023-24' });
    const g = groupOf([rowOf({ unit: 'percent', cells: { 'town/a': cell() }, group: range })]);
    const line = lines(compareCsv(g))[2]!;
    expect(line.slice(2, 8)).toEqual(['', '0.39', '0.41', "two decimal places in the state's file", 'range', '2023-24']);
    expect(line[10]).toBe("whole supervisory union; the state's file gives percents to two decimal places (like 0.43 for 43%)");
  });

  it('rounded_in_source in words on a value line too; the tax range keeps "varies by town"', () => {
    const v = cell({ notes: ['rounded_in_source'] });
    expect(lines(compareCsv(groupOf([rowOf({ cells: { 'town/a': v } })])))[1]![10]).toBe("the state's file gives percents to two decimal places (like 0.43 for 43%)");
    const tax = cell({ state: 'range', value: null, low: 1.2, high: 1.5, notes: ['varies_by_town'], year: 'FY2026' });
    expect(lines(compareCsv(groupOf([rowOf({ group: tax })])))[2]![5]).toBe('varies by town');
  });

  it("a source that links to an extract gives the full download's hash in file_sha256 and the extract's own in extract_sha256; any other source leaves extract_sha256 empty", () => {
    const extract: SourceRef = { file: 'warehouse/aoe-assessment/2026-all-students-ela-math.csv', sha256: 'full1', extract_sha256: 'part1', label: 'A' };
    const [header, a] = lines(compareCsv(groupOf([rowOf({ source: extract })])));
    expect(header!.slice(8)).toEqual(['source_file', 'file_sha256', 'note', 'extract_sha256']);
    expect(a!.slice(8)).toEqual(['warehouse/aoe-assessment/2026-all-students-ela-math.csv', 'full1', '', 'part1']);
    const [, b] = lines(compareCsv(groupOf([rowOf()])));
    expect(b!.slice(8)).toEqual(['intake/x.csv', 'abc123', '', '']);
  });

  it('union_values_disagree says why in note', () => {
    const c = cell({ state: 'not_published', value: null, reason: 'union_values_disagree' });
    expect(lines(compareCsv(groupOf([rowOf({ cells: { 'town/a': c } })])))[1]![10]).toBe(
      "schools in this supervisory union carry different union figures in the state's file",
    );
  });

  it('a no_school cell leaves value, low, high and reason empty and names its state', () => {
    const none = cell({ state: 'no_school', value: null, year: null });
    const line = lines(compareCsv(groupOf([rowOf({ cells: { 'town/a': none } })])))[1]!;
    expect(line.slice(2, 8)).toEqual(['', '', '', '', 'no_school', '']);
  });

  it('a not_loaded cell with no reason keeps its state, leaves value empty and has an empty note', () => {
    const c = cell({ state: 'not_loaded', value: null, reason: null, year: null });
    const line = lines(compareCsv(groupOf([rowOf({ source: null, cells: { 'town/a': c } })])))[1]!;
    expect(line[2]).toBe('');
    expect(line[6]).toBe('not_loaded');
    expect(line[8]).toBe('');
    expect(line[10]).toBe('');
  });

  it('a blank cell with no reason adds nothing to note', () => {
    const c = cell({ state: 'state_does_not_publish', value: null, reason: null, year: null });
    const line = lines(compareCsv(groupOf([rowOf({ cells: { 'town/a': c } })])))[1]!;
    expect(line[10]).toBe('');
  });

  it('a not_totaled spending group cell says why in note', () => {
    const c = cell({ state: 'not_totaled', value: null, reason: 'mixed_years', year: null });
    const line = lines(compareCsv(groupOf([rowOf({ group: c })])))[2]!;
    expect(line[6]).toBe('not_totaled');
    expect(line[10]).toBe('the parts are from different years');
  });

  it('a hidden one-district group cell says why in note', () => {
    const c = cell({ state: 'hidden', value: null, reason: 'one_member', year: null });
    const line = lines(compareCsv(groupOf([rowOf({ group: c })])))[2]!;
    expect(line[10]).toBe('this group has only one district');
  });

  it('a tax cell with a town we could not match says why in note', () => {
    const c = cell({ state: 'not_published', value: null, reason: 'town_without_rate', year: null });
    const line = lines(compareCsv(groupOf([rowOf({ cells: { 'town/a': c } })])))[1]!;
    expect(line[10]).toBe("we could not match every town here to the state's table");
  });

  it('a not_loaded tax cell with no town list says why in note', () => {
    const c = cell({ state: 'not_loaded', value: null, reason: 'no_town_list', year: null });
    const line = lines(compareCsv(groupOf([rowOf({ cells: { 'town/a': c } })])))[1]!;
    expect(line[10]).toBe('we do not have a list of towns for this district yet');
  });

  it('reason words follow the other notes, joined with "; "', () => {
    const c = cell({ state: 'not_totaled', value: null, reason: 'part_missing', notes: ['may_leave_out_closed_schools'], year: null });
    const line = lines(compareCsv(groupOf([rowOf({ group: c })])))[2]!;
    expect(line[10]).toBe('may leave out closed schools; one or more parts have no figure');
  });

  it('a value or range cell never gets reason words, even if it carries a reason', () => {
    const c = cell({ reason: 'two_records_one_figure' });
    const line = lines(compareCsv(groupOf([rowOf({ cells: { 'town/a': c } })])))[1]!;
    expect(line[10]).toBe('');
  });

  it('REASON_WORDS has a plain phrase for every reason code', () => {
    const codes: NonNullable<ReasonCode>[] = [
      'one_member',
      'part_missing',
      'mixed_years',
      'no_town_list',
      'town_without_rate',
      'two_records_one_figure',
      'part_withheld',
      'rate_only',
      'union_outside_group',
      'union_values_disagree',
    ];
    expect(Object.keys(REASON_WORDS).sort()).toEqual([...codes].sort());
    for (const c of codes) expect(REASON_WORDS[c].length).toBeGreaterThan(10);
  });

  it('joins notes with "; " in words', () => {
    const c = cell({ notes: ['may_leave_out_closed_schools', 'shared_school'] });
    const line = lines(compareCsv(groupOf([rowOf({ cells: { 'town/a': c } })])))[1]!;
    expect(line[10]).toBe('may leave out closed schools; shared school');
  });

  it('writes the group-total note for a school with no district in words', () => {
    const c = cell({ notes: ['includes_school_without_district'] });
    const line = lines(compareCsv(groupOf([rowOf({ group: c })])))[2]!;
    expect(line[10]).toBe('includes a school with no district yet');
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
  let doc: GroupCompareDoc;
  // Built once, before the test (the three files are read here).
  beforeAll(() => {
    ({ doc } = buildGroupCompare({
    committees: committeesForCompare(groupings, registry),
    rosterSource: { file: rel(PATHS.groupings), sha256: null, label: 'Merger study committee list' },
    registry,
    defs: readCompareRows(PATHS.compareRows),
    enrollment: readFallEnrollment(csvText),
    enrollmentSource: { file: rel(csvPath), sha256: sha(csvText), label: 'AOE enrollment file' },
    chronic: readChronicAbsence(readFileSync(PATHS.vedChronic, 'utf8')),
    chronicSource: { file: rel(PATHS.vedChronic), sha256: null, label: 'Chronic Absenteeism Download (Agency of Education)' },
    studentInfo: readStudentInfo(readFileSync(PATHS.vedStudentInfo, 'utf8')),
    studentInfoSource: { file: rel(PATHS.vedStudentInfo), sha256: null, label: 'Vermont Education Dashboard: Student Information (Agency of Education)' },
    assessments: readAssessments(PATHS.assessmentDir),
    joint: readJointDistricts(PATHS.jointDistricts),
    groupingBudgets: buildGroupingBudgets(operativeGroupings(groupings), registry, budgets, prefillSpending(edspend)),
    taxRates: parseYaml(readFileSync(join(PATHS.warehouse, 'tax-rates', 'fy2026.yaml'), 'utf8')) as CompareInputs['taxRates'],
    today: '2026-12-08',
    generated: '2026-12-08T00:00:00Z',
  }));
  });

  it('every group file has 12 fields on every line, one line per cell, and a source and year on every figure', () => {
    expect(doc.groups).toHaveLength(18);
    const seen: Record<string, number> = {};
    let ranges = 0;
    for (const g of doc.groups) {
      const csv = compareCsv(g);
      expect(csv.split('\n')[0]).toBe(HEADER);
      const rows = parseCsv(csv);
      const cells = g.rows.reduce((n, r) => n + Object.keys(r.cells).length + r.shared.length + 1, 0);
      expect(rows, `group ${g.number}`).toHaveLength(1 + cells);
      rows.forEach((l, i) => expect(l, `group ${g.number} line ${i}`).toHaveLength(12));
      // Only a state test line links to an extract: it gives the extract's own hash as well as the full download's.
      for (const l of rows.slice(1)) {
        const extract = l[8]!.startsWith('warehouse/aoe-assessment/');
        if (extract) {
          expect(l[11], `group ${g.number} ${l[0]} ${l[1]}`).toBe(l[8]!.includes('/2026-') ? X26 : X24);
          expect(l[9], `group ${g.number} ${l[0]} ${l[1]}`).toBe(l[8]!.includes('/2026-') ? FULL26 : FULL24);
        } else {
          expect(l[11], `group ${g.number} ${l[0]} ${l[1]}`).toBe('');
        }
      }
      // The same order compareCsv writes: member cells, shared cells, then the group cell.
      const cellsInOrder = g.rows.flatMap((r) => [
        ...g.members.flatMap((m) => (r.cells[m.key] ? [r.cells[m.key]!] : [])),
        ...r.shared.map((s) => s.cell),
        r.group,
      ]);
      cellsInOrder.forEach((c, i) => {
        const l = rows[i + 1]!;
        if (c.state !== 'value' && c.state !== 'range' && (c.reason !== null || c.state === 'not_totaled' || c.state === 'hidden')) {
          expect(l[10], `group ${g.number} line ${i + 1} (${c.state}/${c.reason})`).not.toBe('');
          seen[`${c.state}/${c.reason}`] = (seen[`${c.state}/${c.reason}`] ?? 0) + 1;
        }
      });
      for (const l of rows.slice(1)) {
        if (l[6] === 'value' || l[6] === 'range') {
          expect(l[8], `group ${g.number} ${l[0]} ${l[1]}`).not.toBe('');
          expect(l[7], `group ${g.number} ${l[0]} ${l[1]}`).not.toBe('');
        }
        if (l[6] === 'value') expect(l[2]).not.toBe('');
        if (l[6] === 'range') {
          expect(l[2]).toBe('');
          // A state test range comes from the file's two decimal places; a tax range from the towns.
          const rounded = l[10]!.includes("the state's file gives percents to two decimal places (like 0.43 for 43%)");
          expect(l[5]).toBe(rounded ? "two decimal places in the state's file" : 'varies by town');
          if (rounded) ranges++;
        }
      }
    }
    // A member under a shared school says so; no other no_school line in any of the 18 files has a shared cell.
    // A member under its union's line says so. Lines are matched to rows by position: several rows
    // share the label "Same measure".
    let sharedLines = 0;
    let unionLines = 0;
    for (const g of doc.groups) {
      const rows = parseCsv(compareCsv(g));
      let at = 1;
      for (const r of g.rows) {
        for (const m of g.members) {
          const l = rows[at++]!;
          expect(l[1], `group ${g.number} ${r.id}`).toBe(m.name);
          if (l[6] === 'shown_in_union') {
            expect(l[2]).toBe('');
            expect(l[10], `group ${g.number} ${r.id} ${m.name}`).toBe('see the supervisory union line');
            unionLines++;
            continue;
          }
          if (l[6] !== 'no_school') continue;
          const shared = r.shared.some((s) => s.members.includes(m.key));
          expect(l[10]!.includes('shares a school with'), `group ${g.number} ${r.id} ${m.name}`).toBe(shared);
          if (shared) sharedLines++;
        }
        at += r.shared.length + 1;
      }
      expect(at).toBe(rows.length);
    }
    // Group 12: Jay and Westfield, on the two enrollment rows, the two chronic absence rows and the two state test district rows.
    expect(sharedLines).toBe(12);
    // 116 members on each of the nine union rows (five from stage 2, four state test rows).
    expect(unionLines).toBe(9 * 116);
    // The 2023-24 union rows have ranges from the state's rounding.
    expect(ranges).toBeGreaterThan(0);
    const g12 = parseCsv(compareCsv(doc.groups.find((g) => g.number === 12)!));
    const jay = g12.find((l) => l[1] === 'Jay School District' && l[0]!.startsWith('Pupils in its own'))!;
    expect(jay[10]).toBe('shares a school with Westfield School District; see the combined line');
    // Counted from the committed data: these are the blanks that lose their reason without the note.
    expect(seen['not_totaled/mixed_years']).toBe(10);
    expect(seen['not_totaled/part_missing']).toBe(6);
    expect(seen['hidden/one_member']).toBe(26);
    expect(seen['not_loaded/no_town_list']).toBe(4);
    expect(seen['not_published/town_without_rate']).toBe(4);
    console.log('reasoned blanks:', JSON.stringify(seen));
  });

  it('on every group CSV, no two lines for the same member share a measure and a school year, and no measure is just "Same measure"', () => {
    let lines = 0;
    for (const g of doc.groups) {
      const seen = new Set<string>();
      for (const l of parseCsv(compareCsv(g)).slice(1)) {
        // A district that is its whole union has two lines on a union row: its own (shown_in_union)
        // and the union's figure. They differ in cell state, so the state is part of the key.
        const key = [l[0], l[1], l[7], l[6]].join('|');
        expect(seen.has(key), `group ${g.number}: ${key}`).toBe(false);
        seen.add(key);
        expect(l[0], `group ${g.number}`).not.toMatch(/^Same measure/);
        lines++;
      }
    }
    expect(lines).toBeGreaterThan(1000);
  });

  it('the three 2018-19 lines say which measure and which year they are', () => {
    const g = doc.groups.find((x) => x.number === 14)!;
    const measures = new Set(parseCsv(compareCsv(g)).slice(1).map((l) => l[0]));
    expect(measures).toContain('Missed 10% or more of school days, 2018-19');
    expect(measures).toContain('Share of school days pupils were in school, 2018-19');
    expect(measures).toContain('Finished high school in four years, 2018-19');
  });
});
