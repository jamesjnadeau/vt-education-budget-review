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

describe('renderWeek: text from a page cannot reshape the pull request', () => {
  const hostile = (text: string) =>
    summary({ changes: [{ group: 10, change: { section: 'Summary', kind: 'replace', description: text, quote: text, evidence: ['https://ok.example/p'] } }] });

  it('a marker inside the quote does not end or start a week', () => {
    const body = renderWeek(hostile('x <!-- /week --> <!-- week 2026-01-01 --> y'));
    expect(body.match(/<!-- \/week -->/g)).toHaveLength(1);
    expect(body.match(/<!-- week /g)).toHaveLength(1);
  });
  it('a newline cannot break out of the quote line into a heading or an image', () => {
    const body = renderWeek(hostile('line one\n# Heading\n![x](https://evil.example/p.png)'));
    expect(body).not.toMatch(/^# Heading/m);
    expect(body).not.toMatch(/^!\[/m);
    expect(body.split('\n').filter((l) => l.includes('Heading'))).toHaveLength(2); // the description line and the quote line
  });
  it('an unclosed comment is not left open', () => {
    expect(renderWeek(hostile('start <!-- never closed'))).not.toContain('<!--  never');
    expect(renderWeek(hostile('start <!-- never closed')).match(/<!--/g)).toHaveLength(2); // the week's own two markers
  });
  it('a mention or an issue reference does not ping or cross-link', () => {
    const body = renderWeek(hostile('ping @octocat and @org/team, see #123 and GH-5'));
    expect(body).not.toMatch(/(^|\s)@octocat/);
    expect(body).not.toMatch(/(^|\s)@org\/team/);
    expect(body).not.toMatch(/(^|\s)#123/);
  });
  it('a pipe or newline in a table note stays inside its cell', () => {
    const body = renderWeek(summary({ rows: [{ group: 10, status: 'restored', note: 'a | b\nc' }] }));
    const row = body.split('\n').find((l) => l.startsWith('| 10 |'))!;
    expect(row.replace(/\\\|/g, '').split('|')).toHaveLength(5);
  });
  it('a very long quote is cut', () => {
    const body = renderWeek(hostile('x'.repeat(100_000)));
    expect(body.length).toBeLessThan(5_000);
  });
});

describe('mergeBody: size and markers', () => {
  it('drops the oldest weeks to stay under the limit', () => {
    const big = (d: string) => `<!-- week ${d} -->\n${'x'.repeat(20_000)}\n<!-- /week -->`;
    const existing = [big('2026-12-06'), big('2026-11-29'), big('2026-11-22')].join('\n\n');
    const merged = mergeBody(existing, '2026-12-13', big('2026-12-13'));
    expect(merged.length).toBeLessThanOrEqual(60_000);
    expect(merged).toContain('week 2026-12-13');
    expect(merged).not.toContain('week 2026-11-22');
  });
  it('replaces the same day\'s section only when its marker starts a line', () => {
    const existing = '<!-- week 2026-12-13 -->\nold\n<!-- /week -->';
    expect(mergeBody(existing, '2026-12-13', '<!-- week 2026-12-13 -->\nnew\n<!-- /week -->')).toBe('<!-- week 2026-12-13 -->\nnew\n<!-- /week -->');
  });
});

describe('renderWeek: unchecked links and single escaping', () => {
  it('lists links the job could not check, for the reviewer to open', () => {
    const body = renderWeek(summary({ unchecked: [{ group: 7, url: 'https://wnesu.org/x' }] }));
    expect(body).toContain('### Links the job could not check');
    expect(body).toContain('Group 7: <https://wnesu.org/x>');
  });
  it('has no such section when there are none', () => expect(renderWeek(summary())).not.toContain('could not check'));
  it('escapes a pipe, an at-sign and a hash once, not twice', () => {
    const body = renderWeek(
      summary({ changes: [{ group: 5, change: { section: 'People', kind: 'add', description: 'd', quote: 'a | b @c #1', evidence: ['https://x.example/'] } }] }),
    );
    expect(body).toContain('a &#124; b &#64;c &#35;1');
    expect(body).not.toContain('&&');
  });
});
