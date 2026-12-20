import { describe, expect, it } from 'vitest';

import { PRINT_WORDS, REPORT_HEADINGS, reportMarkup } from './report-markup.ts';
import { textLine, type ReportLine, type ReportModel } from './report-model.ts';

const RANK_WORDS = /saving|\bbest\b|\brank|\bscor(e|ing)\b/i;

const base = { district: '', town: '', year: null, source: '' } as const;
const fig = (over: Partial<ReportLine> & Pick<ReportLine, 'section' | 'item' | 'shown'>): ReportLine => ({
  ...base,
  value: '',
  unit: '',
  status: 'worked out',
  from: '',
  whyBlank: '',
  note: '',
  ticked: false,
  ...over,
});

function townLines(names: string[], ticked: (n: string) => boolean): ReportLine[] {
  return names.flatMap((town, i) => [
    fig({ section: 'town', item: 'Rate if combined', town, district: 'Beta Unified', shown: i === 2 ? 'not worked out' : `$1.${2000 + i}`, value: i === 2 ? '' : `1.${2000 + i}`, status: i === 2 ? 'blocked: not published' : 'lower limit estimate', whyBlank: i === 2 ? 'Gamma has no common level of appraisal.' : '', ticked: ticked(town) }),
    fig({ section: 'town', item: 'Common level of appraisal', town, district: 'Beta Unified', shown: '0.95', value: '0.95', status: '', ticked: ticked(town) }),
  ]);
}

function model(over: Partial<ReportModel> = {}, lines: ReportLine[] = []): ReportModel {
  return {
    page: 'combiner',
    title: 'Combining school districts: a what-if',
    madeOn: '2026-12-19',
    fiscalYear: 2026,
    yearStatus: 'checked against the law by a person',
    foundationStatus: null,
    dataBuilt: '2026-12-18',
    statusNote: null,
    picked: ['Alpha', 'Beta'],
    shownTowns: 'Showing 2 of 3 towns. Change this in “Which towns do you want to see?”',
    link: 'https://example.org/combiner/?y=2026&d=town%2Falpha%2Cud%2Fbeta-1',
    lines: [
      textLine({ ...base, section: 'about', item: 'What this is' }, 'A what-if.'),
      fig({ section: 'headline', item: 'Combined spending per weighted student', shown: '$17,000', value: '17000' }),
      ...townLines(['Alpha', 'Beta', 'Gamma'], (n) => n !== 'Beta'),
      fig({ section: 'typed', item: 'Spending factor', shown: '0.95', value: '0.95', status: '', from: 'typed in (by you, or in the link)' }),
      fig({ section: 'state', item: 'Statewide average spending per weighted student', shown: '$15,000', value: '15000', status: '', from: 'State figure' }),
      fig({ section: 'law', item: 'the poverty weight', shown: '0.5', value: '0.5', status: 'checked by a person on 2026-11-25', source: '16 V.S.A. § 4010' }),
      textLine({ ...base, section: 'leaves_out', item: 'Also keep in mind' }, 'Special education is left out.'),
      textLine({ ...base, section: 'source', item: 'Spending' }, 'Agency of Education EdSpend education spending'),
      ...lines,
    ],
    ...over,
  };
}

const textOf = (html: string): string =>
  html
    .replace(/<sup class="report-mark">[^<]*<\/sup>/g, ' ')
    .replace(/<p class="report-note">\d+\. /g, '<p>')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

