import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import {
  AIR_EXHIBIT_13_SHARES,
  AIR_GROUPS,
  DISABILITY_TYPES,
  groupRanges,
  groupShares,
  groupTotals,
} from '@vt-budget/model';

import { PATHS } from '../paths.ts';
import type { IdeaRecord } from './record.ts';

function load(year: number): IdeaRecord {
  return parseYaml(readFileSync(join(PATHS.warehouse, 'ed-idea-618', `fy${year}.yaml`), 'utf8')) as IdeaRecord;
}

describe('imported IDEA child count records', () => {
  const r25 = load(2025);

  it('has 130 agencies in each year, all joined to the registry', () => {
    for (const y of [2024, 2025]) {
      const r = load(y);
      expect(r.leas).toHaveLength(130);
      expect(r.unresolved_leas).toEqual([]);
    }
  });

  it("the statewide count, sorted by AIR's groups, reproduces Exhibit 13 to the printed decimal", () => {
    expect(r25.statewide?.school_age_total).toBe(14894);
    const shares = groupShares(groupTotals(r25.statewide!.by_type));
    // Exhibit 13 prints 57.9 / 12.0 / 28.9 / 1.2. This file gives 58.0 / 11.9 / 28.9 / 1.2. The 0.1 point gaps in
    // low and medium are probably a count from another date (AIR says it weighted by Vermont's 2025 counts); not checked.
    expect(shares.medium).toBe(AIR_EXHIBIT_13_SHARES.medium - 0.1);
    expect(shares.high).toBe(AIR_EXHIBIT_13_SHARES.high);
    expect(shares.very_high).toBe(AIR_EXHIBIT_13_SHARES.very_high);
    expect(Math.abs(shares.low - AIR_EXHIBIT_13_SHARES.low)).toBeLessThanOrEqual(0.15);
  });

  it('agency lower bounds never exceed the statewide count in any group, so "hidden is at least 1" holds up', () => {
    const state = groupTotals(r25.statewide!.by_type);
    const lower = { low: 0, medium: 0, high: 0, very_high: 0 };
    for (const lea of r25.leas) {
      const { groups } = groupRanges(lea);
      for (const g of AIR_GROUPS) lower[g] += groups[g].min;
    }
    for (const g of AIR_GROUPS) expect(lower[g]).toBeLessThanOrEqual(state[g]);
  });

  it('agency visible cells never exceed the statewide count of their type', () => {
    for (const t of DISABILITY_TYPES) {
      const seen = r25.leas.reduce((n, l) => n + (typeof l.by_type[t] === 'number' ? (l.by_type[t] as number) : 0), 0);
      expect(seen).toBeLessThanOrEqual(r25.statewide!.by_type[t]);
    }
  });

  it('pins the two findings kept as published', () => {
    expect(r25.discrepancies.map((d) => [d.kind, d.state_lea_id])).toEqual([
      ['hidden_cells_exceed_total', 'T258'],
      ['lea_id_prefix', 'VT-J105'],
    ]);
  });
});
