import type { CalcNode } from '@vt-budget/model';

import { pageIdOf, stepSetFor } from '../wizard/page-steps.ts';
import { applies, anyChanged, carryRow, changedRow, entryColumns, entryRow, entryWidths, lawRow, resultRow, stateRows } from './cells.ts';
import type { Row, Sheet, WorkbookInput } from './types.ts';

const BANDS = ['prek', 'k5', 'g68', 'g912'] as const;
const LAW_BAND = { prek: 'prekindergarten', k5: 'kindergarten_through_5', g68: '6_through_8', g912: '9_through_12' } as const;
const BAND_WORDS = { prek: 'pre-K', k5: 'K–5', g68: 'grades 6–8', g912: 'grades 9–12' } as const;
const EIGHT = BANDS.map((b) => `box.${b}-1`).concat(BANDS.map((b) => `box.${b}-2`));
const refs = (ids: readonly string[]): string => ids.map((id) => `{${id}}`).join(',');
const EIGHT_BOXES = BANDS.map((b) => `${b}-1`).concat(BANDS.map((b) => `${b}-2`));
const LONG_TERM_KEY = { prek: 'prekindergarten', k5: 'kindergarten_through_5', g68: 'grades_6_through_8', g912: 'grades_9_through_12' } as const;
const PUBLISHED_GRADE = { prek: 'prekindergarten', g68: 'grades_6_through_8', g912: 'grades_9_through_12' } as const;

export function sheetName(input: WorkbookInput, step: 'students' | 'extra_weight' | 'sparse_small'): string {
  const set = stepSetFor(pageIdOf(input.page));
  return `${set.numberOf(step)} ${set.steps.find((s) => s.id === step)?.bar ?? step}`;
}

const heading = (text: string): Row => [{ style: 'heading', value: text }];
const columns: Row = [
  { style: 'column_head', value: 'Item' },
  { style: 'column_head', value: 'Number' },
  { style: 'column_head', value: 'Note' },
];
const blank: Row = [];
const WIDTHS = [48, 18, 60];

export function studentsSheet(input: WorkbookInput, index: ReadonlyMap<string, CalcNode>, _earlier: readonly Sheet[]): Sheet {
  const name = sheetName(input, 'students');
  const state = input.stateLoad;
  if (state !== null && !state.parts.long_term.includes_state_placed) {
    throw new Error(`${state.parts.entity}: the State's counts leave out State-placed students, which the workbook does not handle`);
  }
  const entries: Row[] = [];
  for (const period of ['earlier', 'later'] as const) {
    const suffix = period === 'earlier' ? '1' : '2';
    for (const band of BANDS) {
      entries.push(entryRow(input, `${band}-${suffix}`, [`students.adm.${band}.${period}`, `students.adm_average.${band}.${period}`]));
    }
  }
  entries.push(entryRow(input, 'state-placed', ['students.state_placed']));
  if (state !== null) {
    const nine = [...EIGHT_BOXES, 'state-placed'];
    entries.push(
      changedRow(
        'changed.counts',
        'Any student count changed?',
        `IF(OR(${nine.map((b) => `{changed.${b}}="yes"`).join(',')}),"yes","no")`,
        anyChanged(input, nine),
        'Yes switches the grade counts and the grade weights to the numbers on this sheet.',
      ),
    );
  }

  const bandRow = (b: (typeof BANDS)[number]): Row[] =>
    stateRows(input, index, {
      id: `students.band.${b}`,
      formula: `IF(OR(ISBLANK({box.${b}-1}),ISBLANK({box.${b}-2})),NA(),AVERAGE({box.${b}-1},{box.${b}-2}))`,
      nodes: [`students.band.${b}`, `students.band_mean.${b}`],
      usedNodes: [`students.band.${b}`, `students.band_mean.${b}`],
      how: 'Average of the older year and the newer year.',
      state: state?.parts.long_term.bands[LONG_TERM_KEY[b]],
      when: '{changed.counts}="yes"',
    });

  const worked: Row[] =
    state === null
      ? [
          resultRow(input, index, {
            id: 'students.entered',
            formula: `IF(COUNT(${refs(EIGHT)})<8,NA(),SUM(${refs(EIGHT)}))`,
            nodes: ['students.entered'],
            how: 'All eight grade counts added. Shows #N/A until all eight are filled in.',
          }),
          ...BANDS.flatMap(bandRow),
          resultRow(input, index, {
            id: 'students.total',
            formula: `IF(ISBLANK({box.state-placed}),NA(),SUM(${refs(BANDS.map((b) => `students.band.${b}`))})+{box.state-placed})`,
            nodes: ['students.total'],
            how: 'The four averages added to the State-placed students.',
          }),
        ]
      : [
          ...BANDS.flatMap(bandRow),
          resultRow(input, index, {
            id: 'students.total',
            formula: `SUM(${refs(BANDS.map((b) => `students.band.${b}`))})+IF({changed.counts}="yes",IF(ISBLANK({box.state-placed}),NA(),{box.state-placed}),0)`,
            nodes: ['students.total'],
            how: 'The four counts used, plus the State-placed students once you change a count.',
          }),
        ];

  const rows: Row[] = [
    [{ style: 'title', value: name }],
    heading('Your numbers'),
    entryColumns(input),
    ...entries,
    blank,
    heading('Worked out'),
    columns,
    ...worked,
  ];
  return { name, widths: entryWidths(input), rows };
}

