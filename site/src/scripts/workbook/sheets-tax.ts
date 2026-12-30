import { tagOf } from '@vt-budget/model';
import type { CalcNode } from '@vt-budget/model';

import { pageIdOf, stepSetFor } from '../wizard/page-steps.ts';
import { applies, carryRow, entryRow, lawRow, resultRow } from './cells.ts';
import type { Cell, Row, Sheet, WorkbookInput } from './types.ts';

const WIDTHS = [48, 18, 60];

type TaxStep = 'spending_town' | 'state_figure' | 'result';

function stepName(input: WorkbookInput, step: TaxStep): string {
  const set = stepSetFor(pageIdOf(input.page));
  return `${set.numberOf(step)} ${set.steps.find((s) => s.id === step)?.bar ?? step}`;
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

/** `IF(ISBLANK(box),NA(),then)`: a blank yellow cell gives #N/A, never 0. */
const need = (boxId: string, then: string): string => `IF(ISBLANK({${boxId}}),NA(),${then})`;

/** A row with its label replaced. */
const named = (row: Row, text: string): Row => [label(text), ...row.slice(1)];

/** A row's number cell given another stored value. */
const valued = (row: Row, value: number | string | null): Row => {
  const cell = row[1] as Cell;
  return [row[0] ?? null, { ...cell, value }, row[2] ?? null];
};

/** A law row whose cell id is changed (an id is unique in the workbook; a sheet reads only its own cells). */
const lawRowAs = (row: Row, id: string): Row => [row[0] ?? null, { ...(row[1] as Cell), id }, row[2] ?? null];

const hasParameter = (input: WorkbookInput, key: string): boolean => input.computed.parameters.parameters.has(key);

const isSuspended = (input: WorkbookInput): boolean => input.computed.parameters.parameters.get('tax.excess_spending_suspended')?.value === true;

const hasTransition = (input: WorkbookInput): boolean => hasParameter(input, 'tax.transition.phase_out_share');

/** The cell holding the rate the town's rate is worked from. */
export function finalRateId(input: WorkbookInput): 'state.act84_floor' | 'state.equalized' {
  return hasTransition(input) ? 'state.act84_floor' : 'state.equalized';
}

export function spendingSheet(input: WorkbookInput, index: ReadonlyMap<string, CalcNode>, earlier: readonly Sheet[]): Sheet {
  const name = stepName(input, 'spending_town');
  const carriedId = (id: string): string => `${name}:${id}`;

  const entries: Row[] = [entryRow(input, 'spending', ['spend.spending']), entryRow(input, 'cla', ['spend.cla'])];
  const carried: Row[] = [carryRow(earlier, name, 'sparse.weighted_total', 'required_entry')];
  const laws: Row[] = [lawRow(input, 'tax.statewide_adjustment', 'ratio', 'State adjustment (statewide appraisal ratio)')];
  const worked: Row[] = [
    resultRow(input, index, {
      id: 'spend.per_pupil',
      formula: need('box.spending', `{box.spending}/{${carriedId('sparse.weighted_total')}}`),
      nodes: ['spend.per_pupil'],
      how: 'Education spending divided by weighted students. Shows #N/A until spending is filled in.',
    }),
    resultRow(input, index, {
      id: 'spend.cla_ratio',
      formula: need('box.cla', 'ROUND({box.cla}/{law.tax.statewide_adjustment},4)'),
      nodes: ['spend.cla_ratio'],
      how: 'Your appraisal ratio divided by the State adjustment, to 4 decimal places. Shows #N/A until the ratio is filled in.',
    }),
  ];
  const rows: Row[] = [
    [{ style: 'title', value: name }],
    heading('Your numbers'),
    columns,
    ...entries,
    blank,
    heading('From earlier sheets'),
    columns,
    ...carried,
    blank,
    heading('Law numbers'),
    columns,
    ...laws,
    blank,
    heading('Worked out'),
    columns,
    ...worked,
  ];
  return { name, widths: WIDTHS, rows };
}

export function stateSheet(input: WorkbookInput, index: ReadonlyMap<string, CalcNode>, earlier: readonly Sheet[]): Sheet {
  const name = stepName(input, 'state_figure');
  const carriedId = (id: string): string => `${name}:${id}`;
  const suspended = isSuspended(input);
  const transition = hasTransition(input);
  const lid = (key: string): string => `law.state.${key}`;
  const own = (key: string, unit: Parameters<typeof lawRow>[2], text: string): Row => lawRowAs(lawRow(input, key, unit, text), lid(key));

  const result = (id: string, text: string, formula: string, nodes: string[], how: string): Row =>
    named(resultRow(input, index, { id, formula, nodes, how }), text);

  // --- Your numbers ------------------------------------------------------
  const entries: Row[] = [];
  const has = (box: string): boolean => applies(input, box);
  if (!suspended) {
    if (has('statewide-avg')) entries.push(entryRow(input, 'statewide-avg', ['state.average']));
    // The engine has a node for old money only when the box has a number, so these cells claim none.
    if (has('capital-reserve')) entries.push(entryRow(input, 'capital-reserve'));
    if (has('bond-exclusion')) entries.push(entryRow(input, 'bond-exclusion'));
  }
  if (transition && has('act84-decrease')) entries.push(entryRow(input, 'act84-decrease', ['state.act84_input']));

  // --- From earlier sheets -------------------------------------------------
  const carried: Row[] = [carryRow(earlier, name, 'spend.per_pupil', 'number')];
  if (!suspended) carried.push(carryRow(earlier, name, 'sparse.weighted_total', 'required_entry'));
  const pp = `{${carriedId('spend.per_pupil')}}`;
  const wt = `{${carriedId('sparse.weighted_total')}}`;

  // --- Law numbers ---------------------------------------------------------
  const laws: Row[] = [];
  if (!suspended) {
    laws.push(own('tax.excess_spending_threshold_ratio', 'ratio', 'Excess spending line, share of the State average'));
    laws.push(own('tax.excess_spending_capital_reserve_multiplier', 'multiplier', 'Share of old capital reserve draws counted'));
  }
  laws.push(
    own('yield.property_dollar_equivalent', 'usd_per_pupil', 'Yield (spending per student that gives a rate of $1.00)'),
    own('tax.spending_adjustment_floor', 'ratio', 'Lowest spending adjustment'),
    own('tax.homestead_base_rate', 'rate_per_100', 'Base homestead rate'),
  );
  if (transition) {
    laws.push(
      own('tax.statewide_adjustment', 'ratio', 'State adjustment (statewide appraisal ratio)'),
      own('tax.transition.phase_out_share', 'ratio', 'Share of the Act 84 decrease that applies this year'),
      own('tax.transition.rate_floor', 'rate_per_100', 'Lowest rate after the Act 84 decrease'),
    );
  }

  // --- Worked out ----------------------------------------------------------
  const worked: Row[] = [];
  if (suspended) {
    worked.push([
      label('Excess spending'),
      { style: 'data', format: 'dollars', id: 'state.excess', value: 0, nodes: ['state.excess'] },
      note('This rule is paused this year, so nothing is added.'),
    ]);
  } else {
    const roundsDollar = (() => {
      const node = index.get('state.threshold');
      return node !== undefined && tagOf(input.computed.result.ctx, node)?.hint === 'state_rounded_dollar';
    })();
    const product = `{box.statewide-avg}*{${lid('tax.excess_spending_threshold_ratio')}}`;
    worked.push(
      result(
        'state.threshold',
        'Excess spending line (spending above it is “excess”)',
        need('box.statewide-avg', roundsDollar ? `ROUND(${product},0)` : product),
        ['state.threshold'],
        roundsDollar
          ? 'The State average times the line’s share, rounded to a whole dollar. Shows #N/A until the State average is filled in.'
          : 'The State average times the line’s share. Shows #N/A until the State average is filled in.',
      ),
    );
    const counted = result(
      'state.capital_reserve_counted',
      'Capital reserve counted',
      `IF(ISBLANK({box.capital-reserve}),0,{box.capital-reserve}*{${lid('tax.excess_spending_capital_reserve_multiplier')}})`,
      ['state.capital_reserve_counted'],
      'Old capital reserve draws times the counted share. 0 when none.',
    );
    const net = result(
      'state.net_adjustment',
      'Net adjustment',
      `{state.capital_reserve_counted}-{box.bond-exclusion}`,
      ['state.net_adjustment'],
      'Capital reserve counted, less old bond payments.',
    );
    const perPupilAdjustment = result(
      'state.per_pupil_adjustment',
      'Adjustment per weighted student',
      `{state.net_adjustment}/${wt}`,
      ['state.per_pupil_adjustment'],
      'The net adjustment divided by weighted students.',
    );
    const compared = result(
      'state.compared',
      'Spending compared to the line',
      `${pp}+{state.per_pupil_adjustment}`,
      ['state.compared'],
      'Spending per weighted student plus the adjustment.',
    );
    const noOldMoney = !index.has('state.net_adjustment');
    worked.push(
      ...(noOldMoney ? [valued(counted, 0), valued(net, 0), valued(perPupilAdjustment, 0)] : [counted, net, perPupilAdjustment]),
      noOldMoney ? valued(compared, index.get('spend.per_pupil')?.value ?? null) : compared,
      result(
        'state.excess',
        'Excess spending',
        'MAX(0,{state.compared}-{state.threshold})',
        ['state.excess'],
        'How far the compared spending is above the line. 0 when at or below it.',
      ),
    );
  }
  worked.push(
    result('state.plus_excess', 'Spending plus excess', `${pp}+{state.excess}`, ['state.plus_excess'], 'Spending per weighted student plus excess spending.'),
    result(
      'state.vs_yield',
      'Spending as a share of the yield',
      `{state.plus_excess}/{${lid('yield.property_dollar_equivalent')}}`,
      ['state.vs_yield'],
      'That amount divided by the yield.',
    ),
    result(
      'state.adjustment',
      'Spending adjustment',
      `MAX({state.vs_yield},{${lid('tax.spending_adjustment_floor')}})`,
      ['state.adjustment'],
      'The larger of that share and the lowest spending adjustment.',
    ),
    result(
      'state.equalized',
      'Equalized rate (before your town’s appraisal ratio)',
      `ROUND({${lid('tax.homestead_base_rate')}}*{state.adjustment},4)`,
      ['state.equalized'],
      'The base rate times the spending adjustment, to 4 decimal places.',
    ),
  );
  if (transition) {
    worked.push(
      result(
        'state.act84_phased',
        'This year’s share of the Act 84 decrease',
        need('box.act84-decrease', `{box.act84-decrease}*{${lid('tax.transition.phase_out_share')}}`),
        ['state.act84_phased'],
        'The FY2025 decrease times this year’s share. Shows #N/A until the decrease is filled in (enter 0 for none).',
      ),
      result(
        'state.act84_decrease',
        'Act 84 decrease',
        `ROUND({state.act84_phased}/{${lid('tax.statewide_adjustment')}},3)`,
        ['state.act84_decrease'],
        'That share divided by the State adjustment, to 3 decimal places.',
      ),
      result('state.act84_after', 'Rate less the Act 84 decrease', '{state.equalized}-{state.act84_decrease}', ['state.act84_after'], 'The equalized rate less the decrease.'),
      result(
        'state.act84_floor',
        'Rate after Act 84',
        `MAX({state.act84_after},{${lid('tax.transition.rate_floor')}})`,
        ['state.act84_floor'],
        'The larger of that rate and the lowest rate allowed.',
      ),
    );
  }

  const rows: Row[] = [
    [{ style: 'title', value: name }],
    ...(entries.length === 0 ? [] : [heading('Your numbers'), columns, ...entries, blank]),
    heading('From earlier sheets'),
    columns,
    ...carried,
    blank,
    heading('Law numbers'),
    columns,
    ...laws,
    blank,
    heading('Worked out'),
    columns,
    ...worked,
  ];
  return { name, widths: WIDTHS, rows };
}

/** The town's rate as billed: the final rate divided by the appraisal ratio. */
export function billedRow(input: WorkbookInput, index: ReadonlyMap<string, CalcNode>, toSheet: string): Row {
  const rate = `{${toSheet}:${finalRateId(input)}}`;
  const ratio = `{${toSheet}:spend.cla_ratio}`;
  return resultRow(input, index, {
    id: 'result.billed',
    formula: `${rate}/${ratio}`,
    nodes: ['result.billed'],
    how: 'The final equalized rate divided by the appraisal ratio. Shows #N/A until every yellow cell has a number.',
  });
}

export function resultSheet(input: WorkbookInput, index: ReadonlyMap<string, CalcNode>, earlier: readonly Sheet[]): Sheet {
  const name = stepName(input, 'result');
  const final = finalRateId(input);
  const carried: Row[] = [
    carryRow(earlier, name, 'sparse.weighted_total', 'required_entry'),
    carryRow(earlier, name, 'spend.per_pupil', 'number'),
    carryRow(earlier, name, final, 'number'),
    carryRow(earlier, name, 'spend.cla_ratio', 'number'),
  ];
  const rows: Row[] = [
    [{ style: 'title', value: name }],
    heading('From earlier sheets'),
    columns,
    ...carried,
    blank,
    heading('Worked out'),
    columns,
    billedRow(input, index, name),
  ];
  return { name, widths: WIDTHS, rows };
}
