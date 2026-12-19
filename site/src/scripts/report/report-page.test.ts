import { describe, expect, it } from 'vitest';

import { PRINT_WORDS } from './report-markup.ts';
import { textLine, type ReportModel } from './report-model.ts';
import { drawReport } from './report-page.ts';

const model: ReportModel = {
  page: 'combiner',
  title: 'Combining school districts: a what-if',
  madeOn: '2026-12-19',
  fiscalYear: 2026,
  yearStatus: 'checked against the law by a person',
  foundationStatus: null,
  dataBuilt: '2026-12-18',
  statusNote: null,
  picked: ['Alpha', 'Beta'],
  shownTowns: null,
  link: 'https://example.org/combiner/?y=2026',
  lines: [textLine({ section: 'about', item: 'What this is', district: '', town: '', year: null, source: '' }, 'A what-if.')],
};
const textOf = (html: string): string => html.replace(/<[^>]+>/g, ' ');

describe('drawReport', () => {
  it('sends report once for a report, and never for a link that cannot run', () => {
    const sent: string[] = [];
    const root = { innerHTML: '' };
    drawReport(root, { kind: 'ran', model }, (f) => sent.push(f));
    expect(sent).toEqual(['report']);
    expect(root.innerHTML).toContain('Town by town');
    const none = { innerHTML: '' };
    drawReport(none, { kind: 'none', message: 'Pick at least two districts that can be combined.', back: 'https://x.org/combiner/?d=ud%2Fnope' }, (f) => sent.push(f));
    expect(sent).toEqual(['report']);
    expect(none.innerHTML).toContain('Pick at least two districts that can be combined.');
    expect(none.innerHTML).toContain(`href="https://x.org/combiner/?d=ud%2Fnope"`);
    expect(none.innerHTML).toContain(PRINT_WORDS.back);
    expect(textOf(none.innerHTML)).not.toMatch(/\d/);
  });
});
