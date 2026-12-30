import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PATHS, REPO_ROOT } from '../paths.ts';
import { readTimeline } from '../timeline/read.ts';
import { vermontDate } from '../timeline/timeline.ts';
import { checkTimeline } from './act170-timeline.ts';
import { validateAgainst } from './schemas.ts';

const expected = [
  ['facilitation-grant', '2026-08-02', 'legislature', 'aoe', 'law', 'none-found'],
  ['hire-facilitators', '2026-09-01', 'legislature', 'vtlc', 'law', 'done'],
  ['name-members', '2026-09-15', 'legislature', 'districts', 'law', 'none-found'],
  ['good-faith-standard', '2026-09', 'facilitator', 'facilitator', 'plan', 'done'],
  ['form-groups', '2026-10-15', 'legislature', 'facilitator', 'law', 'done'],
  ['first-meetings', '2026-10-15', 'legislature', 'merger-groups', 'law', 'partly'],
  ['rubric-to-aoe', '2026-12-09', 'aoe', 'contractor', 'contract', 'none-found'],
  ['plan-organize', '2026-12', 'facilitator', 'merger-groups', 'plan', 'partly'],
  ['met-twice', '2026-12', 'facilitator', 'merger-groups', 'plan', 'partly'],
  ['quality-framework', '2026-12', 'aoe', 'aoe', 'plan', 'none-found'],
  ['updated-data', '2027-01', 'aoe', 'aoe', 'plan', 'none-found'],
  ['report-outline', '2027-01', 'facilitator', 'facilitator', 'plan', 'none-found'],
  ['fiscal-agents', '2027-01', 'facilitator', 'merger-groups', 'plan', 'none-found'],
  ['plan-baseline', '2027-01', 'facilitator', 'merger-groups', 'plan', 'none-found'],
  ['calculator-to-aoe', '2027-01-15', 'aoe', 'contractor', 'contract', 'none-found'],
  ['clerk-report', '2027-01-15', 'legislature', 'secretary-of-state', 'law', 'none-found'],
  ['status-report', '2027-02-01', 'legislature', 'facilitator', 'law', 'none-found'],
  ['board-framework-vote', '2027-02', 'state-board', 'state-board', 'plan', 'none-found'],
  ['staffing-tools-to-aoe', '2027-02-28', 'aoe', 'contractor', 'contract', 'none-found'],
  ['publish-tools', '2027-03', 'aoe', 'aoe', 'plan', 'none-found'],
  ['plan-alternatives', '2027-03', 'facilitator', 'merger-groups', 'plan', 'none-found'],
  ['tool-training', '2027-05-31', 'aoe', 'contractor', 'contract', 'none-found'],
  ['plan-compare', '2027-06', 'facilitator', 'merger-groups', 'plan', 'none-found'],
  ['board-practice-run', '2027-06', 'state-board', 'state-board', 'plan', 'none-found'],
  ['plan-write-report', '2027-08', 'facilitator', 'merger-groups', 'plan', 'none-found'],
  ['final-reports', '2027-09-01', 'legislature', 'merger-groups', 'law', 'none-found'],
  ['secretary-recommendations', '2027-12-01', 'legislature', 'aoe', 'law', 'none-found'],
  ['board-findings', '2027-12-15', 'legislature', 'state-board', 'law', 'none-found'],
  ['final-recommendations-report', '2028-01-01', 'legislature', 'facilitator', 'law', 'none-found'],
  ['cesa-early-advice', '2028-01-01', 'legislature', 'aoe', 'law', 'none-found'],
  ['merger-votes', '2028-03-07', 'legislature', 'voters', 'law', 'none-found'],
  ['results-report', '2028-12-01', 'legislature', 'facilitator', 'law', 'none-found'],
  ['cesa-final-advice', '2028-12-01', 'legislature', 'aoe', 'law', 'none-found'],
  ['small-districts-report', '2029-11-01', 'legislature', 'state-board', 'law', 'none-found'],
] as const;

const december27MinuteCounts: Readonly<Record<number, number>> = Object.freeze({
  1: 2,
  2: 2,
  3: 1,
  4: 1,
  5: 2,
  7: 2,
  8: 1,
  9: 2,
  10: 2,
  11: 2,
  12: 2,
  13: 2,
  14: 0,
  15: 1,
  17: 0,
  18: 2,
  19: 2,
  20: 2,
});

function groupsWithAtLeast(snapshot: Readonly<Record<number, number>>, minimum: number) {
  return Object.keys(snapshot)
    .map(Number)
    .filter((group) => snapshot[group]! >= minimum)
    .sort((a, b) => a - b);
}

function trackerEntries(group: number) {
  const text = readFileSync(join(REPO_ROOT, 'site/src/content/trackers', `${group}.md`), 'utf8');
  return [...text.matchAll(/^- \[(2026-[0-9]{2}-[0-9]{2})\]\((https?:\/\/[^)]+)\)/gm)].map((match) => ({
    group,
    date: match[1]!,
    source_url: match[2]!,
  }));
}

