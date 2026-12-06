import { describe, expect, it } from 'vitest';
import { PLACEHOLDER, TrackerError, checkTrackerSet, parseTracker } from './tracker.ts';

const PEOPLE = '## People\n- **Facilitator:** Jane Doe — jane@example.org\n- Sam Roe (Town SD) — sam@example.org';
const SUMMARY = '## Summary\nThe group has met twice.';
const NEXT = '## Next Meeting\n[Dec 18, 6pm — agenda](https://example.org/agenda) · Town Hall';
const LOG_ENTRIES = [
  '- [2026-12-04](https://example.org/m1) — Voted to ask for a map change.',
  '- 2026-11-20 — Met for the first time.',
];
const log = (lines: string[]) => `## Log\n${lines.join('\n')}`;
const body = (parts: { people?: string; summary?: string; next?: string; log?: string } = {}) =>
  [parts.people ?? PEOPLE, parts.summary ?? SUMMARY, parts.next ?? NEXT, parts.log ?? log(LOG_ENTRIES)].join('\n\n') + '\n';

const fails = (b: string, ...fragments: string[]) => {
  let error: unknown;
  try {
    parseTracker(b);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(TrackerError);
  for (const f of fragments) expect((error as Error).message).toContain(f);
};

describe('parseTracker', () => {
  it('parses a valid body', () => {
    const t = parseTracker(body());
    expect(t.log).toEqual([
      { date: '2026-12-04', minutesUrl: 'https://example.org/m1', outcome: 'Voted to ask for a map change.' },
      { date: '2026-11-20', minutesUrl: null, outcome: 'Met for the first time.' },
    ]);
    expect(t.sections.Summary).toBe('The group has met twice.');
  });

  it('rejects a missing section', () => {
    fails([PEOPLE, SUMMARY, log(LOG_ENTRIES)].join('\n\n'), 'Next Meeting');
  });

  it('rejects sections out of order', () => {
    fails([SUMMARY, PEOPLE, NEXT, log(LOG_ENTRIES)].join('\n\n'), 'People');
  });

  it('rejects a fifth ## section', () => {
    fails(body() + '\n## Extras\nmore\n', 'Extras');
  });

  it('ignores ### headings inside a section', () => {
    const t = parseTracker(body({ summary: '## Summary\n### A note\nThe group has met twice.' }));
    expect(t.sections.Summary).toContain('### A note');
  });

  it('rejects text before the first heading', () => {
    fails('Some intro.\n\n' + body(), 'before');
  });

  it('rejects an empty section', () => {
    fails(body({ summary: '## Summary\n\n' }), 'Summary');
  });

  it('accepts the placeholder as the whole Log', () => {
    expect(parseTracker(body({ log: log([PLACEHOLDER]) })).log).toEqual([]);
  });

  it('rejects any other non-entry line in the Log', () => {
    fails(body({ log: log([...LOG_ENTRIES, 'Met again, went fine.']) }), 'Met again, went fine.');
    fails(body({ log: log(['- 11/20/2026 — Met.']) }), '11/20/2026');
  });

  it('rejects a Log that is not newest first', () => {
    fails(body({ log: log([LOG_ENTRIES[1], LOG_ENTRIES[0]]) }), '2026-11-20', '2026-12-04');
  });

  it('rejects two entries on the same date', () => {
    fails(body({ log: log(['- 2026-12-04 — One.', '- 2026-12-04 — Two.']) }), '2026-12-04');
  });

  it('parses CRLF line endings the same as LF', () => {
    expect(parseTracker(body().replace(/\n/g, '\r\n'))).toEqual(parseTracker(body()));
  });

  it('accepts - and – as the separator', () => {
    const t = parseTracker(body({ log: log(['- 2026-12-04 - Hyphen.', '- 2026-11-20 – En dash.']) }));
    expect(t.log.map((e) => e.outcome)).toEqual(['Hyphen.', 'En dash.']);
  });

  it('rejects a date that is not on the calendar', () => {
    fails(body({ log: log(['- 2026-02-30 — Met.']) }), '2026-02-30');
  });

  it('rejects a minutes link that is not http(s)', () => {
    fails(body({ log: log(['- [2026-12-04](javascript:alert(1)) — Met.']) }), 'javascript');
    fails(body({ log: log(['- [2026-12-04](/minutes/1) — Met.']) }), '/minutes/1');
  });

  it('rejects an entry with no outcome', () => {
    fails(body({ log: log(['- 2026-12-04 —']) }), '2026-12-04');
  });
});

describe('checkTrackerSet', () => {
  const entry = (id: string, group = Number(id)) => ({ id, group });

  it('returns nothing when the files match the committees', () => {
    expect(checkTrackerSet([entry('1'), entry('2')], [1, 2])).toEqual([]);
  });

  it('names a committee that has no tracker', () => {
    const errors = checkTrackerSet([entry('1')], [1, 3]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('group 3');
  });

  it('names a tracker for a group that is not a committee', () => {
    const errors = checkTrackerSet([entry('1'), entry('6')], [1]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('6');
  });

  it('names a file whose group does not match its name', () => {
    const errors = checkTrackerSet([entry('7', 8)], [7]);
    expect(errors.join('\n')).toContain('7');
    expect(errors.join('\n')).toContain('8');
  });
});
