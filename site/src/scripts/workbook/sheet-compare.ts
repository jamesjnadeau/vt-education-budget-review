import { FOUNDATION_YEARS } from '@vt-budget/model';
import type { CalcNode } from '@vt-budget/model';

import { pageIdOf, stepSetFor } from '../wizard/page-steps.ts';
import { SHORT_NAME } from '../wizard/steps.ts';
import { carryRow, entryRow, lawRow, resultRow, unitFormat } from './cells.ts';
import { billedRow, finalRateId } from './sheets-tax.ts';
import type { Cell, Row, Sheet, WorkbookInput } from './types.ts';

const YEARS = FOUNDATION_YEARS;
type Year = (typeof YEARS)[number];
const WIDTHS = [48, 16, 16, 16, 16, 16, 60];
const KEY = 'foundation_formula';

const label = (text: string): Cell => ({ style: 'label', value: text });
const note = (text: string): Cell => ({ style: 'note', value: text });
const heading = (text: string): Row => [{ style: 'heading', value: text }];
const columns: Row = [
  { style: 'column_head', value: 'Item' },
  ...YEARS.map((y): Cell => ({ style: 'column_head', value: String(y) })),
  { style: 'column_head', value: 'Note' },
];
const blank: Row = [];

/** `IF(ISBLANK(box),NA(),then)`: a blank yellow cell gives #N/A, never 0. */
const need = (boxId: string, then: string): string => `IF(ISBLANK({${boxId}}),NA(),${then})`;

/** A three-cell row (label, number, note) laid out with its number in the 2030 column. */
const wide = (row: Row): Row => [row[0] ?? null, row[1] ?? null, null, null, null, null, row[2] ?? null];

/** The four-year-plus cells of a per-year row: label, one cell per year (null where the year has none), note. */
const perYear = (text: string, cells: readonly (Cell | null)[], how: string): Row => [label(text), ...cells, note(how)];

function compareSheetName(input: WorkbookInput): string {
  const set = stepSetFor(pageIdOf(input.page));
  return `${set.numberOf('compare')} ${set.steps.find((s) => s.id === 'compare')?.bar ?? 'compare'}`;
}

