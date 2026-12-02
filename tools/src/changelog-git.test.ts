import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { CHANGELOG_TAGS } from './changelog.ts';
import { historyProblem, loadChangelog } from './changelog-git.ts';
import { REPO_ROOT } from './paths.ts';

function isShallow(): boolean {
  try {
    return execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim() === 'true';
  } catch {
    return true; // no git repository at all: treat as unable to read history
  }
}
const shallow = isShallow();

describe('historyProblem', () => {
  it('accepts a full history that reaches the first commit', () => {
    expect(historyProblem({ reachesRoot: true, shallow: false })).toBeNull();
  });

  it('rejects a history that does not reach the first commit', () => {
    expect(historyProblem({ reachesRoot: false, shallow: false })).toEqual(expect.any(String));
  });

  it('rejects a shallow clone', () => {
    expect(historyProblem({ reachesRoot: true, shallow: true })).toEqual(expect.any(String));
  });
});

describe('loadChangelog on this repository', () => {
  it.skipIf(shallow)('finds at least one entry for every tag, with real shas and titles', () => {
    const data = loadChangelog({ strict: false });
    for (const tag of CHANGELOG_TAGS) {
      expect(data.entries.some((e) => e.tags.includes(tag)), tag).toBe(true);
    }
    for (const e of data.entries) {
      expect(e.sha).toMatch(/^[0-9a-f]{40}$/);
      expect(e.title.trim()).not.toBe('');
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(Number.isNaN(Date.parse(data.generated))).toBe(false);
  });

  it.skipIf(shallow)('lists real changes that arrived through untitled merges, under the merged side headline', () => {
    const { entries } = loadChangelog({ strict: false });
    const signoff = entries.find((e) => e.sha.startsWith('5c13fe7'));
    expect(signoff?.title).toBe('FY2026 parameter sign-off');
    expect(signoff?.tags).toContain('Numbers');
    const news = entries.find((e) => e.sha.startsWith('ed3b07b'));
    expect(news?.pr).toBe(65);
  });

  it.skipIf(shallow)('uses only the first line of a commit message, and no title is longer than 140 characters', () => {
    const { entries } = loadChangelog({ strict: false });
    const long = entries.find((e) => e.sha.startsWith('6467e11'));
    expect(long?.title).toBe('add per-year statewide average input with autofill; fix Example mode');
    for (const e of entries) expect(e.title.length, e.sha).toBeLessThanOrEqual(140);
  });
});
