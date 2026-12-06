import { describe, expect, it, vi } from 'vitest';
import type { WeeklyReport } from './report.ts';
import { judgeGroup } from './judge.ts';

const RUN_DATE = '2026-12-13';
const file = (over: { updated?: string; people?: string; summary?: string; next?: string; log?: string } = {}) =>
  `---\ngroup: 10\nlast_updated: ${over.updated ?? '2026-11-29'}\n---\n` +
  `## People\n${over.people ?? 'Not yet collected.'}\n\n## Summary\n${over.summary ?? 'Not yet collected.'}\n\n` +
  `## Next Meeting\n${over.next ?? 'Not yet collected.'}\n\n## Log\n${over.log ?? 'Not yet collected.'}\n`;
const before = file();
const report = (changes: WeeklyReport['changes']): WeeklyReport => ({
  run_id: 'r1', group: 10, changes, new_links: [], pages: [], problems: [],
});
const change = (section: WeeklyReport['changes'][number]['section'], evidence: string[] = []) => ({
  section, kind: 'add' as const, description: 'x', quote: 'q', evidence,
});
const judge = (after: string, rep: WeeklyReport | null, fetchOk = async () => true) =>
  judgeGroup({ group: 10, before, after, report: rep, runDate: RUN_DATE, fetchOk });

describe('judgeGroup', () => {
  it('identical text is unchanged', async () => {
    expect((await judge(before, null)).status).toBe('unchanged');
  });

  it('a last_updated bump alone is unchanged', async () => {
    expect((await judge(file({ updated: '2026-12-13' }), null)).status).toBe('unchanged');
  });

  it('trailing whitespace alone is unchanged', async () => {
    expect((await judge(before.replace('## Summary\n', '## Summary  \n').replace(/\n$/, '\n\n'), null)).status).toBe('unchanged');
  });

  it('a backed change is changed, with last_updated set to the run date', async () => {
    const v = await judge(file({ summary: 'The group met on December 3.' }), report([change('Summary')]));
    expect(v.status).toBe('changed');
    if (v.status === 'changed') {
      expect(v.text).toContain('last_updated: 2026-12-13');
      expect(v.text).toContain('The group met on December 3.');
      expect(v.changes.map((c) => c.section)).toEqual(['Summary']);
    }
  });

  it('a changed section with no report entry is restored, naming the section', async () => {
    const v = await judge(file({ summary: 'New text.' }), report([change('People')]));
    expect(v.status).toBe('restored');
    if (v.status === 'restored') expect(v.reasons.join(' ')).toContain('Summary');
  });

  it('a changed file with no report is restored', async () => {
    const v = await judge(file({ summary: 'New text.' }), null);
    expect(v.status).toBe('restored');
    if (v.status === 'restored') expect(v.reasons.join(' ')).toContain('no report');
  });

  it('a file that fails the checks is restored with the line-numbered error', async () => {
    const v = await judge(file({ summary: 'New text.' }).replace('## Next Meeting\nNot yet collected.\n\n', ''), report([change('Summary')]));
    expect(v.status).toBe('restored');
    if (v.status === 'restored') expect(v.reasons.join(' ')).toContain('Next Meeting');
  });

  it('a new minutes link missing from the evidence is restored', async () => {
    const after = file({ log: '- [2026-12-03](https://example.org/m1) — Voted to meet again.' });
    const v = await judge(after, report([change('Log', ['https://example.org/other'])]));
    expect(v.status).toBe('restored');
    if (v.status === 'restored') expect(v.reasons.join(' ')).toContain('https://example.org/m1');
  });

  it('a new link whose page does not answer is restored, naming the URL', async () => {
    const after = file({ log: '- [2026-12-03](https://example.org/m1) — Voted to meet again.' });
    const v = await judge(after, report([change('Log', ['https://example.org/m1'])]), async () => false);
    expect(v.status).toBe('restored');
    if (v.status === 'restored') expect(v.reasons.join(' ')).toContain('https://example.org/m1');
  });

  it('a backed link that answers is changed; evidence may differ by a trailing slash', async () => {
    const after = file({ log: '- [2026-12-03](https://example.org/m1) — Voted to meet again.' });
    const v = await judge(after, report([change('Log', ['https://example.org/m1/'])]));
    expect(v.status).toBe('changed');
  });

  it('mailto and tel links are not fetched and need no evidence', async () => {
    const fetchOk = vi.fn(async () => true);
    const after = file({ people: '- Jane Doe — [jane@example.org](mailto:jane@example.org) · [call](tel:+18025551234)' });
    const v = await judge(after, report([change('People')]), fetchOk);
    expect(v.status).toBe('changed');
    expect(fetchOk).not.toHaveBeenCalled();
  });

  it('an unchanged section with a stray report entry is ignored', async () => {
    const v = await judge(file({ summary: 'New.' }), report([change('Summary'), change('Log')]));
    expect(v.status).toBe('changed');
    if (v.status === 'changed') expect(v.changes.map((c) => c.section)).toEqual(['Summary']);
  });
});
