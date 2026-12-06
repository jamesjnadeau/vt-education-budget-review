import { describe, expect, it } from 'vitest';
import { parseReport } from './report.ts';

const good = () => ({
  run_id: 'r1',
  group: 10,
  changes: [
    { section: 'Summary', kind: 'add', description: 'Added a summary', quote: 'The committee met on Dec 3.', evidence: ['https://example.org/a'] },
  ],
  new_links: [{ url: 'https://example.org/b', owner: 'Example SU', districts: ['X School District'], found_on: 'https://example.org/a' }],
  pages: [{ url: 'https://example.org/a', status: 'ok' }, { url: 'https://example.org/c', status: 'failed', note: '404' }],
  problems: [],
});

describe('parseReport', () => {
  it('parses a valid report', () => {
    const r = parseReport(good(), 'r1', 10);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.report.changes[0]!.section).toBe('Summary');
  });

  it('rejects a report from another run, naming run_id', () => {
    const r = parseReport({ ...good(), run_id: 'old-run' }, 'r1', 10);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain('run_id');
  });

  it('rejects a report for another group', () => {
    const r = parseReport({ ...good(), group: 12 }, 'r1', 10);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain('group');
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['a kind outside add/replace/remove', { ...good(), changes: [{ ...good().changes[0], kind: 'rewrite' }] }],
    ['a section that is not one of the four', { ...good(), changes: [{ ...good().changes[0], section: 'Notes' }] }],
    ['evidence that is not a list', { ...good(), changes: [{ ...good().changes[0], evidence: 'https://example.org/a' }] }],
    ['a change with no quote', { ...good(), changes: [{ ...good().changes[0], quote: '' }] }],
    ['a page status outside ok/failed/blocked', { ...good(), pages: [{ url: 'https://example.org/a', status: 'maybe' }] }],
    ['new_links that is not a list', { ...good(), new_links: {} }],
  ])('rejects %s', (_label, raw) => {
    expect(parseReport(raw, 'r1', 10).ok).toBe(false);
  });

  it('accepts a report with no changes at all', () => {
    expect(parseReport({ ...good(), changes: [], new_links: [], pages: [] }, 'r1', 10).ok).toBe(true);
  });
});
