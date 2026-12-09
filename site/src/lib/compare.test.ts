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
  cellYear,
  figuresWithoutSource,
  noteText,
  orderColumns,
  rowCells,
  rowLabel,
  rowNote,
  rowSourceLine,
  schoolsTitle,
  sourceList,
} from './compare.ts';
import type { GroupCompareDoc } from '../../../tools/src/compare/types.ts';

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
    ['not_loaded', reasoned('not_loaded'), 'rate', 'Not loaded yet'],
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
    ];
    const reasons: ReasonCode[] = [
      null,
      'one_member',
      'part_missing',
      'mixed_years',
      'no_town_list',
      'town_without_rate',
      'two_records_one_figure',
    ];
    for (const state of states)
      for (const reason of reasons)
        for (const unit of ['count', 'dollars', 'rate'] as const) {
          const text = cellText(cell({ state, reason, value: 5, low: 1, high: 2 }), unit);
          expect(text).not.toMatch(/undefined|null|NaN|\[object/);
          if (state !== 'hidden') expect(text.length).toBeGreaterThan(0);
        }
  });

  it('never uses a banned claim word in any cell text, for any state, reason and unit', () => {
    const states: CompareCell['state'][] = [
      'value', 'range', 'no_school', 'state_does_not_publish', 'not_published',
      'not_loaded', 'withheld', 'not_totaled', 'cannot_be_totaled', 'hidden',
    ];
    const reasons: ReasonCode[] = [null, 'one_member', 'part_missing', 'mixed_years', 'no_town_list', 'town_without_rate', 'two_records_one_figure'];
    for (const state of states)
      for (const reason of reasons)
        for (const unit of ['count', 'dollars', 'rate'] as const) {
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
    const unionRow = row({ cells: Object.fromEntries(keys.map((k) => [k, cell({ state: 'shown_in_union' })])), shared: [union] });
    expect(rowCells(ordered, jointRow).map((c) => c.span)).toEqual([1, 2, 1, 1]);
    expect(rowCells(ordered, unionRow)[0]).toMatchObject({ kind: 'shared', span: 4 });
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
        for (const c of [...Object.values(r.cells), ...r.shared.map((s) => s.cell), r.group]) {
          out.push(cellText(c, r.unit), ...c.notes.map(noteText), schoolsTitle(c));
        }
      }
    }
    expect(out.length).toBeGreaterThan(1000);
    expect(out.join('\n')).not.toMatch(BANNED_CLAIM_WORDS);
    expect(out.join('\n')).not.toMatch(/undefined|null|NaN|\[object/);
  });
});
