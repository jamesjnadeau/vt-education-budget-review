import { describe, expect, it } from 'vitest';
import { mergeBody, renderWeek, type WeekSummary } from './pr-body.ts';

const GROUPS = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 18, 19, 20];
const summary = (over: Partial<WeekSummary> = {}): WeekSummary => ({
  runDate: '2026-12-13',
  rows: GROUPS.map((group) => ({ group, status: 'unchanged' as const })),
  changes: [],
  failedPages: [],
  proposed: [],
  alreadyListed: 0,
  notAdded: [],
  checks: ['npm run validate -- --no-hashes: ok (file hashes were not checked)'],
  ...over,
});

describe('renderWeek', () => {
  it('is wrapped in week markers and has a row for every group', () => {
    const text = renderWeek(summary());
    expect(text.startsWith('<!-- week 2026-12-13 -->')).toBe(true);
    expect(text.trimEnd().endsWith('<!-- /week -->')).toBe(true);
    const rows = text.split('\n').filter((l) => /^\| \d+ \|/.test(l));
    expect(rows).toHaveLength(18);
  });

  it('lists replaced and removed text before additions, with the quote and the evidence', () => {
    const text = renderWeek(
      summary({
        changes: [
          { group: 10, change: { section: 'Summary', kind: 'add', description: 'Added a summary', quote: 'Met on Dec 3.', evidence: ['https://example.org/a'] } },
          { group: 12, change: { section: 'People', kind: 'replace', description: 'New chair', quote: 'Chair: Jane Doe', evidence: ['https://example.org/b', 'https://example.org/c'] } },
        ],
      }),
    );
    expect(text.indexOf('Group 12')).toBeLessThan(text.indexOf('Group 10'));
    expect(text).toMatch(/replace[s]? or remove[s]? existing text/i);
    for (const s of ['> Chair: Jane Doe', 'https://example.org/b', 'https://example.org/c', '> Met on Dec 3.', 'https://example.org/a']) expect(text).toContain(s);
  });

  it('lists failed pages, proposed and refused links, and ends with the checks it was given', () => {
    const text = renderWeek(
      summary({
        failedPages: [{ group: 14, url: 'https://www.ewsd.org/', status: 'blocked', note: '403' }],
        proposed: [{ group: 14, url: 'https://example.org/new', owner: 'Example SU' }],
        notAdded: [{ url: 'ftp://x', reason: 'not an http(s) link' }],
        alreadyListed: 2,
      }),
    );
    for (const s of ['https://www.ewsd.org/', 'blocked', 'https://example.org/new', 'Example SU', 'not an http(s) link', 'file hashes were not checked']) expect(text).toContain(s);
    expect(text).toMatch(/2 .*already listed/i);
  });
});

describe('mergeBody', () => {
  const week = (d: string) => `<!-- week ${d} -->\nbody ${d}\n<!-- /week -->`;

  it('returns the section when there is no body', () => {
    expect(mergeBody(null, '2026-12-13', week('2026-12-13'))).toBe(week('2026-12-13'));
    expect(mergeBody('', '2026-12-13', week('2026-12-13'))).toBe(week('2026-12-13'));
  });

  it('replaces the section of the same date and keeps the others in order', () => {
    const existing = `${week('2026-12-20')}\n\n${week('2026-12-13')}\n\n${week('2026-12-06')}`;
    const merged = mergeBody(existing, '2026-12-13', '<!-- week 2026-12-13 -->\nNEW\n<!-- /week -->');
    expect(merged).toContain('NEW');
    expect(merged).not.toContain('body 2026-12-13');
    expect(merged.indexOf('2026-12-20')).toBeLessThan(merged.indexOf('NEW'));
    expect(merged.indexOf('NEW')).toBeLessThan(merged.indexOf('2026-12-06'));
    expect(merged.match(/<!-- week /g)).toHaveLength(3);
  });

  it('puts a new date above the older ones, below any text before the first week', () => {
    const existing = `Intro line.\n\n${week('2026-12-06')}`;
    const merged = mergeBody(existing, '2026-12-13', week('2026-12-13'));
    expect(merged.startsWith('Intro line.')).toBe(true);
    expect(merged.indexOf('2026-12-13')).toBeLessThan(merged.indexOf('2026-12-06'));
    expect(merged.indexOf('Intro line.')).toBeLessThan(merged.indexOf('2026-12-13'));
  });
});