export function compareSheet(input: WorkbookInput, index: ReadonlyMap<string, CalcNode>, earlier: readonly Sheet[]): Sheet {
  const compare = input.computed.result.compare;
  if (compare === null || compare === undefined) throw new Error('compareSheet: the page has no compare card');
  const name = compareSheetName(input);
  const adjusted = input.mode.kind === 'live' && input.mode.adjusted;
  const projected = input.computed.result.projection !== null && input.computed.result.projection !== undefined;
  const onModelPage = input.page === 'funding_taxes';
  const c = (id: string): string => `${name}:${id}`;
  const text = (key: string): string => SHORT_NAME[`compare.${key}`] ?? key;
  const cap = (s: string): string => (s === '' ? s : s.charAt(0).toUpperCase() + s.slice(1));

  /** A worked-out cell, with the node of that year. */
  const cellOf = (base: string, y: Year, formula: string, how: string, extraNodes: readonly string[] = []): Cell =>
    resultRow(input, index, { id: `${base}@${y}`, formula, nodes: [`${base}@${y}`, ...extraNodes], how })[1] as Cell;

  /** One row, one cell per year; `formulaFor` returns null for a year the row has no cell in. */
  const yearly = (key: string, formulaFor: (y: Year) => string | null, how: string, extra: (y: Year) => readonly string[] = () => []): Row => {
    const cells = YEARS.map((y) => {
      const f = formulaFor(y);
      return f === null ? null : cellOf(`compare.${key}`, y, f, how, extra(y));
    });
    return perYear(cap(text(key)), cells, how);
  };

  /** One row with a single cell in the 2030 column; every year's node name is listed on it. */
  const single = (key: string, id: string, formula: string, how: string, labelText?: string): Row => {
    const nodes = YEARS.map((y) => `compare.${key}@${y}`);
    return wide(named(resultRow(input, index, { id, formula, nodes, how }), labelText ?? cap(text(key))));
  };
  const named = (row: Row, t: string): Row => [label(t), ...row.slice(1)];

  // --- Your numbers ----------------------------------------------------------
  const entries: Row[] = [
    wide(entryRow(input, 'fy2025-spending', YEARS.map((y) => `compare.fy2025_spending@${y}`))),
    wide(entryRow(input, 'foundation-rate')),
    wide(entryRow(input, 'foundation-yield')),
  ];

  // --- From earlier sheets ----------------------------------------------------
  const finalRate = finalRateId(input);
  const carried: Row[] = [
    carryRow(earlier, name, 'students.total', 'required_entry'),
    carryRow(earlier, name, 'students.band.prek', 'number'),
    adjusted ? carryRow(earlier, name, 'weights.poverty_count', 'number') : carryRow(earlier, name, 'box.econ', 'required_entry'),
    adjusted ? carryRow(earlier, name, 'weights.english_count', 'number') : carryRow(earlier, name, 'box.el', 'required_entry'),
    carryRow(earlier, name, 'box.spending', 'required_entry'),
    carryRow(earlier, name, 'spend.cla_ratio', 'required_entry'),
    carryRow(earlier, name, finalRate, 'number'),
  ];
  if (onModelPage) carried.push(carryRow(earlier, name, 'result.billed', 'number'));
  const students = `{${c('students.total')}}`;
  const ratio = `{${c('spend.cla_ratio')}}`;
  const billed = onModelPage ? `{${c('result.billed')}}` : '{result.billed}';

  // --- Law numbers ------------------------------------------------------------
  // The card's law numbers sit in the foundation file, which the page's own parameter set does not carry;
  // the run's context reads both.
  const both: WorkbookInput = { ...input, computed: { ...input.computed, parameters: input.computed.result.ctx.parameters } };
  const lawOne = (key: string, unit: Parameters<typeof lawRow>[2], t: string): Row => wide(lawRow(both, key, unit, t));
  const lawByYear = (prefix: string, t: string, years: readonly Year[]): Row => {
    const rows = years.map((y) => lawRow(both, `${KEY}.${prefix}.fy${y}`, 'ratio', `${t}, ${y}`));
    const cells = YEARS.map((y) => (years.includes(y) ? (rows[years.indexOf(y)]?.[1] ?? null) : null));
    return perYear(t, cells, (rows[0]?.[2] as Cell | undefined)?.value === undefined ? '' : String((rows[0]?.[2] as Cell).value));
  };
  const laws: Row[] = [
    lawOne(`${KEY}.base_amount`, 'usd_per_pupil', 'Base amount per pupil (FY2025 dollars)'),
    lawOne(`${KEY}.weights.prekindergarten`, 'multiplier', 'Weight for pre-K students'),
    lawOne(`${KEY}.weights.poverty_185_fpl`, 'multiplier', 'Weight for students in low-income homes'),
    lawOne(`${KEY}.weights.english_learner.level_5_6`, 'multiplier', 'Weight for English learners'),
    lawOne('tax.homestead_base_rate', 'rate_per_100', 'Base homestead rate'),
    lawByYear('phase_in.share', 'Share of the gap added', YEARS.slice(0, 4) as Year[]),
    lawByYear('supplemental_cap_share', 'Limit on extra spending, share of the base amount', [...YEARS]),
  ];
  const law = (key: string): string => `{law.${key}}`;
  const phaseShare = (y: Year): string => law(`${KEY}.phase_in.share.fy${y}`);

  // --- Worked out -----------------------------------------------------------------
  const priceRatio = compare.priceRatio;
  const latest = compare.asOf.latestFullFiscalYear;
  const worked: Row[] = [];
  if (!onModelPage) worked.push(wide(billedRow(input, index, name)));
  worked.push(
    wide([
      label(cap(text('price_ratio'))),
      {
        style: 'data',
        format: 'ratio',
        id: 'compare.price_ratio',
        value: priceRatio.value,
        nodes: YEARS.map((y) => `compare.price_ratio@${y}`),
      },
      note(latest === null ? 'Price series is missing.' : `Price change from FY2025 to FY${latest}, U.S. Bureau of Economic Analysis.`),
    ]),
    single(
      'base_today',
      'compare.base_today',
      `ROUNDUP(ROUND({law.${KEY}.base_amount}*{compare.price_ratio},6),0)`,
      'The base amount times the price change, rounded up to a whole dollar.',
    ),
    single(
      'prek_weighted',
      'compare.prek_weighted',
      `{${c('students.band.prek')}}*{law.${KEY}.weights.prekindergarten}`,
      'Pre-K students times their weight.',
    ),
    single(
      'poverty_weighted',
      'compare.poverty_weighted',
      `{${c(adjusted ? 'weights.poverty_count' : 'box.econ')}}*{law.${KEY}.weights.poverty_185_fpl}`,
      'Students in low-income homes times their weight.',
    ),
    single(
      'english_weighted',
      'compare.english_weighted',
      `{${c(adjusted ? 'weights.english_count' : 'box.el')}}*{law.${KEY}.weights.english_learner.level_5_6}`,
      'English learners times their weight.',
    ),
    single(
      'weighted_membership',
      'compare.weighted_membership',
      `${students}+{compare.prek_weighted}+{compare.poverty_weighted}+{compare.english_weighted}`,
      'Students counted plus the three weighted counts.',
    ),
    single(
      'fy2025_spending_today',
      'compare.fy2025_spending_today',
      need('box.fy2025-spending', 'ROUNDUP(ROUND({box.fy2025-spending}*{compare.price_ratio},6),0)'),
      'FY2025 spending times the price change, rounded up. Shows #N/A until FY2025 spending is filled in.',
    ),
    single(
      'statewide_rate',
      'compare.rate_used',
      `IF(ISBLANK({box.foundation-rate}),{law.tax.homestead_base_rate},{box.foundation-rate})`,
      'The rate you typed. The base homestead rate when the box is blank.',
      cap(text('statewide_rate')),
    ),
    single(
      'supplemental_yield',
      'compare.yield_used',
      'IF(OR(ISBLANK({box.foundation-yield}),{box.foundation-yield}<=0),NA(),{box.foundation-yield})',
      'The yield you typed. Shows #N/A until it is above 0.',
      cap(text('supplemental_yield')),
    ),
    single(
      'rate_gap',
      'compare.rate_gap',
      `{${c(finalRate)}}-{compare.rate_used}`,
      'Today’s rate (before the appraisal ratio) less the statewide rate.',
    ),
    single(
      'statewide_part_billed',
      'compare.statewide_part_billed',
      `{compare.rate_used}/${ratio}`,
      'The statewide rate divided by the appraisal ratio.',
    ),
  );

  if (projected) {
    const factor = (key: 'student_factor', y: Year): Cell => {
      const node = index.get(`compare.${key}@${y}`);
      return {
        style: 'data',
        format: 'ratio',
        id: `compare.${key}@${y}`,
        value: node?.value ?? null,
        nodes: [`compare.${key}@${y}`, ...(y === 2030 ? YEARS.map((z) => `compare.${key}_2030@${z}`) : [])],
      };
    };
    worked.push(
      perYear(cap(text('student_factor')), YEARS.map((y) => factor('student_factor', y)), 'This site’s projection, not the State’s'),
      yearly('projected_students', (y) => `${students}*{compare.student_factor@${y}}`, 'Students counted times the projected share.'),
      yearly(
        'projected_weighted',
        (y) => `{compare.weighted_membership}*{compare.student_factor@${y}}`,
        'Weighted students times the projected share.',
        (y) => (y === 2030 ? YEARS.map((z) => `compare.projected_weighted_2030@${z}`) : []),
      ),
    );
  }
  const studentsIn = (y: Year): string => (projected ? `{compare.projected_students@${y}}` : students);
  const weightedIn = (y: Year): string => (projected ? `{compare.projected_weighted@${y}}` : '{compare.weighted_membership}');

  worked.push(
    yearly(
      'formula_payment',
      (y) => `{compare.base_today}*${weightedIn(y)}`,
      'The base amount in today’s dollars times weighted students.',
      (y) => (projected && y === 2030 ? YEARS.map((z) => `compare.formula_payment_2030@${z}`) : []),
    ),
    yearly('gap', (y) => (y === 2034 ? null : '{compare.fy2025_spending_today}-{compare.formula_payment@2030}'), 'FY2025 spending in today’s dollars less the 2030 formula payment.'),
    yearly('phase_in_amount', (y) => (y === 2034 ? null : `${phaseShare(y)}*{compare.gap@${y}}`), 'This year’s share times the gap.'),
    yearly(
      'payment',
      (y) => (y === 2034 ? '{compare.formula_payment@2034}' : `{compare.formula_payment@${y}}+{compare.phase_in_amount@${y}}`),
      'The formula payment plus this year’s share of the gap. 2034 is the formula payment alone.',
    ),
    yearly('cap_per_pupil', (y) => `${law(`${KEY}.supplemental_cap_share.fy${y}`)}*{compare.base_today}`, 'The limit’s share times the base amount in today’s dollars.'),
    yearly('cap', (y) => `{compare.cap_per_pupil@${y}}*${studentsIn(y)}`, 'The limit per pupil times students counted.'),
    yearly(
      'excess',
      (y) => `MAX(0,{${c('box.spending')}}-{compare.payment@${y}})`,
      'Education spending less the payment from the State. 0 when spending is at or below it.',
    ),
    yearly('supplemental', (y) => `MIN({compare.excess@${y}},{compare.cap@${y}})`, 'The smaller of the spending above the payment and the limit.'),
    yearly('supplemental_per_pupil', (y) => `{compare.supplemental@${y}}/${studentsIn(y)}`, 'Extra spending divided by students counted.'),
    yearly('extra_part_equalized', (y) => `{compare.supplemental_per_pupil@${y}}/{compare.yield_used}`, 'Extra spending per pupil divided by the yield.'),
    yearly('extra_part_billed', (y) => `{compare.extra_part_equalized@${y}}/${ratio}`, 'That part divided by the appraisal ratio.'),
    yearly('rate_phase_in', (y) => (y === 2034 ? null : `${phaseShare(y)}*{compare.rate_gap}`), 'This year’s share times the rate gap.'),
    yearly(
      'equalized_rate',
      (y) => `{compare.rate_used}+{compare.extra_part_equalized@${y}}` + (y === 2034 ? '' : `+{compare.rate_phase_in@${y}}`),
      'The statewide rate plus the extra part and this year’s share of the rate gap.',
    ),
    yearly('billed_rate', (y) => `{compare.equalized_rate@${y}}/${ratio}`, 'The new-formula rate divided by the appraisal ratio.'),
    yearly('difference', (y) => `{compare.billed_rate@${y}}-${billed}`, 'The new-formula rate as billed less your rate as billed today.'),
  );
  void unitFormat;

  const rows: Row[] = [
    [{ style: 'title', value: name }],
    [{ style: 'data', value: 'This is not law yet.' }],
    blank,
    heading('Your numbers'),
    columns,
    ...entries,
    blank,
    heading('From earlier sheets'),
    columns,
    ...carried.map(wide),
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
