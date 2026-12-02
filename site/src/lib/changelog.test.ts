import { describe, expect, it } from 'vitest';
import { FALLBACK_REPO_URL } from './suggest-edit.ts';
import { entryHref, groupByMonth, monthLabel } from './changelog.ts';

const REPO = 'https://github.com/example/repo';
const SHA = 'abcdef0123456789abcdef0123456789abcdef01';

describe('entryHref', () => {
  it('links a PR entry to its pull request', () => {
    expect(entryHref({ pr: 99, sha: SHA }, REPO)).toBe(`${REPO}/pull/99`);
  });

  it('links an entry with no PR number to its commit', () => {
    expect(entryHref({ pr: null, sha: SHA }, REPO)).toBe(`${REPO}/commit/${SHA}`);
  });

  it('falls back to the project repository when none is configured', () => {
    expect(entryHref({ pr: 3, sha: SHA }, null)).toBe(`${FALLBACK_REPO_URL}/pull/3`);
  });

  it('ignores a trailing slash on the repository url', () => {
    expect(entryHref({ pr: 3, sha: SHA }, `${REPO}/`)).toBe(`${REPO}/pull/3`);
  });
});

const entry = (date: string) => ({ sha: SHA, date, pr: null, title: date, tags: ['Numbers' as const] });

describe('groupByMonth', () => {
  it('groups by month in order of first appearance, even when dates are out of order', () => {
    const groups = groupByMonth([entry('2026-11-29'), entry('2026-11-02'), entry('2026-10-30'), entry('2026-11-01')]);
    expect(groups.map((g) => g.month)).toEqual(['2026-11', '2026-10']);
    expect(groups[0]?.entries.map((e) => e.date)).toEqual(['2026-11-29', '2026-11-02', '2026-11-01']);
    expect(groups[1]?.entries.map((e) => e.date)).toEqual(['2026-10-30']);
  });

  it('returns no groups for no entries', () => {
    expect(groupByMonth([])).toEqual([]);
  });
});

describe('monthLabel', () => {
  it('spells the month out', () => {
    expect(monthLabel('2026-11')).toBe('November 2026');
    expect(monthLabel('2026-01')).toBe('January 2026');
  });
});
