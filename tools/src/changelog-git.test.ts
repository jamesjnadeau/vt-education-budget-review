import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { CHANGELOG_TAGS } from './changelog.ts';
import { historyProblem, loadChangelog, MIN_FIRST_PARENT_COMMITS } from './changelog-git.ts';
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
  it('accepts a full history at or above the floor', () => {
    expect(historyProblem({ firstParentCount: MIN_FIRST_PARENT_COMMITS, shallow: false })).toBeNull();
    expect(historyProblem({ firstParentCount: 302, shallow: false })).toBeNull();
  });

  it('rejects a history shorter than the floor', () => {
    expect(historyProblem({ firstParentCount: MIN_FIRST_PARENT_COMMITS - 1, shallow: false })).toEqual(expect.any(String));
  });

  it('rejects a shallow clone however long it looks', () => {
    expect(historyProblem({ firstParentCount: 500, shallow: true })).toEqual(expect.any(String));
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
});
