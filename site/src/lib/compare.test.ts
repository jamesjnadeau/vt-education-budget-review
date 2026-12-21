import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type {
  CellNote,
  CompareCell,
  CompareMember,
  CompareRow,
  ReasonCode,
  SourceRef,
} from '../../../tools/src/compare/types.ts';
import {
  BANNED_CLAIM_WORDS,
  PAGE_WORDS,
  cellText,
  rowCellText,
  cellYear,
  figuresWithoutSource,
  noteText,
  orderColumns,
  rowCells,
  rowLabel,
  rowNote,
  rowSourceLine,
  rowSourceParts,
  schoolLine,
  schoolsTitle,
  sourceList,
  splitTerm,
  unionNoteContext,
} from './compare.ts';
import { compareCsv } from '../../../tools/src/compare/csv.ts';
import type { GroupCompareDoc } from '../../../tools/src/compare/types.ts';
import type { SchoolRef } from '../../../tools/src/compare/rollup.ts';

// ------------------------------------------------------------ fixtures

const cell = (over: Partial<CompareCell> = {}): CompareCell => ({
  state: 'value',
  value: null,
  low: null,
  high: null,
  reason: null,
  notes: [],
  year: null,
  schools: [],
  ...over,
});

const FILE: SourceRef = {
  file: 'intake/x.csv',
  sha256: 'abc',
  label: 'Vermont Education Dashboard: Enrollment (Agency of Education)',
};

const row = (over: Partial<CompareRow> = {}): CompareRow => ({
  id: 'x',
  heading: 'who',
  label: 'A row label',
  unit: 'count',
  dataset: null,
  school_year: null,
  year: null,
  fall_year: null,
  earlier_basis: null,
  source: FILE,
  cells: {},
  shared: [],
  group: cell({ state: 'hidden', reason: 'one_member' }),
  ...over,
});

const member = (key: string, name = key): CompareMember => ({ key, name, slugs: [key] });

// ------------------------------------------------------------ the brief's wording table

describe('rowLabel (every row of the wording table)', () => {
  it.each([
    ['enrollment_latest', 2025, null, 'Pupils in its own schools (count on Oct. 1, 2025)'],
    ['enrollment_earlier', 2019, 'anchor', 'Same count, fall 2019 (before the pandemic)'],
    ['enrollment_earlier', 2017, 'earlier', 'Same count, fall 2017 (before the pandemic)'],
    ['enrollment_earlier', 2022, 'after_pandemic', 'Same count, fall 2022 (after the pandemic)'],
    ['enrollment_earlier', 2020, 'pandemic_year', 'Same count, fall 2020 (a pandemic year)'],
  ] as const)('%s, fall %s, %s', (id, fall, basis, text) => {
    const label = id === 'enrollment_latest' ? 'Pupils in its own schools' : 'Same count';
    expect(rowLabel(row({ id, label, fall_year: fall, earlier_basis: basis }))).toBe(text);
  });

  it('uses the row label for any other row', () => {
    expect(rowLabel(row({ id: 'pupils_live_here', label: 'Pupils who live here' }))).toBe('Pupils who live here');
    expect(rowLabel(row({ id: 'homestead_rate', label: 'Homestead school tax rate' }))).toBe(
      'Homestead school tax rate',
    );
  });

  it('uses the plain row label when an enrollment row has no year (nothing to name)', () => {
    expect(rowLabel(row({ id: 'enrollment_earlier', label: 'Same count', fall_year: null }))).toBe('Same count');
    expect(rowLabel(row({ id: 'enrollment_latest', label: 'Pupils in its own schools', fall_year: null }))).toBe(
      'Pupils in its own schools',
    );
  });
});

