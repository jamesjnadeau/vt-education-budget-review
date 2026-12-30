import { describe, expect, it } from 'vitest';

import type { Promise170, TimelineDoc } from '../timeline/timeline.ts';
import { renderBrief } from './brief.ts';
import { parseReport } from './report.ts';
import { selectForCheck } from './select.ts';

const card = (over: Partial<Promise170> & Pick<Promise170, 'id' | 'due'>): Promise170 => ({
  title: `Card ${over.id}`,
  by: 'aoe',
  owner: 'aoe',
  kind: 'plan',
  promised: { source: 'src-a', where: 'Page 2' },
  later_dues: [],
  applies_if: null,
  outcome: 'none-found',
  done_on: null,
  what_happened: null,
  evidence: [],
  checked_on: '2026-12-28',
  related: [],
  ...over,
});

const doc = (promises: Promise170[]): TimelineDoc => ({
  schema_version: '1.0',
  sources: [{ id: 'src-a', title: 'Source A', publisher: 'Agency of Education', url: 'https://education.vermont.gov/a.pdf', date: '2026-10-01' }],
  promises,
});

describe('selectForCheck', () => {
  const today = '2027-01-10';
  it('takes open cards that are past due or due within 30 days, in due order', () => {
    const picked = selectForCheck(
      doc([
        card({ id: 'far', due: '2027-03-01' }),
        card({ id: 'feb-month', due: '2027-02' }), // due Feb 28: 49 days out, not yet
        card({ id: 'jan-month', due: '2027-01' }), // due Jan 31
        card({ id: 'past', due: '2026-12-09' }),
        card({ id: 'edge', due: '2027-02-09' }), // exactly 30 days out
        card({ id: 'just-out', due: '2027-02-10' }),
        card({ id: 'partly', due: '2026-10-15', outcome: 'partly' }),
      ]),
      today,
    ).map((p) => p.id);
    expect(picked).toEqual(['partly', 'past', 'jan-month', 'edge']);
    // The February card comes in on January 29, 30 days before February 28.
    const later = selectForCheck(doc([card({ id: 'feb-month', due: '2027-02' })]), '2027-01-29').map((p) => p.id);
    expect(later).toEqual(['feb-month']);
    expect(selectForCheck(doc([card({ id: 'feb-month', due: '2027-02' })]), '2027-01-28')).toEqual([]);
  });

  it('skips cards that are already settled', () => {
    const settled = (['done', 'dropped', 'not-needed'] as const).map((outcome, i) =>
      card({ id: `s${i}`, due: '2026-12-01', outcome, done_on: outcome === 'done' ? '2026-11-30' : null }),
    );
    expect(selectForCheck(doc(settled), today)).toEqual([]);
  });

  it('uses a later date set by law, not the first promised date, to decide what is due', () => {
    const moved = card({ id: 'moved', due: '2026-12-01', later_dues: [{ due: '2027-06-01', source: 'src-a', changed_by: 'law' }] });
    expect(selectForCheck(doc([moved]), today)).toEqual([]);
  });
});

const goodReport = (over: Record<string, unknown> = {}) => ({
  run_id: 'run-1',
  id: 'past',
  result: 'no-change',
  pages: [{ url: 'https://education.vermont.gov/a.pdf', status: 'ok' }],
  problems: [],
  ...over,
});

const goodChange = {
  outcome: 'done',
  done_on: '2027-01-05',
  what_happened: 'The Agency posted the framework on January 5, 2027.',
  evidence: [
    { url: 'https://education.vermont.gov/framework.pdf', title: 'Quality framework', publisher: 'Agency of Education', date: '2027-01-05', where: 'Page 1', quote: 'This framework sets out the measures of educational quality.' },
  ],
};

