import { describe, expect, it } from 'vitest';

// @ts-expect-error the script is plain ESM without types
import { judge } from '../../scripts/a11y-check.mjs';

const v = (page: string, id: string) => ({ page, id, impact: 'serious', help: '', nodes: [] });

describe('a11y-check judge', () => {
  it('passes when every violation is known', () => {
    const r = judge([v('/a/', 'color-contrast')], [{ page: '/a/', rule: 'color-contrast' }]);
    expect(r.fresh).toEqual([]);
    expect(r.stale).toEqual([]);
  });
  it('fails on a new violation', () => {
    expect(judge([v('/a/', 'x')], []).fresh).toHaveLength(1);
  });
  it('fails on a known entry that no longer happens', () => {
    expect(judge([], [{ page: '/a/', rule: 'x' }]).stale).toHaveLength(1);
  });
});