describe('cellText (every row of the wording table)', () => {
  const ranged = (low: number, high: number) => cell({ state: 'range', low, high });
  const reasoned = (state: CompareCell['state'], reason: ReasonCode = null) => cell({ state, reason });

  it.each([
    ['value, count 1400', cell({ value: 1400 }), 'count', '1,400'],
    ['value, dollars 12345678', cell({ value: 12345678 }), 'dollars', '$12,345,678'],
    ['value, rate 1.8916', cell({ value: 1.8916 }), 'rate', '$1.8916'],
    ['range, rate', ranged(1.4052, 1.8916), 'rate', '$1.4052 to $1.8916'],
    ['no_school', reasoned('no_school'), 'count', 'No school of its own that year, so there is nothing to count here'],
    ['state_does_not_publish', reasoned('state_does_not_publish'), 'rate', 'The state does not publish this'],
    ['not_published', reasoned('not_published'), 'rate', 'Not published'],
    [
      'not_published, town_without_rate',
      reasoned('not_published', 'town_without_rate'),
      'rate',
      "We could not match every town here to the state's table.",
    ],
    ['not_loaded', reasoned('not_loaded'), 'rate', 'No current figure. The state has not posted a current public file for this.'],
    [
      'not_loaded, no_town_list',
      reasoned('not_loaded', 'no_town_list'),
      'rate',
      "Not loaded yet. We do not have this district's list of towns.",
    ],
    [
      'not_loaded, two_records_one_figure',
      reasoned('not_loaded', 'two_records_one_figure'),
      'dollars',
      "Not loaded yet. We have only part of this district's figure.",
    ],
    ['withheld', reasoned('withheld'), 'count', 'Withheld to protect students'],
    [
      'not_totaled, part_missing',
      reasoned('not_totaled', 'part_missing'),
      'count',
      'Not totaled. One or more districts have no figure.',
    ],
    [
      'not_totaled, mixed_years',
      reasoned('not_totaled', 'mixed_years'),
      'dollars',
      'Not totaled. The figures are from different years.',
    ],
    ['hidden', reasoned('hidden', 'one_member'), 'count', ''],
  ] as [string, CompareCell, 'count' | 'dollars' | 'rate', string][])('%s', (_name, c, unit, text) => {
    expect(cellText(c, unit)).toBe(text);
  });

  it('does not change the figure when the cell also carries its own source', () => {
    const c = cell({ value: 3037800, source: { file: 'warehouse/a.yaml', sha256: null, label: 'A budget, FY2026' } });
    expect(cellText(c, 'dollars')).toBe('$3,037,800');
  });

  it('shows a tax range as low to high, never one number', () => {
    expect(cellText(cell({ state: 'range', low: 1.0038, high: 1.6439 }), 'rate')).toBe('$1.0038 to $1.6439');
  });

  it('keeps four decimals on a rate that ends in zeros', () => {
    expect(cellText(cell({ value: 1.5 }), 'rate')).toBe('$1.5000');
  });

  it('shows a count of zero as 0, not as a blank', () => {
    expect(cellText(cell({ value: 0 }), 'count')).toBe('0');
  });

  // Pairs the brief's table does not list. Each is a plain line added here.
  describe('added wording for pairs the brief does not list', () => {
    it.each([
      ['not_totaled, no reason', cell({ state: 'not_totaled' }), 'Not totaled. We could not add these figures up.'],
      [
        'not_totaled, one_member (never built; safe)',
        cell({ state: 'not_totaled', reason: 'one_member' }),
        'Not totaled. We could not add these figures up.',
      ],
      [
        'cannot_be_totaled',
        cell({ state: 'cannot_be_totaled' }),
        'Cannot be totaled. A part of it is hidden, so we cannot add it up.',
      ],
      [
        'not_published, no_town_list falls back',
        cell({ state: 'not_published', reason: 'no_town_list' }),
        'Not published',
      ],
      [
        'not_loaded, town_without_rate falls back',
        cell({ state: 'not_loaded', reason: 'town_without_rate' }),
        'Not loaded yet',
      ],
    ] as [string, CompareCell, string][])('%s', (_n, c, text) => {
      expect(cellText(c, 'count')).toBe(text);
    });
  });

  it('never prints undefined, null, NaN or [object for any state, reason and unit', () => {
    const states: CompareCell['state'][] = [
      'value',
      'range',
      'no_school',
      'state_does_not_publish',
      'not_published',
      'not_loaded',
      'withheld',
      'not_totaled',
      'cannot_be_totaled',
      'hidden',
      'shown_in_union',
    ];
    const reasons: ReasonCode[] = [
      null,
      'one_member',
      'part_missing',
      'mixed_years',
      'no_town_list',
      'town_without_rate',
      'two_records_one_figure',
      'part_withheld',
      'rate_only',
      'union_outside_group',
    ];
    for (const state of states)
      for (const reason of reasons)
        for (const unit of ['count', 'dollars', 'rate', 'percent'] as const) {
          const text = cellText(cell({ state, reason, value: 5, low: 1, high: 2 }), unit);
          expect(text).not.toMatch(/undefined|null|NaN|\[object/);
          if (state !== 'hidden') expect(text.length).toBeGreaterThan(0);
        }
  });

  it('never uses a banned claim word in any cell text, for any state, reason and unit', () => {
    const states: CompareCell['state'][] = [
      'value', 'range', 'no_school', 'state_does_not_publish', 'not_published',
      'not_loaded', 'withheld', 'not_totaled', 'cannot_be_totaled', 'hidden', 'shown_in_union',
    ];
    const reasons: ReasonCode[] = [
      null, 'one_member', 'part_missing', 'mixed_years', 'no_town_list', 'town_without_rate', 'two_records_one_figure',
      'part_withheld', 'rate_only', 'union_outside_group',
    ];
    for (const state of states)
      for (const reason of reasons)
        for (const unit of ['count', 'dollars', 'rate', 'percent'] as const) {
          expect(cellText(cell({ state, reason, value: 5, low: 1, high: 2 }), unit)).not.toMatch(BANNED_CLAIM_WORDS);
        }
  });

  it('stops, rather than printing NaN, when a value cell has no number', () => {
    expect(() => cellText(cell({ state: 'value', value: null }), 'count')).toThrow(/no number/);
    expect(() => cellText(cell({ state: 'range', low: null, high: 2 }), 'rate')).toThrow(/no number/);
  });
});

describe('noteText (every row of the wording table)', () => {
  it.each([
    ['may_leave_out_closed_schools', 'May leave out closed schools'],
    ['shared_school', 'Shared school, counted once'],
    ['varies_by_town', 'Varies by town'],
    ['includes_school_without_district', 'Includes a school with no district yet'],
  ] as [CellNote, string][])('%s', (note, text) => {
    expect(noteText(note)).toBe(text);
  });
});

// ------------------------------------------------------------ column order

describe('orderColumns', () => {
  const A = member('A');
  const Jay = member('Jay');
  const B = member('B');
  const W = member('Westfield');

  it('keeps roster order when no row has a shared cell', () => {
    const rows = [row({ shared: [] }), row({ shared: [] })];
    expect(orderColumns([A, Jay, B, W], rows).map((m) => m.key)).toEqual(['A', 'Jay', 'B', 'Westfield']);
  });

  it('puts the members of a shared cell next to the first of them', () => {
    const rows = [
      row(),
      row({ shared: [{ members: ['Jay', 'Westfield'], label: 'Jay/Westfield School', cell: cell({ value: 67 }) }] }),
    ];
    expect(orderColumns([A, Jay, B, W], rows).map((m) => m.key)).toEqual(['A', 'Jay', 'Westfield', 'B']);
  });

  it('does not move a member that is already next to the first one', () => {
    const rows = [row({ shared: [{ members: ['Jay', 'B'], label: 'S', cell: cell({ value: 1 }) }] })];
    expect(orderColumns([A, Jay, B, W], rows).map((m) => m.key)).toEqual(['A', 'Jay', 'B', 'Westfield']);
  });

  it('lists every member exactly once, even when shared cells overlap', () => {
    const rows = [
      row({
        shared: [
          { members: ['Jay', 'Westfield'], label: 'S1', cell: cell({ value: 1 }) },
          { members: ['Westfield', 'A'], label: 'S2', cell: cell({ value: 1 }) },
        ],
      }),
    ];
    const keys = orderColumns([A, Jay, B, W], rows).map((m) => m.key);
    expect([...keys].sort()).toEqual(['A', 'B', 'Jay', 'Westfield']);
  });

  it('keeps a school shared by two members side by side inside the supervisory union that spans them both', () => {
    // Group 12's shape: a union over four members, a school run jointly by two of them.
    const C = member('C');
    const union = { members: ['A', 'Jay', 'B', 'Westfield'], label: 'U', cell: cell({ state: 'value', value: 0.9 }) };
    const joint = { members: ['Jay', 'Westfield'], label: 'Jay/Westfield School', cell: cell({ value: 67 }) };
    const rows = [row({ shared: [joint] }), row({ shared: [union, { members: ['C'], label: 'V', cell: cell({ value: 0.8 }) }] })];
    const ordered = orderColumns([A, Jay, B, W, C], rows);
    expect(ordered.map((m) => m.key)).toEqual(['A', 'Jay', 'Westfield', 'B', 'C']);
    const keys = ['A', 'Jay', 'B', 'Westfield', 'C'];
    const jointRow = row({ cells: Object.fromEntries(keys.map((k) => [k, cell({ state: 'no_school' })])), shared: [joint] });
    const unionV = { members: ['C'], label: 'V', cell: cell({ value: 0.8 }) };
    const unionRow = row({ cells: Object.fromEntries(keys.map((k) => [k, cell({ state: 'shown_in_union' })])), shared: [union, unionV] });
    expect(rowCells(ordered, jointRow).map((c) => c.span)).toEqual([1, 2, 1, 1]);
    expect(rowCells(ordered, unionRow).map((c) => [c.kind, c.span])).toEqual([
      ['shared', 4],
      ['shared', 1],
    ]);
  });

  it('ignores a shared member that is not a column', () => {
    const rows = [row({ shared: [{ members: ['Jay', 'Ghost'], label: 'S', cell: cell({ value: 1 }) }] })];
    expect(orderColumns([A, Jay, B], rows).map((m) => m.key)).toEqual(['A', 'Jay', 'B']);
  });
});

// ------------------------------------------------------------ where a row's cells go

describe('rowCells', () => {
  const A = member('A');
  const Jay = member('Jay');
  const B = member('B');
  const W = member('Westfield');
  const shared = { members: ['Jay', 'Westfield'], label: 'Jay/Westfield School', cell: cell({ value: 67 }) };
  const none = cell({ state: 'no_school' });

  it('gives one cell per member when nothing is shared', () => {
    const r = row({ cells: { A: cell({ value: 1 }), B: cell({ value: 2 }) } });
    const out = rowCells([A, B], r);
    expect(out.map((c) => c.kind)).toEqual(['member', 'member']);
    expect(out.map((c) => c.span)).toEqual([1, 1]);
  });

  it('draws a shared cell once, over its members', () => {
    const r = row({
      cells: { A: cell({ value: 1 }), Jay: none, Westfield: none, B: cell({ value: 2 }) },
      shared: [shared],
    });
    const out = rowCells([A, Jay, W, B], r);
    expect(out.map((c) => [c.kind, c.span])).toEqual([
      ['member', 1],
      ['shared', 2],
      ['member', 1],
    ]);
    const s = out[1]!;
    expect(s.kind === 'shared' && s.label).toBe('Jay/Westfield School');
  });

  it('stops when the members of a shared cell are not side by side', () => {
    const r = row({ cells: { A: cell(), Jay: none, B: cell(), Westfield: none }, shared: [shared] });
    expect(() => rowCells([A, Jay, B, W], r)).toThrow(/side by side/);
  });

  it('stops when a member under a shared cell also has a figure of its own', () => {
    const r = row({ cells: { Jay: cell({ value: 5 }), Westfield: none }, shared: [shared] });
    expect(() => rowCells([Jay, W], r)).toThrow(/own figure/);
  });

  it('stops when a member has no cell at all', () => {
    expect(() => rowCells([A], row({ cells: {} }))).toThrow(/no cell/);
  });
});

// ------------------------------------------------------------ sources

const SUM: SourceRef = {
  file: '(sum of the districts shown)',
  sha256: null,
  label: 'Sum of the district figures shown above',
};
const BUDGET_A: SourceRef = { file: 'warehouse/a.yaml', sha256: null, label: 'A district budget, FY2026' };
const BUDGET_B: SourceRef = { file: 'warehouse/b.yaml', sha256: null, label: 'B district budget, FY2027' };

describe('rowSourceLine', () => {
  it('prints the label and the year the cells carry', () => {
    const r = row({ cells: { A: cell({ value: 1, year: '2025-26' }) } });
    expect(rowSourceLine(r)).toBe('Source: Vermont Education Dashboard: Enrollment (Agency of Education), 2025-26.');
  });

  it('does not repeat a year the label already names', () => {
    const src = { ...FILE, label: 'Vermont Tax Department education tax rates table, FY2026' };
    const r = row({ source: src, cells: { A: cell({ value: 1, year: 'FY2026' }) } });
    expect(rowSourceLine(r)).toBe('Source: Vermont Tax Department education tax rates table, FY2026.');
  });

  it('names the year only once when every cell has the same year, group cell included', () => {
    const r = row({
      cells: { A: cell({ value: 1, year: 'FY2025' }), B: cell({ value: 1, year: 'FY2025' }) },
      group: cell({ value: 2, year: 'FY2025' }),
    });
    expect(rowSourceLine(r)).toBe(`Source: ${FILE.label}, FY2025.`);
  });

  it('names every year when the cells differ', () => {
    const r = row({ cells: { A: cell({ value: 1, year: '2025-26' }), B: cell({ value: 1, year: '2024-25' }) } });
    expect(rowSourceLine(r)).toBe(`Source: ${FILE.label}, 2024-25 and 2025-26.`);
  });

  it('prints the label alone when no cell has a year', () => {
    expect(rowSourceLine(row({ cells: { A: cell({ state: 'no_school' }) } }))).toBe(`Source: ${FILE.label}.`);
  });

  it('is null for a row that has no source of its own', () => {
    expect(rowSourceLine(row({ source: null }))).toBeNull();
  });

  it('counts a shared cell year too', () => {
    const r = row({ shared: [{ members: ['A', 'B'], label: 'S', cell: cell({ value: 3, year: '2019-20' }) }] });
    expect(rowSourceLine(r)).toBe(`Source: ${FILE.label}, 2019-20.`);
  });
});

describe('sourceList (spending: each figure has its own source)', () => {
  const A = member('A', 'Alpha');
  const B = member('B', 'Beta');
  const spending = (over: Partial<CompareRow> = {}) =>
    row({
      id: 'education_spending',
      unit: 'dollars',
      source: null,
      cells: {
        A: cell({ value: 100, year: 'FY2026', source: BUDGET_A }),
        B: cell({ value: 200, year: 'FY2027', source: BUDGET_B }),
      },
      group: cell({ state: 'not_totaled', reason: 'mixed_years' }),
      ...over,
    });

  it('is null when the row has a source of its own (the source line covers it)', () => {
    expect(sourceList([A, B], row())).toBeNull();
  });

  it('lists each member with a figure, in column order, with its own label (labels differ)', () => {
    expect(sourceList([B, A], spending())).toEqual([
      'Beta: B district budget, FY2027',
      'Alpha: A district budget, FY2026',
    ]);
  });

  it('prints the label alone when it already starts with the member name', () => {
    const named: SourceRef = { file: 'warehouse/a.yaml', sha256: null, label: 'Alpha budget, FY2026' };
    const r = spending({ cells: { A: cell({ value: 1, source: named }), B: cell({ value: 2, source: BUDGET_B }) } });
    expect(sourceList([A, B], r)).toEqual(['Alpha budget, FY2026', 'Beta: B district budget, FY2027']);
  });

  it('prints a single label alone for a one-district group (name already in it)', () => {
    const named: SourceRef = { file: 'warehouse/a.yaml', sha256: null, label: 'Alpha budget, FY2027' };
    const r = spending({ cells: { A: cell({ value: 1, source: named }) } });
    expect(sourceList([A], r)).toEqual(['Alpha budget, FY2027']);
  });

  describe('when every figure has the same label', () => {
    const SAME: SourceRef = { file: 'warehouse/aoe-edspend/fy2026.yaml', sha256: null, label: 'State figures, FY2026 (Agency of Education)' };
    const same = (over: Partial<CompareRow> = {}) =>
      spending({
        cells: { A: cell({ value: 1, year: 'FY2026', source: SAME }), B: cell({ value: 2, year: 'FY2026', source: SAME }) },
        group: cell({ value: 3, year: 'FY2026', source: SUM }),
        ...over,
      });

    it('collapses to one line, then the group total line', () => {
      expect(sourceList([A, B], same())).toEqual([
        'All districts: State figures, FY2026 (Agency of Education)',
        'Whole group: Sum of the district figures shown above',
      ]);
    });

    it('collapses with no group line when the group has no figure', () => {
      expect(sourceList([A, B], same({ group: cell({ state: 'hidden' }) }))).toEqual([
        'All districts: State figures, FY2026 (Agency of Education)',
      ]);
    });

    it('does not say "All districts" when a district has no figure', () => {
      const C = member('C', 'Gamma');
      const r = same({ cells: { A: cell({ value: 1, source: SAME }), B: cell({ value: 2, source: SAME }), C: cell({ state: 'not_loaded' }) } });
      expect(sourceList([A, B, C], r)![0]).toBe('Districts with a figure: State figures, FY2026 (Agency of Education)');
    });
  });

  it('adds the group total when it has a figure', () => {
    const r = spending({ group: cell({ value: 300, year: 'FY2026', source: SUM }) });
    expect(sourceList([A, B], r)).toEqual([
      'Alpha: A district budget, FY2026',
      'Beta: B district budget, FY2027',
      'Whole group: Sum of the district figures shown above',
    ]);
  });

  it('skips a member with no figure', () => {
    const r = spending({ cells: { A: cell({ value: 100, source: BUDGET_A }), B: cell({ state: 'not_loaded' }) } });
    expect(sourceList([A, B], r)).toEqual(['Alpha: A district budget, FY2026']);
  });

  it('lists a range cell too', () => {
    const r = spending({
      cells: { A: cell({ state: 'range', low: 1, high: 2, source: BUDGET_A }), B: cell({ state: 'not_loaded' }) },
    });
    expect(sourceList([A, B], r)).toEqual(['Alpha: A district budget, FY2026']);
  });

  it('is an empty list, not null, when a row with no source has no figures', () => {
    const r = spending({ cells: { A: cell({ state: 'not_loaded' }), B: cell({ state: 'not_loaded' }) } });
    expect(sourceList([A, B], r)).toEqual([]);
  });

  it('never carries a file path or a link', () => {
    const lines = sourceList([A, B], spending({ group: cell({ value: 300, source: SUM }) }))!;
    for (const l of lines) expect(l).not.toMatch(/warehouse|\.yaml|\(sum of|https?:/);
  });
});

describe('figuresWithoutSource', () => {
  const A = member('A', 'Alpha');

  it('is empty when every figure has the row source or its own', () => {
    expect(figuresWithoutSource([A], row({ cells: { A: cell({ value: 1 }) } }))).toEqual([]);
    const own = row({ source: null, cells: { A: cell({ value: 1, source: BUDGET_A }) } });
    expect(figuresWithoutSource([A], own)).toEqual([]);
  });

  it('names a figure that has no source at all', () => {
    const bad = row({ id: 'education_spending', source: null, cells: { A: cell({ value: 1 }) } });
    expect(figuresWithoutSource([A], bad)).toEqual(['education_spending: Alpha']);
  });

  it('checks the group total and shared cells too', () => {
    const bad = row({
      id: 'r',
      source: null,
      cells: { A: cell({ state: 'not_loaded' }) },
      group: cell({ value: 5 }),
      shared: [{ members: ['A'], label: 'S', cell: cell({ value: 3 }) }],
    });
    expect(figuresWithoutSource([A], bad)).toEqual(['r: S', 'r: whole group']);
  });

  it('does not ask for a source on a cell that shows no figure', () => {
    const r = row({
      source: null,
      cells: { A: cell({ state: 'state_does_not_publish' }) },
      group: cell({ state: 'hidden' }),
    });
    expect(figuresWithoutSource([A], r)).toEqual([]);
  });
});

describe('cellYear', () => {
  it('shows the cell year under a figure when the row has no source line of its own', () => {
    expect(cellYear(cell({ value: 1, year: 'FY2026' }), row({ source: null }))).toBe('FY2026');
  });

  it('is null when the row source line carries the year', () => {
    expect(cellYear(cell({ value: 1, year: 'FY2026' }), row())).toBeNull();
  });

  it('is null for a cell with no figure or no year', () => {
    const r = row({ source: null });
    expect(cellYear(cell({ state: 'not_loaded', year: 'FY2026' }), r)).toBeNull();
    expect(cellYear(cell({ value: 1, year: null }), r)).toBeNull();
  });
});

describe('rowNote', () => {
  it('says what the tax figure is a rate of', () => {
    expect(rowNote(row({ id: 'homestead_rate' }))).toBe('Per $100 of property value');
  });
  it('is null for every other row', () => {
    expect(rowNote(row({ id: 'education_spending' }))).toBeNull();
  });
});

// ------------------------------------------------------------ banned words

describe('the words on the page', () => {
  const FIXED_BOX_SENTENCE = 'It does not rank them.';

  // Every string the page prints that lib/compare.ts owns: static text and the text builders' output.
  function allWording(): string[] {
    const out: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') out.push(v);
      else if (typeof v === 'function') {
        const f = v as (names: string[]) => string;
        out.push(f(['A Center']), f(['A Center', 'B Center']), f(['A', 'B', 'C']));
      } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(PAGE_WORDS);
    for (const n of ['may_leave_out_closed_schools', 'shared_school', 'varies_by_town', 'includes_school_without_district'] as const) {
      out.push(noteText(n));
    }
    return out;
  }

  it('keeps the compare-not sentence the brief fixes', () => {
    expect(PAGE_WORDS.notBox.text).toContain(FIXED_BOX_SENTENCE);
    expect(PAGE_WORDS.notBox.text.split(FIXED_BOX_SENTENCE).length - 1).toBe(1);
  });

  it('never says verified, rank, score, best, worst, average or mean (but for the fixed sentence)', () => {
    const text = allWording().join('\n').replace(FIXED_BOX_SENTENCE, '');
    expect(text).not.toMatch(BANNED_CLAIM_WORDS);
  });

  it('catches a banned word when one is there (the check itself works)', () => {
    for (const w of ['verified', 'ranks', 'score', 'best', 'worst', 'average', 'mean', 'Ranked', 'means']) {
      expect(`The ${w} figure`).toMatch(BANNED_CLAIM_WORDS);
    }
    expect('The meaning of it').not.toMatch(BANNED_CLAIM_WORDS);
  });

  it('writes the tech center sentence for one center and for many', () => {
    expect(PAGE_WORDS.techCenter(['River Valley Technical Center'])).toBe(
      'River Valley Technical Center is a career and technical center. It is part of this group, but it is not a district. It has no pupils who live in it, so it has no column here.',
    );
    expect(PAGE_WORDS.techCenter(['A Center', 'B Center'])).toBe(
      'A Center and B Center are career and technical centers. They are part of this group, but they are not districts. They have no pupils who live in them, so they have no column here.',
    );
    expect(PAGE_WORDS.techCenter(['A', 'B', 'C'])).toContain('A, B and C are career and technical centers.');
  });

  it('has the one-district sentence the brief gives', () => {
    expect(PAGE_WORDS.oneDistrict).toBe('This group has one district, so there is no group total.');
  });
});

describe('schoolsTitle (the title of the school list in a cell)', () => {
  const note = (n: number): CompareCell =>
    cell({
      value: 10,
      notes: ['includes_school_without_district'],
      schools: Array.from({ length: n }, (_, i) => ({ id: `PS${i}`, name: `School ${i}`, count: 1 })),
    });

  it('is "Schools" for an ordinary cell', () => {
    expect(schoolsTitle(cell({ value: 3, schools: [{ id: 'PS1', name: 'A', count: 3 }] }))).toBe('Schools');
  });
  it('names the one school with no district', () => {
    expect(schoolsTitle(note(1))).toBe('School with no district yet');
  });
  it('says schools when there is more than one', () => {
    expect(schoolsTitle(note(2))).toBe('Schools with no district yet');
  });
});

describe('the pointer to the state dashboard', () => {
  it('is a short plain sentence with the dashboard address', () => {
    const w = PAGE_WORDS.stateNumbers;
    expect(w.before + w.link + w.after).toBe("Want the state's own numbers? See the Agency of Education dashboard.");
    expect(w.href).toBe('https://education.vermont.gov/accountability-data/vermont-education-dashboard/ved-enrollment');
  });
});

describe('every word the real pages print (when the data has been built)', () => {
  const file = new URL('../generated/group-compare.json', import.meta.url).pathname;
  it.skipIf(!existsSync(file))('has no banned claim word in cell text, row notes, source lines or source lists', () => {
    const doc = JSON.parse(readFileSync(file, 'utf8')) as GroupCompareDoc;
    const out: string[] = [];
    for (const g of doc.groups) {
      const ordered = orderColumns(g.members, g.rows);
      for (const r of g.rows) {
        out.push(rowLabel(r), rowNote(r) ?? '', rowSourceLine(r) ?? '', ...(sourceList(ordered, r) ?? []));
        // What the page draws: each drawn cell, its notes and its school list, then the group cell.
        for (const rc of rowCells(ordered, r)) {
          const ctx = unionNoteContext(rc);
          out.push(cellText(rc.cell, r.unit), ...rc.cell.notes.map((n) => noteText(n, ctx)), schoolsTitle(rc.cell));
          out.push(...rc.cell.schools.map((s) => schoolLine(s, rc.cell)));
        }
        out.push(cellText(r.group, r.unit), ...r.group.notes.map((n) => noteText(n)), schoolsTitle(r.group));
        out.push(...r.group.schools.map((s) => schoolLine(s, r.group)));
      }
    }
    expect(out.length).toBeGreaterThan(1000);
    expect(out.join('\n')).not.toMatch(BANNED_CLAIM_WORDS);
    expect(out.join('\n')).not.toMatch(/undefined|null|NaN|\[object/);
  });
});

// ------------------------------------------------------------ stage 2: the seven new rows

const SCHOOL = (name: string, over: Partial<SchoolRef> = {}): SchoolRef => ({ id: name, name, count: 0, ...over });
const schoolsOf = (n: number, hidden: number): SchoolRef[] =>
  Array.from({ length: n }, (_, i) =>
    SCHOOL(`S${i}`, i < hidden ? { rate: null, rate_state: 'withheld' } : { count: 10, rate: 0.1, rate_state: 'value' }),
  );
const UNION_NOTE: CellNote[] = ['whole_union'];

describe('stage 2 wording (the Task 7 table, word for word)', () => {
  it.each([
    ['value, unit percent, 0.10996', () => cellText(cell({ value: 0.10996 }), 'percent'), '11.0%'],
    [
      'rowLabel, year latest, 2025-26',
      () => rowLabel(row({ id: 'chronic_absence', label: 'Missed 10% or more of school days', year: 'latest', school_year: '2025-26' })),
      'Missed 10% or more of school days (2025-26)',
    ],
    [
      'rowLabel, year earlier, 2018-19, anchor',
      () => rowLabel(row({ label: 'Same measure', year: 'earlier', school_year: '2018-19', earlier_basis: 'anchor' })),
      'Same measure, 2018-19 (before the pandemic)',
    ],
    [
      'rowLabel, year earlier, 2018-19, earlier',
      () => rowLabel(row({ label: 'Same measure', year: 'earlier', school_year: '2018-19', earlier_basis: 'earlier' })),
      'Same measure, 2018-19 (before the pandemic)',
    ],
    [
      'rowLabel, year earlier, after_pandemic',
      () => rowLabel(row({ label: 'Same measure', year: 'earlier', school_year: '2021-22', earlier_basis: 'after_pandemic' })),
      'Same measure, 2021-22 (after the pandemic)',
    ],
    [
      'rowLabel, year earlier, pandemic_year',
      () => rowLabel(row({ label: 'Same measure', year: 'earlier', school_year: '2019-20', earlier_basis: 'pandemic_year' })),
      'Same measure, 2019-20 (a pandemic year)',
    ],
    [
      'withheld, 4 of 8 schools',
      () => cellText(cell({ state: 'withheld', schools: schoolsOf(8, 4), withheld_schools: 4 }), 'percent'),
      'Withheld to protect students. The state hides the count for 4 of its 8 schools.',
    ],
    [
      'withheld, all of several schools',
      () => cellText(cell({ state: 'withheld', schools: schoolsOf(3, 3), withheld_schools: 3 }), 'percent'),
      'Withheld to protect students. The state hides the count for all of its schools.',
    ],
    [
      'withheld, a member with one school',
      () => cellText(cell({ state: 'withheld', schools: schoolsOf(1, 1), withheld_schools: 1 }), 'percent'),
      'Withheld to protect students. The state hides the count for its school.',
    ],
    [
      'withheld, a union cell',
      () => cellText(cell({ state: 'withheld', notes: UNION_NOTE, schools: schoolsOf(3, 0) }), 'percent'),
      'Withheld to protect students',
    ],
    [
      'cannot_be_totaled, part_withheld, 5 of 17',
      () =>
        cellText(cell({ state: 'cannot_be_totaled', reason: 'part_withheld', schools: schoolsOf(17, 5), withheld_schools: 5 }), 'percent'),
      'Cannot be totaled. The state hides the count for 5 of the 17 schools in this group.',
    ],
    [
      'cannot_be_totaled, part_withheld, union row',
      () => cellText(cell({ state: 'cannot_be_totaled', reason: 'part_withheld' }), 'percent'),
      'Cannot be totaled. The state hides the figure for one or more supervisory unions.',
    ],
    [
      'not_totaled, rate_only',
      () => cellText(cell({ state: 'not_totaled', reason: 'rate_only' }), 'percent'),
      'Not totaled. The state gives a percent here, not counts, so the parts cannot be added up.',
    ],
    [
      'not_totaled, union_outside_group',
      () => cellText(cell({ state: 'not_totaled', reason: 'union_outside_group' }), 'percent'),
      'Not totaled. A supervisory union here also has districts in another group.',
    ],
    [
      'note whole_union, one member, no other groups',
      () => noteText('whole_union', { label: 'Essex-Westford Supervisory District', span: 1, other_groups: [] }),
      'This district is its whole supervisory union',
    ],
    [
      'note whole_union, several members',
      () => noteText('whole_union', { label: 'North Country Supervisory Union', span: 14, other_groups: [] }),
      'Whole supervisory union: North Country Supervisory Union',
    ],
    [
      'note whole_union, one member, other groups',
      () => noteText('whole_union', { label: 'Two Rivers Supervisory Union', span: 1, other_groups: [3] }),
      'Whole supervisory union: Two Rivers Supervisory Union',
    ],
    [
      'note union_in_other_groups, [7]',
      () => noteText('union_in_other_groups', { label: 'U', span: 1, other_groups: [7] }),
      'Also has districts in group 7',
    ],
    [
      'note union_in_other_groups, [11, 20]',
      () => noteText('union_in_other_groups', { label: 'U', span: 2, other_groups: [11, 20] }),
      'Also has districts in groups 11 and 20',
    ],
    [
      'a school in a list, withheld',
      () => schoolLine(SCHOOL('CABOT SCHOOL', { rate: null, rate_state: 'withheld' }), cell({ state: 'value', notes: UNION_NOTE })),
      'CABOT SCHOOL: withheld',
    ],
    [
      'a school in a list, not_published',
      () => schoolLine(SCHOOL('A SCHOOL', { rate: null, rate_state: 'not_published' }), cell({ state: 'value', notes: UNION_NOTE })),
      'A SCHOOL: not published',
    ],
    [
      'a school in a list, value 0.25',
      () => schoolLine(SCHOOL('JAY/WESTFIELD JOINT SCHOOL', { count: 68, rate: 0.25, rate_state: 'value' }), cell({ value: 0.25 })),
      'JAY/WESTFIELD JOINT SCHOOL: 25.0%',
    ],
    [
      'rowNote, a union row, year earlier',
      () =>
        rowNote(
          row({ id: 'attendance_earlier', year: 'earlier', school_year: '2018-19', cells: { A: cell({ state: 'shown_in_union' }) } }),
        ),
      'A supervisory union may have had different schools then.',
    ],
  ] as [string, () => string | null, string][])('%s', (_name, text, expected) => {
    expect(text()).toBe(expected);
  });
});

describe('stage 2 wording the table does not list', () => {
  it('a shown_in_union member, if it were ever drawn alone, points to its supervisory union', () => {
    expect(cellText(cell({ state: 'shown_in_union' }), 'percent')).toBe('See its supervisory union');
  });

  it('a school shared by two districts says "this school", not "its school"', () => {
    const c = cell({ state: 'withheld', notes: ['shared_school'], schools: schoolsOf(1, 1), withheld_schools: 1 });
    expect(cellText(c, 'percent')).toBe('Withheld to protect students. The state hides the count for this school.');
  });

  it('a group whose schools are all hidden says "all of the schools"', () => {
    const c = cell({ state: 'cannot_be_totaled', reason: 'part_withheld', schools: schoolsOf(3, 3), withheld_schools: 3 });
    expect(cellText(c, 'percent')).toBe('Cannot be totaled. The state hides the count for all of the schools in this group.');
  });

  describe('a school the file counts as 0 pupils (0 of 0: groups 10 and 15, 2018-19)', () => {
    const zero = SCHOOL('CAMBRIDGE ELEMENTARY SCHOOL', { rate: null, rate_state: 'not_published' });
    it('its district says what the file shows, not just "not published"', () => {
      expect(cellText(cell({ state: 'not_published', schools: [zero] }), 'percent')).toBe(
        "No figure. The state's file counts 0 pupils at its school that year.",
      );
      const two = [zero, SCHOOL('B', { count: 50, rate: 0.2, rate_state: 'value' })];
      expect(cellText(cell({ state: 'not_published', schools: two }), 'percent')).toBe(
        "No figure. The state's file counts 0 pupils at 1 of its 2 schools that year.",
      );
      const both = [zero, SCHOOL('B', { rate: null, rate_state: 'not_published' })];
      expect(cellText(cell({ state: 'not_published', schools: both }), 'percent')).toBe(
        "No figure. The state's file counts 0 pupils at all of its schools that year.",
      );
    });
    it('its line in a school list says the same', () => {
      expect(schoolLine(zero, cell({ state: 'not_published', schools: [zero] }))).toBe(
        "CAMBRIDGE ELEMENTARY SCHOOL: no figure (the state's file counts 0 pupils)",
      );
    });
    it('a union with no row is still just "Not published"', () => {
      expect(cellText(cell({ state: 'not_published', notes: UNION_NOTE, schools: schoolsOf(2, 0) }), 'percent')).toBe('Not published');
      expect(cellText(cell({ state: 'not_published', notes: UNION_NOTE }), 'percent')).toBe('Not published');
    });
  });

  it('an enrollment school line is still its count', () => {
    expect(schoolLine(SCHOOL('A', { count: 1400 }), cell({ value: 1400 }))).toBe('A: 1,400');
  });

  it('a percent range is low to high', () => {
    expect(cellText(cell({ state: 'range', low: 0.398, high: 0.406 }), 'percent')).toBe('39.8% to 40.6%');
  });

  it('a percent of 0 is 0.0%, not a blank', () => {
    expect(cellText(cell({ value: 0 }), 'percent')).toBe('0.0%');
  });

  it('a stage 1 row label does not change (year is null)', () => {
    expect(rowLabel(row({ id: 'homestead_rate', label: 'Homestead school tax rate', school_year: null }))).toBe(
      'Homestead school tax rate',
    );
  });

  it('a district row from 2018-19 gets no union note; a latest union row gets none either', () => {
    expect(rowNote(row({ id: 'chronic_absence_earlier', year: 'earlier', cells: { A: cell({ value: 0.1 }) } }))).toBeNull();
    expect(rowNote(row({ id: 'attendance', year: 'latest', cells: { A: cell({ state: 'shown_in_union' }) } }))).toBeNull();
  });

  it('the two union notes stop when the page gives no cell to name', () => {
    expect(() => noteText('whole_union')).toThrow(/supervisory union/);
    expect(() => noteText('union_in_other_groups', { label: 'U', span: 1, other_groups: [] })).toThrow(/other group/);
  });

  it('the "why withheld" paragraph is the brief\'s, word for word', () => {
    expect(PAGE_WORDS.whyWithheld.heading).toBe('Why some numbers are withheld');
    expect(PAGE_WORDS.whyWithheld.text).toBe(
      "The state hides some numbers to protect students' privacy. Its files do not say what rule it uses. So we do not guess at a hidden number, and we do not try to work it out.",
    );
  });

  it('every new sentence is free of banned claim words', () => {
    const texts = [
      PAGE_WORDS.whyWithheld.heading,
      PAGE_WORDS.whyWithheld.text,
      cellText(cell({ state: 'shown_in_union' }), 'percent'),
      cellText(cell({ state: 'withheld', schools: schoolsOf(8, 4), withheld_schools: 4 }), 'percent'),
      cellText(cell({ state: 'cannot_be_totaled', reason: 'part_withheld' }), 'percent'),
      cellText(cell({ state: 'not_totaled', reason: 'rate_only' }), 'percent'),
      cellText(cell({ state: 'not_totaled', reason: 'union_outside_group' }), 'percent'),
      cellText(cell({ state: 'not_published', schools: [SCHOOL('Z', { rate_state: 'not_published' })] }), 'percent'),
      noteText('whole_union', { label: 'U', span: 1, other_groups: [] }),
      noteText('whole_union', { label: 'U', span: 2, other_groups: [] }),
      noteText('union_in_other_groups', { label: 'U', span: 2, other_groups: [11, 20] }),
      rowNote(row({ year: 'earlier', cells: { A: cell({ state: 'shown_in_union' }) } })) ?? '',
    ];
    for (const t of texts) expect(t).not.toMatch(BANNED_CLAIM_WORDS);
  });
});

describe('rowCells and a shown_in_union member', () => {
  const A = member('A');
  const B = member('B');
  const C = member('C');
  const union = { members: ['A', 'B'], label: 'U', cell: cell({ value: 0.9, notes: UNION_NOTE }) };
  const inUnion = cell({ state: 'shown_in_union' });

  it('draws the member only through its shared cell', () => {
    const out = rowCells([A, B, C], row({ cells: { A: inUnion, B: inUnion, C: inUnion }, shared: [union, { ...union, members: ['C'], label: 'V' }] }));
    expect(out.map((c) => c.kind)).toEqual(['shared', 'shared']);
    expect(out.some((c) => c.kind === 'member')).toBe(false);
  });

  it('stops rather than draw a member whose figure is in a union cell that is not on the row', () => {
    expect(() => rowCells([A, B, C], row({ cells: { A: inUnion, B: inUnion, C: inUnion }, shared: [union] }))).toThrow(
      /C.*supervisory union/,
    );
  });

  it('gives the union notes the cell they need', () => {
    const [u] = rowCells([A, B], row({ cells: { A: inUnion, B: inUnion }, shared: [{ ...union, cell: cell({ value: 0.9, notes: ['whole_union', 'union_in_other_groups'], other_groups: [11, 20] }) }] }));
    expect(unionNoteContext(u!)).toEqual({ label: 'U', span: 2, other_groups: [11, 20] });
  });
});

describe('the source line names its file and year', () => {
  it('links the label to the file in the repository and keeps the year', () => {
    const r = row({ cells: { A: cell({ value: 0.1, year: '2018-19' }) } });
    const p = rowSourceParts(r)!;
    expect(p.before + p.link + p.after).toBe(rowSourceLine(r));
    expect(p.link).toBe(FILE.label);
    expect(p.after).toBe(', 2018-19.');
    expect(p.href).toMatch(/\/blob\/main\/intake\/x\.csv$/);
  });
  it('is null when the row has no source of its own', () => {
    expect(rowSourceParts(row({ source: null }))).toBeNull();
  });
  it('does not link a marker that is not a file', () => {
    const r = row({ source: { file: '(sum of the districts shown)', sha256: null, label: 'Sum' } });
    expect(rowSourceParts(r)!.href).toBeNull();
  });
  it("for a source with an extract: the label (with the full file's fingerprint), then a link to the part we use and its own fingerprint", () => {
    const r = row({
      cells: { A: cell({ value: 0.1, year: '2025-26' }) },
      source: {
        file: 'warehouse/aoe-assessment/2026-all-students-ela-math.csv',
        sha256: '263406663117134162324e7007968cef6472facce3e7687589147fe6abfbd60c',
        extract_sha256: '275dde18e17f17a0befc0534dd2e8d7dbfd87d94373e03ca6a08999509c1c9b2',
        label: 'State file; full file rows.csv, file fingerprint (sha256) 263406663117…',
      },
    });
    const p = rowSourceParts(r)!;
    expect(p.before).toBe('Source: State file; full file rows.csv, file fingerprint (sha256) 263406663117…; ');
    expect(p.link).toBe('the part we use');
    expect(p.href).toMatch(/\/blob\/main\/warehouse\/aoe-assessment\/2026-all-students-ela-math\.csv$/);
    expect(p.after).toBe(', file fingerprint (sha256) 275dde18e17f…, 2025-26.');
    expect(rowSourceLine(r)).toBe(p.before + p.link + p.after);
  });
});

describe('splitTerm (the glossary link on "supervisory union")', () => {
  it('splits a label around its first use of the term, keeping the case', () => {
    expect(splitTerm('Missed 10% or more of school days, by supervisory union', 'supervisory union')).toEqual([
      'Missed 10% or more of school days, by ',
      'supervisory union',
      '',
    ]);
  });
  it('is null when the term is not there', () => {
    expect(splitTerm('Same measure', 'supervisory union')).toBeNull();
  });
});

describe('the seven rows on the real pages (when the data has been built)', () => {
  const file = new URL('../generated/group-compare.json', import.meta.url).pathname;
  const load = () => JSON.parse(readFileSync(file, 'utf8')) as GroupCompareDoc;
  const SEVEN = [
    'chronic_absence',
    'chronic_absence_earlier',
    'chronic_absence_union',
    'attendance',
    'attendance_earlier',
    'graduation',
    'graduation_earlier',
  ];

  it.skipIf(!existsSync(file))("group 12: every union's members sit side by side, and Jay sits next to Westfield", () => {
    const g = load().groups.find((x) => x.number === 12)!;
    const ordered = orderColumns(g.members, g.rows);
    const pos = new Map(ordered.map((m, i) => [m.key, i]));
    expect(Math.abs(pos.get('town/jay')! - pos.get('town/westfield')!)).toBe(1);
    let unions = 0;
    for (const r of g.rows) {
      for (const s of r.shared) {
        const at = s.members.map((k) => pos.get(k)!).sort((a, b) => a - b);
        expect(at[at.length - 1]! - at[0]!).toBe(at.length - 1);
        if (s.cell.notes.includes('whole_union')) unions += 1;
      }
      expect(() => rowCells(ordered, r)).not.toThrow();
    }
    expect(unions).toBeGreaterThan(0);
  });

  it.skipIf(!existsSync(file))('no figure is a raw fraction, no school line says ": 0" for a hidden school, and every figure has a file and a year', () => {
    for (const g of load().groups) {
      const ordered = orderColumns(g.members, g.rows);
      for (const r of g.rows.filter((x) => SEVEN.includes(x.id))) {
        const src = rowSourceParts(r)!;
        expect(src.href).toMatch(/\/blob\/main\/intake\/aoe-ved\//);
        expect(src.after).toMatch(/^, \d{4}-\d{2}\.$/);
        for (const rc of [...rowCells(ordered, r), { cell: r.group }]) {
          const text = cellText(rc.cell, r.unit);
          if (rc.cell.state === 'value') expect(text).toMatch(/^\d{1,3}\.\d%$/);
          if (rc.cell.state !== 'hidden') expect(text.length).toBeGreaterThan(0);
          for (const s of rc.cell.schools) {
            const line = schoolLine(s, rc.cell);
            expect(line).not.toMatch(/: 0$/);
            expect(line).toMatch(/: (\d{1,3}\.\d%|withheld|not published|no figure \(the state's file counts 0 pupils\))$/);
          }
        }
      }
    }
  });

  it.skipIf(!existsSync(file))('the page and the CSV name the same other groups', () => {
    let seen = 0;
    for (const g of load().groups) {
      const csv = compareCsv(g);
      for (const r of g.rows) {
        for (const s of r.shared) {
          if (!s.cell.notes.includes('union_in_other_groups')) continue;
          const page = noteText('union_in_other_groups', { label: s.label, span: s.members.length, other_groups: s.cell.other_groups ?? [] });
          expect(csv).toContain(page.charAt(0).toLowerCase() + page.slice(1));
          seen += 1;
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

// ------------------------------------------------------------ stage 3: state test rows

describe('stage 3 wording (the Task 5 table, word for word)', () => {
  const TEST_ROW = (over: Partial<CompareRow>): CompareRow =>
    row({ unit: 'percent', dataset: 'Assessment', school_year: '2025-26', year: 'latest', ...over });
  const shown = cell({ state: 'shown_in_union' });
  const districtRow = TEST_ROW({ id: 'math_goal', label: "Met the state's goal in math" });
  const unionRow = TEST_ROW({
    id: 'math_goal_union',
    label: "Met the state's goal in math, by supervisory union",
    cells: { A: shown },
  });
  const earlierRow = TEST_ROW({
    id: 'math_goal_union_earlier',
    label: 'Same measure',
    school_year: '2023-24',
    year: 'earlier',
    earlier_basis: 'after_pandemic',
    cells: { A: shown },
  });

  it.each([
    [
      'range, percent',
      () => cellText(cell({ state: 'range', low: 0.39757, high: 0.40567 }), 'percent', 'Assessment'),
      '39.8% to 40.6%',
    ],
    [
      'rounded_in_source note',
      () => noteText('rounded_in_source'),
      "The state's file for that year gives percents to only two decimal places, like 0.43 for 43%, so we show the lowest and highest they could be",
    ],
    [
      'not_published, union_values_disagree',
      () => cellText(cell({ state: 'not_published', reason: 'union_values_disagree' }), 'percent', 'Assessment'),
      "Not published. The state's file gives this union more than one figure.",
    ],
    [
      'withheld, district cell, 3 of 8 schools',
      () => cellText(cell({ state: 'withheld', schools: schoolsOf(8, 3), withheld_schools: 3 }), 'percent', 'Assessment'),
      'Withheld to protect students. The state hides a result for 3 of its 8 schools.',
    ],
    [
      'withheld, all of several schools',
      () => cellText(cell({ state: 'withheld', schools: schoolsOf(3, 3), withheld_schools: 3 }), 'percent', 'Assessment'),
      'Withheld to protect students. The state hides a result for all of its schools.',
    ],
    [
      'withheld, one school',
      () => cellText(cell({ state: 'withheld', schools: schoolsOf(1, 1), withheld_schools: 1 }), 'percent', 'Assessment'),
      'Withheld to protect students. The state hides a result for its school.',
    ],
    [
      'withheld, a union cell (no school count)',
      () => cellText(cell({ state: 'withheld', notes: UNION_NOTE }), 'percent', 'Assessment'),
      'Withheld to protect students',
    ],
    [
      'cannot_be_totaled, part_withheld, 6 of 17',
      () =>
        cellText(
          cell({ state: 'cannot_be_totaled', reason: 'part_withheld', schools: schoolsOf(17, 6), withheld_schools: 6 }),
          'percent',
          'Assessment',
        ),
      'Cannot be totaled. The state hides a result for 6 of the 17 schools in this group.',
    ],
    [
      'cannot_be_totaled, part_withheld, all schools',
      () =>
        cellText(
          cell({ state: 'cannot_be_totaled', reason: 'part_withheld', schools: schoolsOf(3, 3), withheld_schools: 3 }),
          'percent',
          'Assessment',
        ),
      'Cannot be totaled. The state hides a result for all of the schools in this group.',
    ],
    [
      'cannot_be_totaled, part_withheld, union row group cell',
      () => cellText(cell({ state: 'cannot_be_totaled', reason: 'part_withheld' }), 'percent', 'Assessment'),
      'Cannot be totaled. The state hides the figure for one or more supervisory unions.',
    ],
    [
      'rowNote, a district row',
      () => rowNote(districtRow),
      'Grades 3 to 9, for the grades this district\'s schools teach. The state calls this "proficient".',
    ],
    ['rowNote, a union row, latest year', () => rowNote(unionRow), 'Grades 3 to 9. The state calls this "proficient".'],
    [
      'rowNote, an earlier-year row',
      () => rowNote(earlierRow),
      'Grades 3 to 9. A supervisory union may have had different schools then.',
    ],
    ['rowLabel, earlier row', () => rowLabel(earlierRow), 'Same measure, 2023-24 (after the pandemic)'],
  ])('%s', (_name, make, text) => {
    expect(make()).toBe(text);
  });

  it('a district row\'s note names the grades it covers, and the ELA rows say the same as the math rows', () => {
    expect(rowNote({ ...districtRow, id: 'ela_goal' })).toBe(rowNote(districtRow));
    expect(rowNote({ ...unionRow, id: 'ela_goal_union' })).toBe(rowNote(unionRow));
    expect(rowNote(districtRow)).toMatch(/Grades 3 to 9, for the grades this district's schools teach/);
  });

  it('the page says why the earlier year is 2023-24', () => {
    expect(PAGE_WORDS.testNote).toBe(
      'A note on test results: Vermont began a new state test in 2023. Results from before then cannot be set beside these, so the earlier year here is 2023-24.',
    );
  });

  it('the page says, in one sentence, why a district and its supervisory union can differ on test results', () => {
    const text = PAGE_WORDS.testUnionNote;
    expect(text).toBe(
      "The state's figure for a supervisory union counts some pupils who are not listed under any of the union's schools, so a district and its union can show different test results.",
    );
    expect(text.match(/[.!?](\s|$)/g)).toHaveLength(1);
    expect(text).not.toMatch(BANNED_CLAIM_WORDS);
    // It sits right under the test-result note on the page.
    const page = readFileSync(new URL('../pages/groupings/[number]/compare.astro', import.meta.url), 'utf8');
    expect(page).toMatch(/<p>\{PAGE_WORDS\.testNote\}<\/p>\s*<p>\{PAGE_WORDS\.testUnionNote\}<\/p>/);
  });

  it('chronic absence keeps its own wording ("hides the count for")', () => {
    const w = cell({ state: 'withheld', schools: schoolsOf(8, 3), withheld_schools: 3 });
    expect(cellText(w, 'percent', 'Chronic Absenteeism')).toBe(
      'Withheld to protect students. The state hides the count for 3 of its 8 schools.',
    );
    expect(cellText(w, 'percent')).toBe(cellText(w, 'percent', null));
    const t = cell({ state: 'cannot_be_totaled', reason: 'part_withheld', schools: schoolsOf(17, 6), withheld_schools: 6 });
    expect(cellText(t, 'percent', 'Chronic Absenteeism')).toBe(
      'Cannot be totaled. The state hides the count for 6 of the 17 schools in this group.',
    );
  });

  it('chronic absence union rows keep their earlier-year note', () => {
    const r = row({ id: 'chronic_absence_union', dataset: 'Chronic Absence', year: 'earlier', cells: { A: shown } });
    expect(rowNote(r)).toBe('A supervisory union may have had different schools then.');
  });
});

describe('the six test rows on the real pages (when the data has been built)', () => {
  const file = new URL('../generated/group-compare.json', import.meta.url).pathname;
  const load = () => JSON.parse(readFileSync(file, 'utf8')) as GroupCompareDoc;
  const SIX = ['ela_goal', 'ela_goal_union', 'ela_goal_union_earlier', 'math_goal', 'math_goal_union', 'math_goal_union_earlier'];

  it.skipIf(!existsSync(file))('every group has the six rows, each with a note, a source line naming the file and hash, and no banned word', () => {
    for (const g of load().groups) {
      const ordered = orderColumns(g.members, g.rows);
      const rows = g.rows.filter((r) => SIX.includes(r.id));
      expect(rows.map((r) => r.id).sort()).toEqual([...SIX].sort());
      for (const r of rows) {
        expect(rowNote(r)).toMatch(/^Grades 3 to 9/);
        expect(rowSourceLine(r)).toMatch(/full file .+, file fingerprint \(sha256\) [0-9a-f]{12}…; the part we use, file fingerprint \(sha256\) [0-9a-f]{12}….*\.$/);
        expect(rowSourceParts(r)!.link).toBe('the part we use');
        // The state's dataset page and the file's name as the state gives it, not the saved copy's.
        expect(rowSourceLine(r)).toMatch(/^Source: Vermont Education Dashboard: Assessment 20\d\d-\d\d \(Agency of Education\), https:\/\/education\.vermont\.gov\/\S+; full file (rows\.csv|Assessment 2024\.zip), /);
        expect(rowSourceLine(r)).not.toContain('Assessment_2024');
        expect(rowSourceParts(r)!.href).toMatch(/\/blob\/main\/warehouse\/aoe-assessment\/20(24|26)-all-students-ela-math\.csv$/);
        const out: string[] = [rowLabel(r), rowNote(r)!];
        for (const rc of [...rowCells(ordered, r), { cell: r.group }]) {
          const text = rowCellText(r, rc.cell);
          out.push(text);
          if (rc.cell.state === 'value') expect(text).toMatch(/^\d{1,3}\.\d%$/);
          if (rc.cell.state === 'range') expect(text).toMatch(/^\d{1,3}\.\d% to \d{1,3}\.\d%$/);
          if (rc.cell.state === 'withheld' && rc.cell.schools.length > 0) expect(text).toMatch(/hides a result for/);
          if (rc.cell.state === 'cannot_be_totaled' && rc.cell.schools.length > 0) expect(text).toMatch(/hides a result for/);
        }
        expect(out.join('\n')).not.toMatch(BANNED_CLAIM_WORDS);
        expect(out.join('\n')).not.toMatch(/undefined|null|NaN|\[object/);
      }
    }
  });
});

describe('the dataset picks the wording on the real pages (all groups, through rowCellText)', () => {
  const file = new URL('../generated/group-compare.json', import.meta.url).pathname;
  const load = () => JSON.parse(readFileSync(file, 'utf8')) as GroupCompareDoc;

  it.skipIf(!existsSync(file))('test rows say "a result" and never "the count"; chronic absence rows say "the count" and never "a result"', () => {
    let testSeen = 0;
    let absenceSeen = 0;
    for (const g of load().groups) {
      const ordered = orderColumns(g.members, g.rows);
      for (const r of g.rows) {
        if (r.dataset !== 'Assessment' && r.dataset !== 'Chronic Absenteeism') continue;
        for (const c of [...rowCells(ordered, r).map((rc) => rc.cell), r.group]) {
          const text = rowCellText(r, c);
          if (r.dataset === 'Assessment') {
            expect(text).not.toMatch(/hides the count/);
            if (/The state hides (a result|the count)/.test(text)) {
              expect(text).toMatch(/hides a result for/);
              testSeen += 1;
            }
          } else {
            expect(text).not.toMatch(/hides a result/);
            if (/The state hides (a result|the count)/.test(text)) {
              expect(text).toMatch(/hides the count for/);
              absenceSeen += 1;
            }
          }
        }
      }
    }
    expect(testSeen).toBeGreaterThan(50);
    expect(absenceSeen).toBeGreaterThan(50);
  });
});