/**
 * The first edition of the timeline, frozen as it was checked on December 28, 2026. The wording and
 * outcome pins below read this copy, because the timeline update job (docs/act170-timeline-update-job.md)
 * changes outcomes, text, evidence and checked dates in the live registry through reviewed pull requests.
 * Checks the job must never break (schema, rules, the 34 duties and their planned dates) read the live file.
 */
const FIRST_EDITION = join(REPO_ROOT, 'tools/src/validate/fixtures/act170-timeline-2026-12-28.yaml');

describe('real Act 170 timeline', () => {
  const doc = readTimeline(PATHS.act170Timeline);
  const first = readTimeline(FIRST_EDITION);
  const liveById = new Map(doc.promises.map((p) => [p.id, p]));
  const byId = new Map(first.promises.map((p) => [p.id, p]));
  const promise = (id: string) => {
    const found = byId.get(id);
    expect(found, `missing promise ${id}`).toBeDefined();
    return found!;
  };
  /** The live card, for fields the update job never changes and citations it only ever adds to. */
  const live = (id: string) => {
    const found = liveById.get(id);
    expect(found, `missing live promise ${id}`).toBeDefined();
    return found!;
  };

  it('passes its schema and cross-reference rules without errors on the actual current day', () => {
    expect(validateAgainst('act170-timeline', doc)).toEqual([]);
    expect(checkTimeline(doc, PATHS.act170Timeline, vermontDate(new Date())).filter((f) => f.severity === 'error')).toEqual([]);
  });

  it('keeps exactly the 34 promised duties with their planned dates, promisers, owners and kinds', () => {
    expect(doc.promises).toHaveLength(34);
    expect(
      expected.map(([id]) => {
        const p = liveById.get(id);
        return p && [p.id, p.due, p.by, p.owner, p.kind];
      }),
    ).toEqual(expected.map((row) => row.slice(0, 5)));
  });

  it('froze a first edition that still passes the schema with its initial outcomes', () => {
    expect(validateAgainst('act170-timeline', first)).toEqual([]);
    expect(first.promises).toHaveLength(34);
    expect(
      expected.map(([id]) => {
        const p = byId.get(id);
        return p && [p.id, p.due, p.by, p.owner, p.kind, p.outcome];
      }),
    ).toEqual(expected.map((row) => [...row]));
  });

  it('pins the evidence limits on the first edition of the not-found cards', () => {
    const grant = promise('facilitation-grant').what_happened ?? '';
    for (const detail of ['September 18 milestone table', 'no public record of the $442,000 grant']) expect(grant).toContain(detail);
    const members = promise('name-members').what_happened ?? '';
    for (const detail of ['September 25 VTLC release', 'no statewide list', 'all 119 districts', 'September 15']) expect(members).toContain(detail);
    for (const text of [grant, members]) expect(text).not.toContain('December 28');
  });

  it('points every local source citation at a file that exists', () => {
    const missing = doc.sources.filter((s) => s.file && !existsSync(join(REPO_ROOT, s.file))).map((s) => s.file);
    expect(missing).toEqual([]);
  });

  it('matches every first-meeting group/date/source_url tuple to its read-only tracker', () => {
    const first = promise('first-meetings');
    expect(first.groups?.map((g) => g.group)).toEqual([5, 7, 8, 9, 10, 12, 15, 19, 20]);
    for (const actual of first.groups ?? []) {
      const logged = trackerEntries(actual.group).at(-1);
      expect(logged, `tracker entry for group ${actual.group}`).toEqual(actual);
      expect(actual.date <= '2026-10-15').toBe(true);
    }
  });

  it('pins public meeting counts to the fixed December 27 minute snapshot', () => {
    expect(groupsWithAtLeast(december27MinuteCounts, 1)).toEqual([
      1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 15, 18, 19, 20,
    ]);
    expect(groupsWithAtLeast(december27MinuteCounts, 2)).toEqual([
      1, 2, 5, 7, 9, 10, 11, 12, 13, 18, 19, 20,
    ]);
    expect(promise('first-meetings').what_happened).toContain('Nine of 18 groups');
    expect(promise('first-meetings').what_happened).toContain('16 of 18 groups');
    expect(promise('met-twice').what_happened).toContain('12 of 18 groups');
    expect(promise('met-twice').what_happened).toContain('1, 2, 5, 7, 9, 10, 11, 12, 13, 18, 19 and 20');
  });

  it('does not rewrite the December 27 snapshot when later minutes arrive', () => {
    const laterCounts = { ...december27MinuteCounts, 14: 1, 17: 2 };
    expect(groupsWithAtLeast(december27MinuteCounts, 1)).toHaveLength(16);
    expect(groupsWithAtLeast(december27MinuteCounts, 2)).toHaveLength(12);
    expect(groupsWithAtLeast(laterCounts, 1)).toHaveLength(18);
    expect(groupsWithAtLeast(laterCounts, 2)).toHaveLength(13);
  });

  it('describes Group 17 December 22 only as a scheduled meeting', () => {
    const text = promise('first-meetings').what_happened ?? '';
    expect(text).toContain("Group 17's first meeting was scheduled for December 22");
    expect(text).toContain("whether the public got proper notice");
  });

  it('pins the reciprocal framework links and required condition (the job never changes these)', () => {
    expect(live('quality-framework').related).toEqual(expect.arrayContaining(['board-framework-vote', 'rubric-to-aoe']));
    expect(live('board-framework-vote').related).toContain('quality-framework');
    expect(live('rubric-to-aoe').related).toContain('quality-framework');
    for (const id of ['secretary-recommendations', 'board-findings', 'merger-votes']) {
      expect(live(id).applies_if).toBe('a group proposes a merger');
    }
  });

  it('starts the Secretary review only after receiving both required documents', () => {
    const text = promise('secretary-recommendations').what_happened ?? '';
    expect(text).toContain('report and proposed articles of agreement');
    expect(text).toContain('must proceed without it');
  });

  it('uses the statutory enrollment measure and date for the small-district report', () => {
    const text = promise('small-districts-report').what_happened ?? '';
    expect(text).toContain('fewer than 750 students');
    expect(text).toContain('average daily membership');
    expect(text).toContain('July 1, 2028');
    expect(text).toContain('had not merged with a neighboring school district by July 1, 2028, under Sec. 13');
  });

  it('uses plain, neutral wording the final read-through flagged', () => {
    const met = promise('met-twice').what_happened ?? '';
    expect(met).not.toContain('Held and scheduled is not the same as met');
    expect(met).toContain('A scheduled meeting has not happened yet');
    const votes = promise('merger-votes').what_happened ?? '';
    expect(votes).toContain('“necessary” or “advisable”');
    expect(votes).toContain('whether to form the new district');
    expect(promise('cesa-final-advice').what_happened).toContain('districts formed by merging');
    expect(promise('small-districts-report').title).not.toMatch(/left out/);
  });

  it('cites the original all-groups December 4 goal and keeps December 11 as evidence (the job only adds citations)', () => {
    const met = live('met-twice');
    expect(met.promised.source).toBe('facilitator-dec-4');
    expect(met.evidence.some((cite) => cite.source === 'facilitator-dec-11')).toBe(true);
  });

  it('links the Kingdom East updates without a local copy (their saved pages carry a site token)', () => {
    for (const id of ['facilitator-dec-4', 'facilitator-dec-11']) {
      const src = doc.sources.find((s) => s.id === id);
      expect(src?.file, id).toBeUndefined();
      expect(src?.url, id).toMatch(/^https:\/\/www\.kingdomeast\.org\/weekly-act-170-facilitation-update-december-/);
    }
  });

  it('uses the verified framework page locators', () => {
    const quality = live('quality-framework');
    expect(quality.promised.where).toBe('Pages 8 and 10');
    expect(quality.evidence.find((cite) => cite.source === 'secretary-dec-16')?.where).toBe('Pages 6–7: continuing framework development');
  });

  it('keeps the second-hand November 30 rubric schedule in the framework narrative', () => {
    const quality = promise('quality-framework');
    expect(quality.what_happened).toContain('November 30');
    expect(quality.what_happened).toContain('second-hand');
    expect(live('quality-framework').evidence.some((cite) => cite.source === 'drm-nov-30')).toBe(true);
  });

  it('explains CESA at first use', () => {
    const text = promise('cesa-early-advice').what_happened ?? '';
    expect(text).toContain('cooperative educational service area');
    expect(text).toContain('shared school services');
  });

  it('accepts the VTLC as a named party without changing the statute citation', () => {
    const hire = live('hire-facilitators');
    expect(hire.promised).toEqual({ source: 'act-170', where: 'Sec. 13(a)' });
    expect(validateAgainst('act170-timeline', { ...doc, promises: [{ ...hire, owner: 'vtlc' }] })).toEqual([]);
  });

  it('keeps the public-records caveat out of contract outcomes', () => {
    for (const contract of doc.promises.filter((p) => p.kind === 'contract')) {
      expect(contract.what_happened ?? '', contract.id).not.toMatch(/due to AOE, not to the public/);
    }
    for (const id of ['calculator-to-aoe', 'staffing-tools-to-aoe', 'tool-training']) {
      expect(promise(id).what_happened, id).toBeNull();
    }
  });

  it('allows a district or supervisory union to handle the money and introduces the term in plain words', () => {
    const fiscal = promise('fiscal-agents');
    expect(fiscal.title).toContain('a district or supervisory union (a shared office for school districts)');
    expect(fiscal.what_happened).toContain('during January meetings');
    expect(fiscal.what_happened).toContain('The original update was not found.');
  });
});
