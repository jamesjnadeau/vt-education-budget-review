import { SMALL_SCHOOL_ENROLLMENT_CUTOFFS, SPARSITY_DENSITY_CUTOFFS } from '@vt-budget/model';
import type { CalcNode } from '@vt-budget/model';

import { rowId, rowNumbers } from '../small-school-rows.ts';
import { carryRow, changedRow, entryColumns, entryRow, entryWidths, lawRow, resultRow, stateRows } from './cells.ts';
import { sheetName } from './sheets-students.ts';
import type { Cell, Row, Sheet, WorkbookInput } from './types.ts';

const DENSITY_CITE = '16 V.S.A. § 4010(d)(4)';
const SCHOOL_CITE = '16 V.S.A. § 4010(d)(5)';

const LAW = {
  d1: 'weights.sparsity.density_under_36',
  d2: 'weights.sparsity.density_36_to_55',
  d3: 'weights.sparsity.density_55_to_100',
  ceiling: 'weights.small_school.density_ceiling',
  s1: 'weights.small_school.enrollment_under_100',
  s2: 'weights.small_school.enrollment_100_to_250',
} as const;

/** The law numbers the school table reads; null where the law file lacks one. */
export interface SchoolLaw {
  readonly densityWeights: readonly [number | null, number | null, number | null];
  readonly ceiling: number | null;
  readonly schoolWeights: readonly [number | null, number | null];
}

export interface SchoolRowValue {
  readonly name: string;
  readonly enrollment: number | null;
}

export interface SchoolTable {
  /** The sparsity weight for the density; null when the density or a needed law number is missing. */
  readonly pick: number | null;
  /** 'yes' or 'no'; null when the density or the ceiling is missing. */
  readonly count: 'yes' | 'no' | null;
  readonly weights: readonly (number | null)[];
  readonly extras: readonly (number | null)[];
  readonly total: number | null;
}

/** Works out, as the sheet's formulas do, the numbers the engine's index has no node for. */
export function schoolTable(density: number | null, rows: readonly SchoolRowValue[], law: SchoolLaw): SchoolTable {
  const [c1, c2, c3] = SPARSITY_DENSITY_CUTOFFS;
  const [e1, e2] = SMALL_SCHOOL_ENROLLMENT_CUTOFFS;
  let pick: number | null = null;
  if (density !== null) {
    const [w1, w2, w3] = law.densityWeights;
    pick = density < c1 ? w1 : density < c2 ? w2 : density < c3 ? w3 : 0;
  }
  const count: 'yes' | 'no' | null = density === null || law.ceiling === null ? null : density <= law.ceiling ? 'yes' : 'no';
  const weights = rows.map((r): number | null => {
    if (count === null) return null;
    if (count === 'no') return 0;
    if (r.name.trim() === '' || r.enrollment === null) return 0;
    return r.enrollment < e1 ? law.schoolWeights[0] : r.enrollment < e2 ? law.schoolWeights[1] : 0;
  });
  const extras = rows.map((r, i): number | null => {
    const w = weights[i] ?? null;
    return w === null ? null : (r.enrollment ?? 0) * w;
  });
  const total = extras.some((x) => x === null) ? null : extras.reduce<number>((a, b) => a + (b ?? 0), 0);
  return { pick, count, weights, extras, total };
}

const label = (text: string): Cell => ({ style: 'label', value: text });
const note = (text: string): Cell => ({ style: 'note', value: text });
const heading = (text: string): Row => [{ style: 'heading', value: text }];
const columns: Row = [
  { style: 'column_head', value: 'Item' },
  { style: 'column_head', value: 'Number' },
  { style: 'column_head', value: 'Note' },
];
const blank: Row = [];

/** A row with its label replaced (the engine's short names do not cover this sheet's own rows). */
const named = (row: Row, text: string): Row => [label(text), ...row.slice(1)];

/** A law-styled cell for a cutoff written in the law's text, with its citation. */
function cutoffRow(id: string, text: string, value: number, cite: string): Row {
  return [label(text), { style: 'law', format: 'plain', id, value }, note(cite)];
}

/** `IF(ISBLANK(box),NA(),then)`: a blank yellow cell gives #N/A, never 0. */
const need = (boxId: string, then: string): string => `IF(ISBLANK({${boxId}}),NA(),${then})`;

const lawValue = (input: WorkbookInput, key: string): number | null => {
  const v = input.computed.parameters.parameters.get(key)?.value;
  return typeof v === 'number' ? v : null;
};