describe('parseReport', () => {
  it('accepts a no-change report that read at least one page', () => {
    const r = parseReport(goodReport(), 'run-1', 'past');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.report.change).toBeNull();
  });

  it('accepts a proposed change with quoted evidence', () => {
    const pages = [...goodReport().pages, { url: 'https://education.vermont.gov/framework.pdf', status: 'ok' }];
    const r = parseReport(goodReport({ result: 'change', change: goodChange, pages }), 'run-1', 'past');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.report.change?.outcome).toBe('done');
  });

  it('refuses evidence from a page that refused the subagent, even when another page was read', () => {
    const pages = [...goodReport().pages, { url: 'https://education.vermont.gov/framework.pdf', status: 'blocked' }];
    const r = parseReport(goodReport({ result: 'change', change: goodChange, pages }), 'run-1', 'past');
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/not listed as read/) });
  });

  it('refuses an address that grows past 600 characters once parsed, and a page address that is not text', () => {
    const wide = `https://example.org/${'é'.repeat(200)}`;
    expect(parseReport(goodReport({ pages: [{ url: wide, status: 'ok' }] }), 'run-1', 'past').ok).toBe(false);
    expect(parseReport(goodReport({ pages: [{ url: { toString: 1 }, status: 'ok' }] }), 'run-1', 'past').ok).toBe(false);
  });

  it.each([
    ['another run', { run_id: 'run-0' }, 'run id'],
    ['another card', { id: 'other' }, 'card'],
    ['an unknown result', { result: 'maybe' }, 'result'],
    ['no page read', { pages: [] }, 'page'],
    ['a page that is not https', { pages: [{ url: 'http://x.example/', status: 'ok' }] }, 'https'],
    ['a change with no evidence', { result: 'change', change: { ...goodChange, evidence: [] } }, 'evidence'],
    ['done with no date', { result: 'change', change: { ...goodChange, done_on: null } }, 'done_on'],
    ['a badly written date', { result: 'change', change: { ...goodChange, done_on: 'Jan 5' } }, 'done_on'],
    ['an outcome the page does not use', { result: 'change', change: { ...goodChange, outcome: 'missed' } }, 'outcome'],
    ['the word missed', { result: 'change', change: { ...goodChange, outcome: 'none-found', done_on: null, what_happened: 'AOE missed the deadline.' } }, 'missed'],
    ['a text over 700 characters', { result: 'change', change: { ...goodChange, what_happened: 'a '.repeat(400) } }, '700'],
    ['a quote that is too short', { result: 'change', change: { ...goodChange, evidence: [{ ...goodChange.evidence[0], quote: 'yes' }] } }, 'quote'],
    ['five evidence links', { result: 'change', change: { ...goodChange, evidence: Array(5).fill(goodChange.evidence[0]) } }, 'evidence'],
    ['a change marked no-change', { change: goodChange }, 'change'],
    ['evidence it did not list as read', { result: 'change', change: goodChange, pages: [{ url: 'https://education.vermont.gov/a.pdf', status: 'ok' }, { url: 'https://education.vermont.gov/framework.pdf', status: 'failed' }] }, 'not listed'],
    ['evidence missing from the pages read', { result: 'change', change: goodChange }, 'not listed'],
    ['blame wording', { result: 'change', change: { ...goodChange, outcome: 'none-found', done_on: null, what_happened: 'AOE failed to meet the deadline for this report.' } }, 'blame'],
    ['a broken character', { result: 'change', change: { ...goodChange, what_happened: 'The Agency posted it \uD800 on January 5, 2027.' } }, 'character'],
  ])('refuses %s', (_name, over, why) => {
    const r = parseReport(goodReport(over), 'run-1', 'past');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason.toLowerCase()).toContain(why);
  });

  it('refuses something that is not an object', () => {
    expect(parseReport('hello', 'run-1', 'past').ok).toBe(false);
  });
});

describe('renderBrief', () => {
  const d = doc([card({ id: 'past', due: '2026-12-09', what_happened: 'We found no record.', evidence: [{ source: 'src-a', where: 'Page 3' }] })]);
  const brief = renderBrief({ promise: d.promises[0]!, doc: d, runDate: '2027-01-10', runId: 'run-1', reportPath: '/clone/.timeline-update/reports/past.json', root: '/clone' });

  it('names the card, its sources, the report path and the run id', () => {
    expect(brief).toContain('Card past');
    expect(brief).toContain('https://education.vermont.gov/a.pdf');
    expect(brief).toContain('/clone/.timeline-update/reports/past.json');
    expect(brief).toContain('cd /clone');
    expect(brief).toContain('--out /clone/.timeline-update/tmp/past/');
    expect(brief).toContain('"run_id": "run-1"');
    expect(brief).toContain('December 9, 2026');
    expect(brief).toContain('We found no record.');
  });

  it('carries the rules that protect what the page claims', () => {
    expect(brief).toContain('npm run vt:fetch');
    expect(brief).toMatch(/never use the word "missed"/i);
    expect(brief).toMatch(/Edit no file in the repository/);
    expect(brief).toMatch(/none-found/);
    expect(brief).toMatch(/5th-grade/);
  });
});
