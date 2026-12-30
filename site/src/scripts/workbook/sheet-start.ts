import { dayWords } from '../report/report-model.ts';
import type { Cell, CellStyle, Row, Sheet, WorkbookInput } from './types.ts';

const text = (style: CellStyle, value: string): Row => [{ style, value }];
const blank: Row = [];

/** The page's name as the site's menu words it. */
export function pageName(input: WorkbookInput): string {
  return input.page === 'foundation_best_guess' ? 'Foundation Formula Best Guess what-if' : 'Funding & Taxes what-if';
}

/** Sheet 1: what this workbook is, where it came from, and how to read it. No cell ids, so no formula reaches it. */
export function startSheet(input: WorkbookInput): Sheet {
  const { mode } = input;
  const year =
    mode.kind === 'live' ? `Fiscal year ${mode.year}${mode.adjusted ? ', adjusted option' : ''}` : 'No tax year: example numbers';
  const link: Cell = { style: 'data', format: 'text', value: input.link };
  const rows: Row[] = [
    text('title', pageName(input)),
    blank,
    [{ style: 'data', format: 'text', value: input.districtName ?? 'No district loaded' }],
    text('data', year),
    text('data', input.yearStatus),
    text('data', dayWords(input.madeOn)),
    blank,
    text('label', 'To open this what-if on the site, copy this link into your browser'),
    [link],
    blank,
    text('heading', 'How to read this workbook'),
    text('note', 'Yellow cells are entries you can change. Law numbers are fixed.'),
    text('note', '#N/A means a yellow cell still needs a number.'),
    text('note', 'Each year has its own rules, so this workbook is for one tax year. To try another year, go back to the site.'),
  ];
  if (mode.kind === 'example') {
    rows.push(blank, text('warning', 'These are made-up numbers. They are not Vermont law.'));
  }
  if (!input.includeCompare) {
    rows.push(blank, text('note', 'The New formula sheet is not here because that step was not filled in.'));
  }
  return { name: '1 Start', widths: [90], rows };
}
