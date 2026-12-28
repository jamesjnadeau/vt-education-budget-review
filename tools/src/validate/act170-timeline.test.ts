import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { EMPTY_TIMELINE, readTimeline } from '../timeline/read.ts';
import type { TimelineDoc } from '../timeline/timeline.ts';
import { checkTimeline } from './act170-timeline.ts';
import { validateAgainst } from './schemas.ts';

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

function changed(change: (doc: ReturnType<typeof validDoc>) => void) {
  const doc = validDoc();
  change(doc);
  return doc;
}

function errors(doc: unknown, today = '2026-12-28') {
  return checkTimeline(doc, 'registry/act170-timeline.yaml', today).filter((f) => f.severity === 'error');
}

function warnings(doc: unknown, today = '2026-12-28') {
  return checkTimeline(doc, 'registry/act170-timeline.yaml', today).filter((f) => f.severity === 'warning');
}

describe('Act 170 timeline schema', () => {
  it('accepts a valid document', () => {
    expect(validateAgainst('act170-timeline', validDoc())).toEqual([]);
    expect(errors(validDoc())).toEqual([]);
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
    [
      'promised',
      () => changed((d) => { d.promises[0]!.promised.source = 'missing'; }),
    ],
    [
      'evidence',
      () => changed((d) => { d.promises[0]!.evidence = [{ source: 'missing' }]; }),
    ],
    [
      'later_dues',
      () => changed((d) => {
        d.promises[0]!.later_dues = [{ due: '2026-11-15', source: 'missing', changed_by: 'promiser' }];
      }),
    ],
  ])('reports an unknown source id in %s', (_where, make) => {
    const found = errors(make());
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-unknown-source');
  });

  it('reports a repeated promise id', () => {
    const doc = changed((d) => {
      d.promises.push(structuredClone(d.promises[0]!));
    });
    const found = errors(doc);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-duplicate-id');
  });

  it('reports a repeated source id', () => {
    const doc = changed((d) => {
      d.sources.push(structuredClone(d.sources[0]!));
    });
    const found = errors(doc);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-duplicate-id');
  });

  it('reports an unknown related promise id', () => {
    const doc = changed((d) => {
      d.promises[0]!.related = ['missing'];
    });
    const found = errors(doc);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-unknown-related');
  });

  it('reports a check dated after today', () => {
    const doc = changed((d) => {
      d.promises[0]!.checked_on = '2026-12-29';
    });
    const found = errors(doc);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-future-check');
  });

  it.each(['done', 'partly'] as const)('reports %s without evidence', (outcome) => {
    const doc = changed((d) => {
      d.promises[0]!.outcome = outcome;
      if (outcome === 'done') d.promises[0]!.done_on = '2026-10-15';
    });
    const found = errors(doc);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-no-evidence');
  });

  it('reports done without done_on', () => {
    const doc = changed((d) => {
      d.promises[0]!.outcome = 'done';
      d.promises[0]!.evidence = [{ source: 'act-170' }];
    });
    const found = errors(doc);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-no-evidence');
  });

  it.each(['dropped', 'not-needed'] as const)('reports %s without a reason', (outcome) => {
    const doc = changed((d) => {
      d.promises[0]!.outcome = outcome;
    });
    const found = errors(doc);
    expect(found).toHaveLength(1);
    expect(found[0]!).toMatchObject({ rule: 'timeline-no-reason' });
  });

  it('warns on an open past-due promise checked more than 14 days ago', () => {
    const doc = changed((d) => {
      d.promises[0]!.due = '2026-12-01';
      d.promises[0]!.checked_on = '2026-12-13';
    });
    const found = warnings(doc);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule).toBe('timeline-stale');
    expect(errors(doc)).toEqual([]);
  });

  it('does not warn at exactly 14 days', () => {
    const doc = changed((d) => {
      d.promises[0]!.due = '2026-12-01';
      d.promises[0]!.checked_on = '2026-12-14';
    });
    expect(warnings(doc)).toEqual([]);
  });
});

describe('readTimeline', () => {
  const dir = mkdtempSync(join('/workspace/scratch/', 'act170-timeline-read-'));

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
