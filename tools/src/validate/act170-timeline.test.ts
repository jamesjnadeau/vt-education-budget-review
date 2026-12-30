import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { EMPTY_TIMELINE, readTimeline } from '../timeline/read.ts';
import type { TimelineDoc } from '../timeline/timeline.ts';
import { checkTimeline } from './act170-timeline.ts';
import { validateAgainst } from './schemas.ts';

const TODAY = '2026-12-28';

function validDoc(): TimelineDoc {
  return {
    schema_version: '1.0',
    sources: [
      {
        id: 'act-170',
        title: '2026 Acts and Resolves No. 170',
        publisher: 'Vermont Legislature',
        url: 'https://example.org/act-170.pdf',
        date: '2026-06-18',
      },
    ],
    promises: [
      {
        id: 'first-meetings',
        title: 'Every merger group holds its first meeting',
        by: 'legislature',
        owner: 'merger-groups',
        kind: 'law',
        due: '2026-10-15',
        promised: { source: 'act-170', where: 'Sec. 13(b)(2)(B)' },
        later_dues: [],
        applies_if: null,
        outcome: 'none-found',
        done_on: null,
        what_happened: null,
        evidence: [],
        checked_on: '2026-12-28',
        related: [],
      },
    ],
  };
}

function changed(change: (doc: TimelineDoc) => void) {
  const doc = validDoc();
  change(doc);
  return doc;
}

function errors(doc: unknown, today: string) {
  return checkTimeline(doc, 'registry/act170-timeline.yaml', today).filter((f) => f.severity === 'error');
}

function warnings(doc: unknown, today: string) {
  return checkTimeline(doc, 'registry/act170-timeline.yaml', today).filter((f) => f.severity === 'warning');
}

describe('Act 170 timeline schema', () => {
  it('accepts a valid document', () => {
    expect(validateAgainst('act170-timeline', validDoc())).toEqual([]);
    expect(errors(validDoc(), TODAY)).toEqual([]);
  });

  it('rejects unknown fields', () => {
    const doc = changed((d) => {
      (d.promises[0] as unknown as Record<string, unknown>)['extra'] = true;
    });
    expect(validateAgainst('act170-timeline', doc).length).toBeGreaterThan(0);
  });

  it('rejects a due date with an invalid month', () => {
    const doc = changed((d) => {
      d.promises[0]!.due = '2026-13';
    });
    expect(validateAgainst('act170-timeline', doc).length).toBeGreaterThan(0);
  });

  it.each(['ftp://example.org/act.pdf', 'javascript:alert(1)', '/act.pdf'])(
    'rejects a source URL that is not http or https: %s',
    (url) => {
      const doc = changed((d) => {
        d.sources[0]!.url = url;
      });
      expect(validateAgainst('act170-timeline', doc).length).toBeGreaterThan(0);
    },
  );
});

