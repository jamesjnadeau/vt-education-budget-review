import { describe, expect, it } from 'vitest';

import { createContext, input, type CalcNode } from '@vt-budget/model';

import { exampleParameters } from '../model-tool.ts';
import {
  CARD_BLOCKED_WORDS,
  FROM_WORDS,
  REPORT_CSV_COLUMNS,
  REPORT_STATUS_WORDS,
  UNIT_WORDS,
  localDate,
  nodeLine,
  reportCsv,
  reportFilename,
  reportStatusWord,
  statusChange,
  textLine,
  yearStatusWords,
  type ReportLine,
  type ReportModel,
} from './report-model.ts';

const ctx = createContext(exampleParameters());
const at = { section: 'town', item: 'Rate if combined', district: '', town: 'Barre', year: null, source: '' } as const;

function node(over: Partial<CalcNode>): CalcNode {
  return { ...input(ctx, 'x', 1.5, 'rate_per_100'), ...over } as CalcNode;
}

function model(lines: ReportLine[]): ReportModel {
  return {
    page: 'combiner',
    title: 't',
    madeOn: '2026-12-19',
    fiscalYear: 2026,
    yearStatus: '',
    foundationStatus: null,
    dataBuilt: '2026-12-19',
    statusNote: null,
    picked: [],
    shownTowns: null,
    link: 'https://x/combiner/',
    lines,
  };
}

describe('report model', () => {
  it('REPORT_CSV_COLUMNS lists the 12 columns in order', () => {
    expect(REPORT_CSV_COLUMNS).toEqual(['section', 'item', 'district', 'town', 'year', 'value', 'unit', 'status', 'from', 'why_blank', 'note', 'source']);
  });

  it('nodeLine leaves the value empty when the page shows no number', () => {
    const line = nodeLine(at, node({ value: 1.5, status: 'ok' }), 'not worked out', 'the State has not published it');
    expect(line.value).toBe('');
    expect(line.whyBlank).toBe('the State has not published it');
    expect(nodeLine(at, node({ value: 1.5, status: 'ok' }), '$1.5000', '').value).toBe('1.5000');
  });

  it('nodeLine throws on a blank with no reason', () => {
    expect(() => nodeLine(at, node({ value: null }), '—', '')).toThrow(/blank with no reason/);
    expect(() => nodeLine(at, node({ value: 1.5 }), '—', '  ')).toThrow(/blank with no reason/);
  });

  it('reportStatusWord says lower limit estimate for a node built on a lower limit', () => {
    expect(reportStatusWord(input(ctx, 'x', 40, 'pupils', { estimate: { how: 'lowest', lowerLimit: true } }))).toBe('lower limit estimate');
    expect(reportStatusWord(input(ctx, 'x', 40, 'pupils', { estimate: { how: 'lowest' } }))).toBe('estimate');
    expect(reportStatusWord(input(ctx, 'x', 40, 'pupils'))).toBe('worked out');
  });

  it('yearStatusWords', () => {
    expect(yearStatusWords({ status: 'draft', unverified_count: 0 })).toBe('estimates, not law yet');
    expect(yearStatusWords({ status: 'verified' })).toBe('checked against the law by a person');
    expect(yearStatusWords({ status: 'draft', unverified_count: 2 })).toBe('2 numbers not checked yet');
    expect(yearStatusWords({ status: 'draft', unverified_count: 1 })).toBe('1 number not checked yet');
  });

  it('statusChange', () => {
    const verified = { status: 'verified', unverified_count: 0, fiscal_year: 2028 } as const;
    expect(statusChange(null, verified)).toBeNull();
    expect(statusChange('v', verified)).toBeNull();
    const said = statusChange('d', verified) ?? '';
    expect(said).toContain("worked out on today's data");
    expect(said).toContain('FY2028');
    expect(said).toContain('estimates, not law yet');
    expect(said).toContain('checked against the law by a person');
    expect(statusChange('nonsense', verified)).toBeNull();
  });

  it('localDate uses the local calendar', () => {
    expect(localDate(new Date(2026, 11, 19, 23, 30))).toBe('2026-12-19');
    expect(localDate(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05');
  });

  it('reportFilename', () => {
    expect(reportFilename('combiner', 2026, '2026-12-19')).toBe('combiner-fy2026-2026-12-19.csv');
    expect(reportFilename('foundation_best_guess', 2027, '2026-12-19')).toBe('foundation-best-guess-fy2027-2026-12-19.csv');
    expect(reportFilename('foundation_best_guess', null, '2026-12-19')).toBe('foundation-best-guess-example-2026-12-19.csv');
  });

  it('reportCsv writes the BOM, the header, one line per figure, in section order, and guards text', () => {
    const leaves = textLine({ ...at, section: 'leaves_out', item: 'Left out' }, '+$0.05 (goes up)');
    const about = textLine({ ...at, section: 'about', item: 'What this is' }, 'A what-if.');
    const minus = { ...nodeLine(at, node({ value: -0.05 }), '−$0.0500', ''), year: null };
    const csv = reportCsv(model([leaves, about, minus]));
    const lines = csv.split('\n');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(lines[0]).toBe('\uFEFFsection,item,district,town,year,value,unit,status,from,why_blank,note,source');
    expect(lines).toHaveLength(5);
    expect(lines[1]?.startsWith('about,')).toBe(true);
    expect(lines[2]?.startsWith('town,')).toBe(true);
    expect(lines[3]).toContain("'+$0.05 (goes up)");
    expect(lines[2]).toContain(',-0.0500,');
    expect(lines[2]).not.toContain("'-0.0500");
    // year null is an empty field (the fifth column).
    expect(lines[2]?.split(',')[4]).toBe('');
    expect(csv.endsWith('\n')).toBe(true);
  });

  it('the words use no banned or ranking word', () => {
    const words = [...Object.values(REPORT_STATUS_WORDS), ...Object.values(FROM_WORDS), ...Object.values(UNIT_WORDS), ...Object.values(CARD_BLOCKED_WORDS)];
    for (const w of words) expect(w).not.toMatch(/saving|\bbest\b|\brank|\bscor(e|ing)\b|better|worse|parameter|computable|contingent/i);
  });

  it('says where a figure came from with curly apostrophes', () => {
    expect(FROM_WORDS.estimate).toBe('estimate from the State’s counts');
    expect(FROM_WORDS.lower_limit).toBe('lower limit estimate from the State’s counts');
    for (const w of Object.values(FROM_WORDS)) expect(w).not.toContain("'");
  });

  it('has a word for each of the 7 statuses', () => {
    expect(Object.keys(REPORT_STATUS_WORDS)).toHaveLength(7);
  });
});
