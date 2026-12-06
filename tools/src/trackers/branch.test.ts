import { describe, expect, it } from 'vitest';
import { BRANCH_PREFIX, chooseBranch, isAllowedBranch } from './branch.ts';

const pr = (number: number, headRefName: string, updatedAt: string) => ({ number, headRefName, updatedAt });

describe('chooseBranch', () => {
  it('starts a dated branch when no weekly PR is open', () => {
    expect(chooseBranch({ runDate: '2026-12-13', openPrs: [pr(5, 'feat/x', '2026-12-10T00:00:00Z')], remoteBranches: ['main', 'feat/x'] })).toEqual({
      branch: 'trackers/weekly-2026-12-13',
      reusePr: null,
      otherOpenPrs: [],
    });
  });

  it('adds -2, then -3, when the dated branch already exists on the remote', () => {
    const open = { runDate: '2026-12-13', openPrs: [], remoteBranches: ['trackers/weekly-2026-12-13'] };
    expect(chooseBranch(open).branch).toBe('trackers/weekly-2026-12-13-2');
    expect(chooseBranch({ ...open, remoteBranches: [...open.remoteBranches, 'trackers/weekly-2026-12-13-2'] }).branch).toBe('trackers/weekly-2026-12-13-3');
  });

  it('reuses the newest open weekly PR and lists the others', () => {
    const r = chooseBranch({
      runDate: '2026-12-20',
      openPrs: [pr(11, 'trackers/weekly-2026-12-06', '2026-12-07T00:00:00Z'), pr(12, 'trackers/weekly-2026-12-13', '2026-12-14T00:00:00Z'), pr(3, 'feat/other', '2026-12-19T00:00:00Z')],
      remoteBranches: [],
    });
    expect(r).toEqual({ branch: 'trackers/weekly-2026-12-13', reusePr: 12, otherOpenPrs: [11] });
  });
});

describe('isAllowedBranch', () => {
  it('allows only weekly tracker branches', () => {
    expect(BRANCH_PREFIX).toBe('trackers/weekly-');
    expect(isAllowedBranch('trackers/weekly-2026-12-13')).toBe(true);
    expect(isAllowedBranch('main')).toBe(false);
    expect(isAllowedBranch('feat/trackers')).toBe(false);
    expect(isAllowedBranch('')).toBe(false);
  });
});