describe('reportMarkup', () => {
  it('draws the nine headings once each, in order', () => {
    const html = reportMarkup(model());
    const at = REPORT_HEADINGS.combiner.map((h) => html.indexOf(`>${h}</h2>`));
    for (const h of REPORT_HEADINGS.combiner) expect(html.split(`>${h}</h2>`).length - 1, h).toBe(1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(REPORT_HEADINGS.combiner).toHaveLength(9);
    expect(REPORT_HEADINGS.foundation_best_guess).toHaveLength(9);
    expect(REPORT_HEADINGS.foundation_best_guess[1]).toBe('District');
    expect(REPORT_HEADINGS.foundation_best_guess[3]).toBe('The new formula, year by year');
  });

  it('puts the title, the day, the tax year and its status, and the data day at the top', () => {
    const text = textOf(reportMarkup(model({ statusNote: 'This link was made when the FY2026 numbers were “estimates, not law yet”.' })));
    expect(text).toContain('Combining school districts: a what-if');
    expect(text).toContain('Made on December 19, 2026');
    expect(text).toContain('FY2026: checked against the law by a person');
    expect(text).toContain('Data built on December 18, 2026');
    expect(text).toContain('This link was made when the FY2026 numbers were');
  });

  it('the town table holds only the ticked towns and says how many it shows', () => {
    const html = reportMarkup(model());
    const table = html.slice(html.indexOf('>Town by town</h2>'), html.indexOf('>Numbers you typed</h2>'));
    expect(textOf(table)).toContain('Showing 2 of 3 towns');
    expect(table).toContain('>Alpha<');
    expect(table).toContain('>Gamma<');
    expect(table).not.toContain('>Beta<');
    expect(textOf(table)).toMatch(/\$\d\.\d{4} \(lower limit estimate\)/);
  });

  it('a blank cell is a dash with a numbered note under the table', () => {
    const html = reportMarkup(model());
    expect(html).toContain('—<sup class="report-mark">1</sup>');
    expect(html).toContain('<p class="report-note">1. Gamma has no common level of appraisal.</p>');
  });

  it('prints a town-section line with no town as a sentence above the table, never as a row (Q30)', () => {
    const say = 'Rate today is left blank for Alpha. Today this town pays school tax to more than one district.';
    const html = reportMarkup(model({}, [{ ...textLine({ ...base, section: 'town', item: 'Rate today left blank' }, say), ticked: true }]));
    const table = html.slice(html.indexOf('>Town by town</h2>'), html.indexOf('>Numbers you typed</h2>'));
    expect(table).toContain(`<p>${say}</p>`);
    expect(table.indexOf(say)).toBeLessThan(table.indexOf('<table'));
    expect(table.indexOf(say)).toBeGreaterThan(table.indexOf('Showing 2 of 3 towns'));
    expect(table.match(/<tr class="report-row">/g)).toHaveLength(2);
    expect(table).not.toContain('<th scope="row"></th>');
    expect(table).not.toContain('<th scope="col">Rate today left blank</th>');
    // An unticked one is not printed.
    const unticked = reportMarkup(model({}, [textLine({ ...base, section: 'town', item: 'Rate today left blank' }, say)]));
    expect(unticked).not.toContain(say);
  });

  it('draws every ticked town, with no cap', () => {
    const names = Array.from({ length: 21 }, (_, i) => `Town ${String.fromCharCode(65 + i)}`);
    const m = model({ shownTowns: null });
    const html = reportMarkup({ ...m, lines: [...m.lines.filter((l) => l.section !== 'town'), ...townLines(names, () => true)] });
    const table = html.slice(html.indexOf('>Town by town</h2>'), html.indexOf('>Numbers you typed</h2>'));
    expect(table.match(/<tr class="report-row">/g)).toHaveLength(21);
  });

  it('prints the link back as text and as a link', () => {
    const m = model();
    const html = reportMarkup(m);
    expect(html).toContain(`>${m.link.replace(/&/g, '&amp;')}</a>`);
    expect(html).toContain(`href="${m.link.replace(/&/g, '&amp;')}"`);
  });

  it('escapes every text it is given', () => {
    const html = reportMarkup(model({ title: '<script>x</script>' }, [textLine({ ...base, section: 'leaves_out', item: '"><img src=x>' }, '<b>bold</b>')]));
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('"><img');
    expect(html).not.toContain('<b>bold');
    expect(html).toContain('&lt;script&gt;');
  });

  it('holds no number that is not in the model', () => {
    const m = model({ statusNote: 'Made when the FY2026 numbers were “estimates”.' });
    const text = textOf(reportMarkup(m));
    const known = [...m.lines.map((l) => `${l.shown} ${l.year ?? ''} ${l.status} ${l.source}`), m.madeOn, m.dataBuilt, m.link, m.statusNote ?? '', m.shownTowns ?? '', 'December 19, 2026', 'December 18, 2026', `FY${m.fiscalYear}`].join(' ');
    for (const token of text.match(/\d[\d,.]*/g) ?? []) expect(known, token).toContain(token.replace(/[.,]$/, ''));
  });

  it('says no ranking word, and never the old sign-off sentence', () => {
    const text = textOf(reportMarkup(model()));
    expect(text).not.toMatch(RANK_WORDS);
    expect(text).not.toContain('has not yet signed off');
    for (const words of Object.values(PRINT_WORDS)) expect(words).not.toMatch(RANK_WORDS);
  });

  it('draws the foundation report with its own headings and a year-by-year table', () => {
    const years = [2030, 2031, 2032, 2033, 2034];
    const lines = years.flatMap((year) => [
      fig({ section: 'town', item: 'The State would pay your district at least', year, shown: `$${year},000`, value: `${year}000`, ticked: true }),
      fig({ section: 'town', item: 'Your rate under the new formula, an assumption', year, shown: '—', value: '', status: 'blocked: not checked yet', whyBlank: 'These numbers are not checked yet.', ticked: true }),
    ]);
    const m = model({ page: 'foundation_best_guess', fiscalYear: 2027, shownTowns: null, picked: [] }, []);
    const html = reportMarkup({ ...m, lines: [...m.lines.filter((l) => l.section !== 'town'), ...lines] });
    for (const h of REPORT_HEADINGS.foundation_best_guess) expect(html).toContain(`>${h}</h2>`);
    const table = html.slice(html.indexOf('>The new formula, year by year</h2>'), html.indexOf('>Numbers you typed</h2>'));
    for (const y of years) expect(table).toContain(`>${y}<`);
    expect(table.match(/<tr class="report-row">/g)).toHaveLength(2);
    expect(textOf(html)).toContain('No district loaded');
    // One reason, one note.
    expect(table.match(/<p class="report-note">/g)).toHaveLength(1);
  });
});

