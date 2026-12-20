import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { blockedCsv, blockerKind, combinerCoverage } from './combiner-coverage.ts';
import type { CombinerData, CombinerDistrict } from './combiner-data.ts';
import { REPO_ROOT } from './paths.ts';

function district(entity: string, blockers: string[], towns: string[] = [entity]): CombinerDistrict {
  return {
    entity,
    label: entity,
    su: null,
    towns,
    adm_years: null,
    spending: blockers.includes('No published education spending.') ? null : 1,
    state_placed_fte: null,
    poverty_185_fpl: null,
    english_learners: null,
    act84_decrease: null,
    schools: [],
    blockers,
    lower_limit_ok: false,
    adm_long_term: null,
    aoe_weights: null,
  };
}

function data(
  districts: CombinerDistrict[],
  towns: Record<string, string[]> = {},
  groupings: CombinerData['groupings'] = [],
  not_listed: CombinerData['not_listed'] = [],
): CombinerData {
  return {
    fiscal_year: 2026,
    not_listed,
    districts: Object.fromEntries(districts.map((d) => [d.entity, d])),
    towns: Object.fromEntries(
      Object.entries(towns).map(([slug, serving]) => [
        slug,
        {
          label: slug,
          cla: null,
          cla_source: null,
          published_homestead_rate: null,
          land_area_sq_mi: null,
          population_2020: null,
          population_2025: null,
          county: null,
          ell_sy25: null,
          frl_sy25: null,
          districts: serving,
        },
      ]),
    ),
    sus: {},
    groupings,
  };
}

describe('combinerCoverage', () => {
  it('names each blocker sentence by kind', () => {
    expect(blockerKind('No published education spending.')).toBe('no_spending');
    expect(blockerKind('Average daily membership for grades 6 through 8 in 2025 is withheld by the state.')).toBe('withheld');
    expect(blockerKind('Average daily membership for prekindergarten in 2026 is not available.')).toBe('unavailable');
    expect(blockerKind('No average daily membership (students counted) is available.')).toBe('no_counts');
    expect(blockerKind('No member towns are listed for it.')).toBe('no_towns');
    expect(blockerKind('Something new.')).toBe('other');
  });

  it('counts a three-district fixture', () => {
    const c = combinerCoverage(
      data([
        district('town/a', []),
        district('town/b', ['Average daily membership for grades 6 through 8 in 2025 is withheld by the state.']),
        district('town/c', ['No published education spending.', 'No average daily membership (students counted) is available.']),
      ]),
    );
    expect(c).toMatchObject({
      districts: 3,
      listed: 3,
      ready: 1,
      blocked: 2,
      by_kinds: { withheld: 1, 'no_counts+no_spending': 1 },
      blocked_slugs: ['town/b', 'town/c'],
      long_term: 0,
      published_weights: 0,
    });
  });

  it('counts listed districts with AOE published weighted amounts', () => {
    const withAmounts = { ...district('town/a', []), aoe_weights: { ltwadm: 1 } } as unknown as CombinerDistrict;
    const hidden = { ...district('town/x', []), aoe_weights: { ltwadm: 1 } } as unknown as CombinerDistrict;
    expect(
      combinerCoverage(data([withAmounts, district('town/b', []), hidden], {}, [], [{ entity: 'town/x', why: 'no_town_government' }])).published_weights,
    ).toBe(1);
  });

  it('counts listed districts with AOE long-term counts', () => {
    const withCounts = { ...district('town/a', []), adm_long_term: { total: 1 } } as unknown as CombinerDistrict;
    expect(combinerCoverage(data([withCounts, district('town/b', [])])).long_term).toBe(1);
  });

  it('counts shared towns and those one study group covers', () => {
    const c = combinerCoverage(
      data(
        [district('town/a', []), district('ud/b', []), district('town/c', []), district('ud/d', [])],
        { 'town/a': ['town/a', 'ud/b'], 'town/c': ['town/c', 'ud/d'], 'town/e': ['ud/b'] },
        [
          { number: 1, name: 'One', members: ['town/a', 'ud/b'] },
          { number: 2, name: 'Two', members: ['town/c'] },
          { number: 3, name: 'Three', members: ['ud/d'] },
        ],
      ),
    );
    expect(c.shared_towns).toBe(2);
    expect(c.shared_towns_one_group).toBe(1);
  });

  it('leaves not-listed districts out of every count but the record count', () => {
    const withCounts = (d: CombinerDistrict) => ({ ...d, adm_long_term: { total: 1 } }) as unknown as CombinerDistrict;
    const c = combinerCoverage(
      data(
        [
          withCounts(district('town/a', [])),
          district('ud/b', []),
          district('town/x', ['No published education spending.']),
          withCounts(district('town/y', ['No published education spending.'])),
        ],
        // town/a is shared only with a not-listed district, so it is no longer shared.
        { 'town/a': ['town/a', 'town/x'], 'town/b': ['ud/b'] },
        [{ number: 1, name: 'One', members: ['town/a', 'town/x'] }],
        [
          { entity: 'town/x', why: 'no_town_government' },
          { entity: 'town/y', why: 'out_of_state' },
        ],
      ),
    );
    expect(c).toMatchObject({ districts: 4, listed: 2, not_listed: 2, ready: 2, blocked: 0, long_term: 1, shared_towns: 0 });
    expect(c.by_kinds).toEqual({});
    expect(c.blocked_slugs).toEqual([]);
    expect(blockedCsv(data([district('town/x', ['No published education spending.'])], {}, [], [{ entity: 'town/x', why: 'interstate' }]))).toBe(
      'slug,label,su,kinds,blockers\n',
    );
  });
});

describe('the real FY2026 combiner build', () => {
  const file = join(REPO_ROOT, 'site', 'src', 'generated', 'combiner.json');
  const SKIP = 'site/src/generated/combiner.json is missing: run `npm run build:data` to test the coverage count';
  const load = (ctx: { skip: (message: string) => never }): CombinerData => {
    if (!existsSync(file)) ctx.skip(SKIP);
    return JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
  };

  it('pins the FY2026 build: 120 listed, all 120 ready, 11 not listed', (ctx) => {
    const c = combinerCoverage(load(ctx));
    // Was (after P1): listed 131, ready 120, blocked 11, by_kinds { no_counts+no_spending: 9, no_spending: 2 },
    // long_term 122, shared towns 44 / 40. P2 stops listing the 11 places with no school budget of their own
    // (Q28, Q32); their records stay, so `districts` is still 131. Fairfield and Norwich each have one listed
    // district now, so two shared towns drop out. Plan 2026-12-19-combiner-rate-today P2 adds
    // published_weights: 120 (every listed district carries AOE's FY2026 weighted amounts); nothing else moved.
    expect(c).toMatchObject({ districts: 131, listed: 120, ready: 120, blocked: 0, not_listed: 11, lower_limit_ok: 0, long_term: 120, published_weights: 120 });
    expect(c.by_kinds).toEqual({});
    expect(c.blocked_slugs).toEqual([]);
    expect(c.shared_towns).toBe(42);
    expect(c.shared_towns_one_group).toBe(40);
  });
});