describe('checkTimeline', () => {
  it.each([
    ['promised', () => changed((d) => { d.promises[0]!.promised.source = 'missing'; })],
    [
      'evidence after a known reference',
      () => changed((d) => {
        d.promises[0]!.evidence = [{ source: 'act-170' }, { source: 'missing-evidence' }];
      }),
    ],
    [
      'later_dues after a known reference',
      () => changed((d) => {
        d.promises[0]!.later_dues = [
          { due: '2026-11-15', source: 'act-170', changed_by: 'promiser' },
          { due: '2026-12-15', source: 'missing-later', changed_by: 'promiser' },
        ];
      }),
    ],
  ])('reports an unknown source id in %s', (_where, make) => {
    const found = errors(make(), TODAY);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-unknown-source');
  });

  it('checks every related item, including an unknown id after a known one', () => {
    const doc = changed((d) => {
      d.promises.push({ ...structuredClone(d.promises[0]!), id: 'other-promise' });
      d.promises[0]!.related = ['other-promise', 'missing-related'];
    });
    const found = errors(doc, TODAY);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-unknown-related');
    expect(found[0]!.message).toContain('missing-related');
  });

  it('reports a repeated promise id', () => {
    const doc = changed((d) => {
      d.promises.push(structuredClone(d.promises[0]!));
    });
    const found = errors(doc, TODAY);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-duplicate-id');
  });

  it('reports a repeated source id', () => {
    const doc = changed((d) => {
      d.sources.push(structuredClone(d.sources[0]!));
    });
    const found = errors(doc, TODAY);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-duplicate-id');
  });

  it('reports a check dated after the supplied evaluation day', () => {
    const doc = changed((d) => {
      d.promises[0]!.checked_on = '2026-12-29';
    });
    const found = errors(doc, TODAY);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-future-check');
  });

  it('rejects a done date after the evaluation day, by day or by month', () => {
    for (const [doneOn, today] of [['2026-12-29', TODAY], ['2027-01', TODAY]] as const) {
      const doc = changed((d) => {
        d.promises[0]!.outcome = 'done';
        d.promises[0]!.done_on = doneOn;
        d.promises[0]!.evidence = [{ source: 'act-170' }];
        d.promises[0]!.what_happened = 'It happened.';
      });
      expect(errors(doc, today).map((f) => f.rule)).toEqual(['timeline-future-done']);
    }
    const sameMonth = changed((d) => {
      d.promises[0]!.outcome = 'done';
      d.promises[0]!.done_on = '2026-12';
      d.promises[0]!.evidence = [{ source: 'act-170' }];
      d.promises[0]!.what_happened = 'It happened.';
    });
    expect(errors(sameMonth, TODAY)).toEqual([]);
  });

  it('allows the same checked_on date on that day and on a later evaluation day', () => {
    const doc = changed((d) => {
      d.promises[0]!.checked_on = '2026-12-29';
    });
    expect(errors(doc, '2026-12-29')).toEqual([]);
    expect(errors(doc, '2026-12-30')).toEqual([]);
  });

  it.each(['done', 'partly'] as const)('reports %s without evidence', (outcome) => {
    const doc = changed((d) => {
      d.promises[0]!.outcome = outcome;
      if (outcome === 'done') d.promises[0]!.done_on = '2026-10-15';
    });
    const found = errors(doc, TODAY);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-no-evidence');
  });

  it('reports dropped with a reason but no supporting evidence', () => {
    const doc = changed((d) => {
      d.promises[0]!.outcome = 'dropped';
      d.promises[0]!.what_happened = 'The promiser withdrew this work.';
    });
    const found = errors(doc, TODAY);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-no-evidence');
  });

  it('reports done without done_on', () => {
    const doc = changed((d) => {
      d.promises[0]!.outcome = 'done';
      d.promises[0]!.evidence = [{ source: 'act-170' }];
    });
    const found = errors(doc, TODAY);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-no-evidence');
  });

  it.each(['dropped', 'not-needed'] as const)('reports %s without a reason', (outcome) => {
    const doc = changed((d) => {
      d.promises[0]!.outcome = outcome;
      d.promises[0]!.evidence = [{ source: 'act-170' }];
    });
    const found = errors(doc, TODAY);
    expect(found).toHaveLength(1);
    expect(found[0]!).toMatchObject({ rule: 'timeline-no-reason' });
  });

  it('warns on an open past-due promise checked more than 14 days ago', () => {
    const doc = changed((d) => {
      d.promises[0]!.due = '2026-12-01';
      d.promises[0]!.checked_on = '2026-12-13';
    });
    const found = warnings(doc, TODAY);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-stale');
    expect(errors(doc, TODAY)).toEqual([]);
  });

  it('also warns for a partly done open promise', () => {
    const doc = changed((d) => {
      d.promises[0]!.due = '2026-12-01';
      d.promises[0]!.checked_on = '2026-12-13';
      d.promises[0]!.outcome = 'partly';
      d.promises[0]!.evidence = [{ source: 'act-170' }];
    });
    const found = warnings(doc, TODAY);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-stale');
  });

  it('does not warn at exactly 14 days', () => {
    const doc = changed((d) => {
      d.promises[0]!.due = '2026-12-01';
      d.promises[0]!.checked_on = '2026-12-14';
    });
    expect(warnings(doc, TODAY)).toEqual([]);
  });

  it.each([
    ['due today', { due: TODAY }],
    ['due in the future', { due: '2027-01-01' }],
    ['done', { outcome: 'done', done_on: 'unknown', evidence: [{ source: 'act-170' }] }],
    ['dropped', { outcome: 'dropped', what_happened: 'Withdrawn by the promiser.', evidence: [{ source: 'act-170' }] }],
    ['not-needed', { outcome: 'not-needed', what_happened: 'The condition did not arise.', evidence: [{ source: 'act-170' }] }],
  ])('does not warn when the row is %s even if its last check is old', (_label, over) => {
    const doc = changed((d) => {
      Object.assign(d.promises[0]!, {
        due: '2026-12-01',
        checked_on: '2026-12-13',
        ...over,
      });
    });
    expect(warnings(doc, TODAY)).toEqual([]);
  });

  it('uses a later legal due date when deciding whether a promise is past due', () => {
    const doc = changed((d) => {
      d.promises[0]!.due = '2026-12-01';
      d.promises[0]!.checked_on = '2026-12-13';
      d.promises[0]!.later_dues = [{ due: '2027-01-15', source: 'act-170', changed_by: 'law' }];
    });
    expect(warnings(doc, TODAY)).toEqual([]);
  });

  it('keeps a promiser extension from suppressing a stale warning', () => {
    const doc = changed((d) => {
      d.promises[0]!.due = '2026-12-01';
      d.promises[0]!.checked_on = '2026-12-13';
      d.promises[0]!.later_dues = [{ due: '2027-01-15', source: 'act-170', changed_by: 'promiser' }];
    });
    expect(warnings(doc, TODAY).map((f) => f.rule)).toEqual(['timeline-stale']);
  });
});

describe('readTimeline', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'act170-timeline-read-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('returns an empty document for a missing file', () => {
    expect(readTimeline(join(dir, 'missing.yaml'))).toEqual(EMPTY_TIMELINE);
  });

  it('returns an empty document for a misshaped file', () => {
    const path = join(dir, 'bad.yaml');
    writeFileSync(path, 'sources: {}\npromises: {}\n');
    expect(readTimeline(path)).toEqual(EMPTY_TIMELINE);
  });

  it('reads a timeline YAML file', () => {
    const path = join(dir, 'timeline.yaml');
    writeFileSync(path, 'schema_version: "1.0"\nsources: []\npromises: []\n');
    expect(readTimeline(path)).toEqual({ schema_version: '1.0', sources: [], promises: [] });
  });
});
