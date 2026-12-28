import { describe, expect, it } from 'vitest';
import type { Promise170 } from '../../../tools/src/timeline/timeline.ts';

function promise(id: string, due: string): Promise170 {
  return {
    id, title: id, due, by: 'legislature', owner: 'merger-groups', kind: 'law',
    promised: { source: 'act-170' }, later_dues: [], applies_if: null,
    outcome: 'none-found', done_on: null, what_happened: null, evidence: [],
    checked_on: '2026-10-01', related: [],
  };
}

function meeting(group: number, date: string) {
  return { group, date, outcome: 'Met', minutesUrl: null };
}

describe('timelineMonths', () => {
  it('keeps meeting-only months and orders meetings by date then group', async () => {
    const { timelineMonths } = await import('./timeline.ts');
    const oct = promise('oct', '2026-10');
    const dec = promise('dec', '2026-12-05');
    const octMeeting = meeting(1, '2026-10-02');
    const earlier = meeting(10, '2026-11-02');
    const tie1 = meeting(2, '2026-11-05');
    const tie2 = meeting(10, '2026-11-05');
    expect(timelineMonths([dec, oct], [tie2, earlier, octMeeting, tie1])).toEqual([
      { month: '2026-10', promises: [oct], meetings: [octMeeting] },
      { month: '2026-11', promises: [], meetings: [earlier, tie1, tie2] },
      { month: '2026-12', promises: [dec], meetings: [] },
    ]);
  });

  it('places a changed legal deadline in its new month but leaves a plan change at its original date', async () => {
    const { timelineMonths } = await import('./timeline.ts');
    const legal = promise('law', '2026-10-03');
    legal.later_dues = [{ due: '2026-12-05', source: 'new-law', changed_by: 'law' }];
    const plan: Promise170 = {
      ...promise('plan', '2026-12'),
      kind: 'plan',
      later_dues: [{ due: '2027-01', source: 'new-plan', changed_by: 'promiser' }],
    };
    expect(timelineMonths([plan, legal], [])).toEqual([
      { month: '2026-12', promises: [legal, plan], meetings: [] },
    ]);
  });
});

it.each([
  ['2026-10-15', 'October 15, 2026'],
  ['2026-12', 'December 2026'],
])('shows %s at its original precision', async (due, label) => {
  const { dueText } = await import('./timeline.ts');
  expect(dueText(due)).toBe(label);
});
