import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PATHS, REPO_ROOT } from '../paths.ts';
import { readTimeline } from '../timeline/read.ts';
import { checkTimeline } from './act170-timeline.ts';
import { validateAgainst } from './schemas.ts';

const expected = [
  ['facilitation-grant', '2026-08-02', 'legislature', 'aoe', 'law'],
  ['hire-facilitators', '2026-09-01', 'legislature', 'facilitator', 'law'],
  ['name-members', '2026-09-15', 'legislature', 'districts', 'law'],
  ['good-faith-standard', '2026-09', 'facilitator', 'facilitator', 'plan'],
  ['form-groups', '2026-10-15', 'legislature', 'facilitator', 'law'],
  ['first-meetings', '2026-10-15', 'legislature', 'merger-groups', 'law'],
  ['rubric-to-aoe', '2026-12-09', 'aoe', 'contractor', 'contract'],
  ['plan-organize', '2026-12', 'facilitator', 'merger-groups', 'plan'],
  ['met-twice', '2026-12', 'facilitator', 'merger-groups', 'plan'],
  ['quality-framework', '2026-12', 'aoe', 'aoe', 'plan'],
  ['updated-data', '2027-01', 'aoe', 'aoe', 'plan'],
  ['report-outline', '2027-01', 'facilitator', 'facilitator', 'plan'],
  ['fiscal-agents', '2027-01', 'facilitator', 'merger-groups', 'plan'],
  ['plan-baseline', '2027-01', 'facilitator', 'merger-groups', 'plan'],
  ['calculator-to-aoe', '2027-01-15', 'aoe', 'contractor', 'contract'],
  ['clerk-report', '2027-01-15', 'legislature', 'secretary-of-state', 'law'],
  ['status-report', '2027-02-01', 'legislature', 'facilitator', 'law'],
  ['board-framework-vote', '2027-02', 'state-board', 'state-board', 'plan'],
  ['staffing-tools-to-aoe', '2027-02-28', 'aoe', 'contractor', 'contract'],
  ['publish-tools', '2027-03', 'aoe', 'aoe', 'plan'],
  ['plan-alternatives', '2027-03', 'facilitator', 'merger-groups', 'plan'],
  ['tool-training', '2027-05-31', 'aoe', 'contractor', 'contract'],
  ['plan-compare', '2027-06', 'facilitator', 'merger-groups', 'plan'],
  ['board-practice-run', '2027-06', 'state-board', 'state-board', 'plan'],
  ['plan-write-report', '2027-08', 'facilitator', 'merger-groups', 'plan'],
  ['final-reports', '2027-09-01', 'legislature', 'merger-groups', 'law'],
  ['secretary-recommendations', '2027-12-01', 'legislature', 'aoe', 'law'],
  ['board-findings', '2027-12-15', 'legislature', 'state-board', 'law'],
  ['final-recommendations-report', '2028-01-01', 'legislature', 'facilitator', 'law'],
  ['cesa-early-advice', '2028-01-01', 'legislature', 'aoe', 'law'],
  ['merger-votes', '2028-03-07', 'legislature', 'voters', 'law'],
  ['results-report', '2028-12-01', 'legislature', 'facilitator', 'law'],
  ['cesa-final-advice', '2028-12-01', 'legislature', 'aoe', 'law'],
  ['small-districts-report', '2029-11-01', 'legislature', 'state-board', 'law'],
] as const;

describe('real Act 170 timeline', () => {
  const doc = readTimeline(PATHS.act170Timeline);

  it('passes its schema and cross-reference rules without errors', () => {
    expect(validateAgainst('act170-timeline', doc)).toEqual([]);
    expect(checkTimeline(doc, PATHS.act170Timeline, '2026-12-28').filter((f) => f.severity === 'error')).toEqual([]);
  });

  it('contains exactly the 34 promised duties with their planned dates and owners', () => {
    expect(doc.promises).toHaveLength(34);
    const byId = new Map(doc.promises.map((p) => [p.id, p]));
    expect(
      expected.map(([id]) => {
        const p = byId.get(id);
        return p && [p.id, p.due, p.by, p.owner, p.kind];
      }),
    ).toEqual(expected.map((row) => [...row]));
  });

  it('points every local source citation at a file that exists', () => {
    const missing = doc.sources.filter((s) => s.file && !existsSync(join(REPO_ROOT, s.file))).map((s) => s.file);
    expect(missing).toEqual([]);
  });

  it('lists the nine groups with a first meeting by October 15', () => {
    const first = doc.promises.find((p) => p.id === 'first-meetings');
    expect(first?.groups?.map((g) => g.group)).toEqual([5, 7, 8, 9, 10, 12, 15, 19, 20]);
    expect(first?.groups?.every((g) => g.date <= '2026-10-15')).toBe(true);
  });
});