const numberOf = (text: string | undefined): number | null => {
  const t = (text ?? '').trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

export function sparseSheet(input: WorkbookInput, index: ReadonlyMap<string, CalcNode>, earlier: readonly Sheet[]): Sheet {
  const name = sheetName(input, 'sparse_small');
  const carriedId = (id: string): string => `${name}:${id}`;

  const lawOf: SchoolLaw = {
    densityWeights: [lawValue(input, LAW.d1), lawValue(input, LAW.d2), lawValue(input, LAW.d3)],
    ceiling: lawValue(input, LAW.ceiling),
    schoolWeights: [lawValue(input, LAW.s1), lawValue(input, LAW.s2)],
  };
  const rowsIn: SchoolRowValue[] = rowNumbers().map((n) => ({
    name: (input.scenario[rowId('small-school-name', n)] ?? '').trim(),
    enrollment: numberOf(input.scenario[rowId('small-school-enrollment', n)]),
  }));
  const table = schoolTable(numberOf(input.scenario['density']), rowsIn, lawOf);

  // --- Your numbers ------------------------------------------------------
  const state = input.stateLoad;
  const entries: Row[] = [entryRow(input, 'density', ['sparse.density'])];
  for (const n of rowNumbers()) {
    const r = rowsIn[n - 1] as SchoolRowValue;
    const nameId = rowId('small-school-name', n);
    const enrollId = rowId('small-school-enrollment', n);
    entries.push([
      label(`Small school ${n} name (optional)`),
      { style: 'entry', format: 'text', id: `box.${nameId}`, value: r.name === '' ? null : r.name },
      note(r.name !== '' && r.enrollment === null ? 'needs an enrollment to count' : ''),
    ]);
    const enrollRow = entryRow(input, enrollId, [`sparse.small_school.enrollment#${n}`]);
    const estimate = input.estimates.get(enrollId);
    entries.push(
      named(estimate === undefined ? enrollRow : [enrollRow[0] ?? null, enrollRow[1] ?? null, note(estimate.how)], `Small school ${n}: average two-year enrollment`),
    );
  }

  if (state !== null) {
    const cells = rowNumbers().flatMap((n) => [`box.${rowId('small-school-name', n)}`, `box.${rowId('small-school-enrollment', n)}`]);
    entries.push(
      changedRow(
        'changed.schools',
        'Any small school listed?',
        `IF(COUNTA(${cells.map((c) => `{${c}}`).join(',')})>0,"yes","no")`,
        cells.some((c) => (input.scenario[c.slice(4)] ?? '').trim() !== '') ? 'yes' : 'no',
        'Yes replaces the State’s small-school amount with the schools listed here.',
      ),
    );
  }

  // --- From earlier sheets -------------------------------------------------
  const carried: Row[] = [
    carryRow(earlier, name, 'students.total', 'required_entry'),
    carryRow(earlier, name, 'weights.grade_total', 'number'),
    carryRow(earlier, name, 'weights.poverty', 'number'),
    carryRow(earlier, name, 'weights.english', 'number'),
    ...(state === null ? [] : [carryRow(earlier, name, 'changed.counts', 'number')]),
  ];

  // --- Law numbers ---------------------------------------------------------
  const laws: Row[] = [
    cutoffRow('cut.density.1', 'Density cutoff 1 (people per square mile)', SPARSITY_DENSITY_CUTOFFS[0], DENSITY_CITE),
    cutoffRow('cut.density.2', 'Density cutoff 2 (people per square mile)', SPARSITY_DENSITY_CUTOFFS[1], DENSITY_CITE),
    cutoffRow('cut.density.3', 'Density cutoff 3 (people per square mile)', SPARSITY_DENSITY_CUTOFFS[2], DENSITY_CITE),
    lawRow(input, LAW.d1, 'multiplier', 'Weight for under 36 people per square mile'),
    lawRow(input, LAW.d2, 'multiplier', 'Weight for 36 up to 55 people per square mile'),
    lawRow(input, LAW.d3, 'multiplier', 'Weight for 55 up to 100 people per square mile'),
    lawRow(input, LAW.ceiling, 'count', 'Most people per square mile for a small-school weight'),
    cutoffRow('cut.school.1', 'School cutoff 1 (students)', SMALL_SCHOOL_ENROLLMENT_CUTOFFS[0], SCHOOL_CITE),
    cutoffRow('cut.school.2', 'School cutoff 2 (students)', SMALL_SCHOOL_ENROLLMENT_CUTOFFS[1], SCHOOL_CITE),
    lawRow(input, LAW.s1, 'multiplier', 'Small school weight, under 100'),
    lawRow(input, LAW.s2, 'multiplier', 'Small school weight, 100 to 250'),
  ];

  // --- Worked out ----------------------------------------------------------
  const valued = (row: Row, value: number | string | null): Row => {
    const cell = row[1] as Cell;
    return [row[0] ?? null, { ...cell, value }, row[2] ?? null];
  };
  const result = (
    id: string,
    text: string,
    formula: string,
    nodes: string[],
    how: string,
    value: number | string | null | undefined,
  ): Row => {
    const row = named(resultRow(input, index, { id, formula, nodes, how }), text);
    return value === undefined ? row : valued(row, value);
  };

  const pickFormula = need(
    'box.density',
    `IF({box.density}<{cut.density.1},{law.${LAW.d1}},IF({box.density}<{cut.density.2},{law.${LAW.d2}},IF({box.density}<{cut.density.3},{law.${LAW.d3}},0)))`,
  );
  const worked: Row[] = [
    result('sparse.pick', 'Sparse-area weight for this density', pickFormula, [], 'Picked from the density. Shows #N/A until the density is filled in.', table.pick),
    ...stateRows(input, index, {
      id: 'sparse.weight',
      text: 'Extra for sparse areas',
      formula: `IF({sparse.pick}=0,0,{${carriedId('students.total')}}*{sparse.pick})`,
      nodes: ['sparse.weight'],
      usedNodes: ['sparse.weight', 'sparse.weight.published'],
      how: 'All students times the sparse-area weight.',
      state: state?.parts.weights.sparsity,
      when: `OR({${carriedId('changed.counts')}}="yes",{changed.density}="yes")`,
    }),
    result(
      'school.count',
      'Small schools can count',
      need('box.density', `IF({box.density}<={law.${LAW.ceiling}},"yes","no")`),
      [],
      'Yes when the density is no more than the most people per square mile allowed.',
      table.count,
    ),
  ];
  const schoolWeight = (n: number): string => {
    const nm = `box.${rowId('small-school-name', n)}`;
    const en = `box.${rowId('small-school-enrollment', n)}`;
    return `IF({school.count}="no",0,IF(OR(TRIM({${nm}})="",ISBLANK({${en}})),0,IF({${en}}<{cut.school.1},{law.${LAW.s1}},IF({${en}}<{cut.school.2},{law.${LAW.s2}},0))))`;
  };
  for (const n of rowNumbers()) {
    worked.push(
      result(`school.weight.${n}`, `Small school ${n} weight`, schoolWeight(n), [], 'The weight for the school’s size. 0 when the row is empty or the district is too dense.', table.weights[n - 1] ?? null),
    );
  }
  for (const n of rowNumbers()) {
    const en = `box.${rowId('small-school-enrollment', n)}`;
    worked.push(
      result(
        `school.extra.${n}`,
        `Small school ${n} extra students`,
        `{${en}}*{school.weight.${n}}`,
        [`sparse.small_school.weight#${n}`],
        'The school’s enrollment times its weight.',
        table.extras[n - 1] ?? null,
      ),
    );
  }
  worked.push(
    ...(state === null
      ? [
          result(
            'school.total',
            'Extra for small schools',
            `SUM(${rowNumbers().map((n) => `{school.extra.${n}}`).join(',')})`,
            ['sparse.small_school.weight'],
            'The ten small-school amounts added.',
            table.total,
          ),
        ]
      : stateRows(input, index, {
          id: 'school.total',
          text: 'Extra for small schools',
          formula: `SUM(${rowNumbers().map((n) => `{school.extra.${n}}`).join(',')})`,
          nodes: ['sparse.small_school.weight'],
          usedNodes: ['sparse.small_school.weight', 'sparse.small_school.published'],
          how: 'The ten small-school amounts added.',
          state: state.parts.weights.small_school,
          when: 'OR({changed.density}="yes",{changed.schools}="yes")',
        })),
    result(
      'weights.demographic_total',
      'Extra students from low-income homes, English learners, and sparse and small-school weights',
      `{${carriedId('weights.poverty')}}+{${carriedId('weights.english')}}+{sparse.weight}+{school.total}`,
      ['weights.demographic_total'],
      'The four extra amounts added.',
      undefined,
    ),
    result(
      'weights.all_total',
      'Extra students from all weights',
      `{${carriedId('weights.grade_total')}}+{weights.demographic_total}`,
      ['weights.all_total'],
      'The grade weights added to the other weights.',
      undefined,
    ),
  );

  const floor = input.computed.floorApplies;
  const sum = `{${carriedId('students.total')}}+{weights.all_total}`;
  const tail: Row[] = [];
  if (floor) {
    const prior = entryRow(input, 'prior-year-membership', ['sparse.prior_year']);
    entries.push(named(prior, 'Last year’s weighted students'));
    worked.push(
      result('sparse.before_floor', 'Weighted students before the floor', sum, ['sparse.before_floor'], 'All students plus the extra students from all weights.', undefined),
      result(
        'sparse.floor',
        'Lowest count allowed (the floor)',
        need('box.prior-year-membership', `{box.prior-year-membership}*{law.membership.hold_harmless_floor}`),
        ['sparse.floor'],
        'Last year’s weighted students times the floor share. Shows #N/A until last year’s count is filled in.',
        undefined,
      ),
      result(
        'sparse.weighted_total',
        'Weighted students',
        'MAX({sparse.before_floor},{sparse.floor})',
        ['sparse.weighted_total'],
        'The larger of the count before the floor and the floor.',
        undefined,
      ),
    );
    tail.push(lawRow(input, 'membership.hold_harmless_floor', 'ratio', 'Floor share of last year’s weighted students'));
  } else {
    worked.push(
      result('sparse.weighted_total', 'Weighted students', sum, ['sparse.weighted_total', 'sparse.before_floor'], 'All students plus the extra students from all weights.', undefined),
    );
  }

  const rows: Row[] = [
    [{ style: 'title', value: name }],
    heading('Your numbers'),
    entryColumns(input),
    ...entries,
    blank,
    heading('From earlier sheets'),
    columns,
    ...carried,
    blank,
    heading('Law numbers'),
    columns,
    ...laws,
    ...tail,
    blank,
    heading('Worked out'),
    columns,
    ...worked,
  ];
  return { name, widths: entryWidths(input), rows };
}
