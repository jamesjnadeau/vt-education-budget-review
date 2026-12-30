import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT } from '../paths.ts';
import type { TimelineDoc } from '../timeline/timeline.ts';
import { applyEdits, NEW_SOURCE_NOTE, sourceFor } from './apply.ts';

const original = readFileSync(join(REPO_ROOT, 'tools/src/validate/fixtures/act170-timeline-2026-12-28.yaml'), 'utf8');
const parsed = (text: string) => parseYaml(text) as TimelineDoc;
const changedLines = (a: string, b: string) => {
  const x = a.split('\n');
  const y = b.split('\n');
  return { removed: x.filter((l) => !y.includes(l)), added: y.filter((l) => !x.includes(l)) };
};

describe('applyEdits', () => {
  it('moves only the checked date of a card that was checked with nothing new', () => {
    const out = applyEdits(original, [{ id: 'facilitation-grant', checked_on: '2027-01-10' }], []);
    const before = parsed(original);
    const after = parsed(out);
    expect(after.promises.find((p) => p.id === 'facilitation-grant')?.checked_on).toBe('2027-01-10');
    expect(after.promises.filter((p) => p.id !== 'facilitation-grant')).toEqual(before.promises.filter((p) => p.id !== 'facilitation-grant'));
    expect(out.split('\n').length).toBe(original.split('\n').length);
    const diff = changedLines(original, out);
    expect(diff.added).toEqual(['    checked_on: 2027-01-10']);
  });

  it('writes a proposed outcome, text and evidence, and adds a new source, touching nothing else', () => {
    const text = 'The January 8 facilitator update says all 18 groups met twice by December 31: "two meetings" #done.';
    const newSource = { id: 'kingdom-east-school-2027-01-08', title: 'Weekly update, January 8', publisher: 'Kingdom East School District', url: 'https://www.kingdomeast.org/jan-8', date: '2027-01-08', note: NEW_SOURCE_NOTE };
    const out = applyEdits(
      original,
      [
        {
          id: 'met-twice',
          checked_on: '2027-01-10',
          change: { outcome: 'done', done_on: '2026-12', what_happened: text, evidence: [{ source: newSource.id, where: 'Meeting status' }, { source: 'drm-dec-21', where: 'Law firm "report"' }] },
        },
      ],
      [newSource],
    );
    const before = parsed(original);
    const after = parsed(out);
    const card = after.promises.find((p) => p.id === 'met-twice')!;
    expect(card).toMatchObject({ outcome: 'done', done_on: '2026-12', what_happened: text, checked_on: '2027-01-10' });
    expect(card.evidence).toEqual([{ source: newSource.id, where: 'Meeting status' }, { source: 'drm-dec-21', where: 'Law firm "report"' }]);
    const old = before.promises.find((p) => p.id === 'met-twice')!;
    expect({ ...card, outcome: 0, done_on: 0, what_happened: 0, evidence: 0, checked_on: 0 }).toEqual({ ...old, outcome: 0, done_on: 0, what_happened: 0, evidence: 0, checked_on: 0 });
    expect(after.promises.filter((p) => p.id !== 'met-twice')).toEqual(before.promises.filter((p) => p.id !== 'met-twice'));
    expect(after.sources).toEqual([...before.sources, newSource]);
    const wrapped = changedLines(original, out).added.filter((l) => l.startsWith('      ') && !l.includes('{ source:'));
    expect(wrapped.length).toBeGreaterThan(0);
    for (const line of wrapped) expect(line.length).toBeLessThanOrEqual(100);
  });

  it('writes a change that keeps none-found with new text', () => {
    const out = applyEdits(original, [{ id: 'quality-framework', checked_on: '2027-01-10', change: { outcome: 'none-found', done_on: null, what_happened: 'AOE has not posted the framework. Its January board materials say it is coming in February.', evidence: [{ source: 'act-170', where: 'Sec. 13' }] } }], []);
    expect(parsed(out).promises.find((p) => p.id === 'quality-framework')?.outcome).toBe('none-found');
  });

  it('refuses a card that is not in the file', () => {
    expect(() => applyEdits(original, [{ id: 'nope', checked_on: '2027-01-10' }], [])).toThrow(/nope/);
  });

  it('keeps a blank line after an edited card', () => {
    const spaced = original.replace(/(\n  - id: name-members\n)/, '\n$1');
    const out = applyEdits(spaced, [{ id: 'facilitation-grant', checked_on: '2027-01-10' }], []);
    expect(out.split('\n').length).toBe(spaced.split('\n').length);
    expect(out).toContain('\n\n  - id: name-members\n');
  });

  it('keeps a blank line between an edited field and the next one', () => {
    const spaced = original.replace(/(  - id: met-twice\n(?:.*\n)*?    evidence:\n(?:      .*\n)+)(    checked_on:)/, '$1\n$2');
    expect(spaced).not.toBe(original);
    const edit = { id: 'met-twice', checked_on: '2027-01-10', change: { outcome: 'partly' as const, done_on: null, what_happened: 'New text about the meetings, long enough to count.', evidence: [{ source: 'drm-dec-21', where: 'x' }] } };
    const out = applyEdits(spaced, [edit], []);
    expect(out.split('\n').filter((l) => l === '').length).toBe(spaced.split('\n').filter((l) => l === '').length);
  });

  it('replaces a folded paragraph that has a blank line inside it', () => {
    const twoPara = original.replace(/(  - id: met-twice\n(?:.*\n)*?    what_happened: >-\n)((?:      .*\n)+)/, (_m, head: string, body: string) => `${head}${body}\n      Second paragraph of the old text.\n`);
    expect(twoPara).not.toBe(original);
    const edit = { id: 'met-twice', checked_on: '2027-01-10', change: { outcome: 'partly' as const, done_on: null, what_happened: 'New single paragraph about the meetings.', evidence: [{ source: 'drm-dec-21', where: 'x' }] } };
    const out = applyEdits(twoPara, [edit], []);
    expect(out).not.toContain('Second paragraph of the old text.');
    expect(parsed(out).promises.find((p) => p.id === 'met-twice')?.what_happened).toBe('New single paragraph about the meetings.');
  });

  it('replaces a folded paragraph whose inner blank line holds spaces, and keeps a blank line after the field', () => {
    const twoPara = original.replace(/(  - id: met-twice\n(?:.*\n)*?    what_happened: >-\n)((?:      .*\n)+)/, (_m, head: string, body: string) => `${head}${body}      \n      Second paragraph of the old text.\n   \n`);
    expect(twoPara).not.toBe(original);
    const edit = { id: 'met-twice', checked_on: '2027-01-10', change: { outcome: 'partly' as const, done_on: null, what_happened: 'New single paragraph about the meetings.', evidence: [{ source: 'drm-dec-21', where: 'x' }] } };
    const out = applyEdits(twoPara, [edit], []);
    expect(out).not.toContain('Second paragraph of the old text.');
    expect(out).toMatch(/New single paragraph about the meetings\.\n   \n/);
  });

  it('keeps Windows line endings in a file that uses them', () => {
    const crlf = original.replace(/\n/g, '\r\n');
    const out = applyEdits(crlf, [{ id: 'facilitation-grant', checked_on: '2027-01-10' }], []);
    expect(out).toContain('    checked_on: 2027-01-10\r\n');
    expect(out.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('refuses text that would change when written as UTF-8', () => {
    expect(() =>
      applyEdits(original, [{ id: 'quality-framework', checked_on: '2027-01-10', change: { outcome: 'none-found', done_on: null, what_happened: 'Broken \uD800 text here for the test.', evidence: [] } }], []),
    ).toThrow(/does not read back/);
  });
});

describe('sourceFor', () => {
  const doc = parsed(original);
  const ev = { url: 'https://www.drm.com/articles/vermont-school-consolidation-progress-update-12-21-2026', title: 'x', publisher: 'Downs Rachlin Martin PLLC', date: '2026-12-21', where: 'p', quote: 'q' };

  it('reuses a source already listed at the same address (ignoring a trailing slash on the path)', () => {
    expect(sourceFor(doc, ev, [])).toEqual({ id: 'drm-dec-21', added: null });
  });

  it('keeps query values and fragments-free addresses distinct when they differ', () => {
    const a = { ...ev, url: 'https://example.org/view?doc=one', publisher: 'Example', date: '2027-01-05' };
    const first = sourceFor(doc, a, []);
    expect(sourceFor(doc, { ...a, url: 'https://example.org/view?doc=one/' }, [first.added!]).added).not.toBeNull();
    expect(sourceFor(doc, { ...a, url: 'https://example.org/view?doc=one#page=3' }, [first.added!]).id).toBe(first.id);
  });

  it('treats addresses that differ only in path case as different documents', () => {
    const base = { ...ev, url: 'https://education.vermont.gov/sites/aoe/files/documents/edu-memo-act-170-merger-recommendations-2026.pdf' };
    expect(sourceFor(doc, base, []).id).toBe('aoe-memo');
    expect(sourceFor(doc, { ...base, url: base.url.replace('edu-memo', 'EDU-MEMO') }, []).added).not.toBeNull();
    expect(sourceFor(doc, { ...base, url: base.url.replace('education.vermont.gov', 'EDUCATION.vermont.gov') }, []).id).toBe('aoe-memo');
  });

  it('makes a readable id for a new source and does not reuse one taken in this run', () => {
    const fresh = { ...ev, url: 'https://education.vermont.gov/new.pdf', publisher: 'Vermont Agency of Education', date: '2027-01-05', title: 'Quality framework' };
    const first = sourceFor(doc, fresh, []);
    expect(first.id).toBe('vermont-agency-of-2027-01-05');
    expect(first.added).toMatchObject({ id: first.id, url: fresh.url, title: 'Quality framework', publisher: 'Vermont Agency of Education', date: '2027-01-05' });
    const second = sourceFor(doc, { ...fresh, url: 'https://education.vermont.gov/other.pdf' }, [first.added!]);
    expect(second.id).toBe('vermont-agency-of-2027-01-05-2');
    expect(sourceFor(doc, fresh, [first.added!]).id).toBe(first.id);
  });
});