export function weightsSheet(input: WorkbookInput, index: ReadonlyMap<string, CalcNode>, earlier: readonly Sheet[]): Sheet {
  const name = sheetName(input, 'extra_weight');
  const adjusted = input.mode.kind === 'live' && input.mode.adjusted;
  const carried = (id: string, how: 'number' | 'required_entry'): Row => carryRow(earlier, name, id, how);
  const carriedId = (id: string): string => `${name}:${id}`;

  const entries: Row[] = [];
  if (applies(input, 'econ')) entries.push(entryRow(input, 'econ', ['weights.poverty_185.later']));
  if (applies(input, 'el')) entries.push(entryRow(input, 'el', ['weights.english_learners.later']));
  if (adjusted && applies(input, 'econ-prior')) entries.push(entryRow(input, 'econ-prior', ['weights.poverty_185.earlier']));
  if (adjusted && applies(input, 'el-prior')) entries.push(entryRow(input, 'el-prior', ['weights.english_learners.earlier']));

  const lawKey = (b: (typeof BANDS)[number]): string => `weights.grade.${LAW_BAND[b]}`;
  const laws: Row[] = [
    ...BANDS.map((b) => lawRow(input, lawKey(b), 'multiplier', `Weight for ${BAND_WORDS[b]}`)),
    lawRow(input, 'weights.poverty_185_fpl', 'multiplier', 'Extra weight for low-income homes'),
    lawRow(input, 'weights.english_learner', 'multiplier', 'Extra weight for English learners'),
  ];

  const state = input.stateLoad;
  const countsChanged = `{${carriedId('changed.counts')}}="yes"`;
  const worked: Row[] = [
    ...BANDS.flatMap((b) =>
      stateRows(input, index, {
        id: `weights.grade.${b}`,
        formula: `{${carriedId(`students.band.${b}`)}}*{law.${lawKey(b)}}`,
        nodes: [`weights.grade.${b}`],
        usedNodes: [`weights.grade.${b}`, `weights.grade.${b}.published`],
        how: 'Students in the grade group times the grade weight.',
        state: b === 'k5' ? null : state?.parts.weights.grade[PUBLISHED_GRADE[b]],
        when: countsChanged,
      }),
    ),
    resultRow(input, index, {
      id: 'weights.grade_total',
      formula: `SUM(${refs(BANDS.map((b) => `weights.grade.${b}`))})`,
      nodes: ['weights.grade_total'],
      how: 'The four grade changes added.',
    }),
  ];
  const extra = (id: 'poverty' | 'english', box: 'econ' | 'el', law: string, countId: string): Row[] => {
    const rows: Row[] = [];
    if (adjusted) {
      rows.push(
        resultRow(input, index, {
          id: countId,
          formula: `IF(OR(ISBLANK({box.${box}-prior}),ISBLANK({box.${box}})),NA(),AVERAGE({box.${box}-prior},{box.${box}}))`,
          nodes: [countId],
          how: 'Average of the older year and the newer year.',
        }),
      );
    }
    const source = adjusted ? countId : `box.${box}`;
    // Adjusted mode always works these out (the engine refuses a published amount beside two-year counts).
    const published = adjusted ? null : id === 'poverty' ? state?.parts.weights.poverty : state?.parts.weights.english_learner;
    rows.push(
      ...stateRows(input, index, {
        id: `weights.${id}`,
        formula: `IF(ISBLANK({${source}}),NA(),{${source}}*{${law}})`,
        nodes: [`weights.${id}`],
        usedNodes: [`weights.${id}`, `weights.${id}.published`],
        how: adjusted ? 'The two-year average count times the weight.' : 'The count times the weight.',
        state: published,
        when: `{changed.${box}}="yes"`,
      }),
    );
    return rows;
  };
  worked.push(
    ...extra('poverty', 'econ', 'law.weights.poverty_185_fpl', 'weights.poverty_count'),
    ...extra('english', 'el', 'law.weights.english_learner', 'weights.english_count'),
  );

  const rows: Row[] = [
    [{ style: 'title', value: name }],
    heading('Your numbers'),
    entryColumns(input),
    ...entries,
    blank,
    heading('From sheet ' + sheetName(input, 'students').split(' ')[0]),
    columns,
    carried('students.total', 'required_entry'),
    ...BANDS.map((b) => carried(`students.band.${b}`, 'number')),
    ...(state === null ? [] : [carried('changed.counts', 'number')]),
    blank,
    heading('Law numbers'),
    columns,
    ...laws,
    blank,
    heading('Worked out'),
    columns,
    ...worked,
  ];
  return { name, widths: entryWidths(input), rows };
}
