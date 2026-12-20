/**
 * The direction of a lower-limit rate, on the real data.
 *
 * The engine's caveat says that the real counts are higher than the lower limits,
 * so the real rates are probably "lower, or the same". This puts that sentence on
 * trial: for each of the 30 districts that run on lower limits, pool it with one
 * district that has no hidden counts, then pool it again with 5 more students in
 * every hidden band (the estimates kept). More students must never raise the
 * rate; every pooled rate stays labelled `estimated`, even one at the rate floor.
 *
 * Runs on the frozen FY2026 copy of the switch's inputs (`fixtures/combiner-lower-limit.fixture.json`,
 * cut from combiner.json at origin/main 9eb803e: the 30 `lower_limit_ok` districts, Alburgh, the
 * members of groups 13 and 17, their towns and SUs, and groupings 13 and 17; see
 * `fixtures/combiner-lower-limit-fixture.ts`), because the real data no longer needs the switch.
 */

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { mergeParameterSets, runCombiner, type CombinerMember, type CombinerResult } from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import { toMember, townDistricts, type CombinerData, type CombinerDistrict } from './combiner-view.ts';
import { LOWER_LIMIT_FIXTURE, loadLowerLimitFixture } from './fixtures/combiner-lower-limit-fixture.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PARAMETER_DIR = join(HERE, '..', '..', '..', 'model', 'parameters');
const FY2026_FILE = join(PARAMETER_DIR, 'fy2026.yaml');
const FOUNDATION_FILE = join(PARAMETER_DIR, 'fy2030-foundation.yaml');
const FILES = [LOWER_LIMIT_FIXTURE, FY2026_FILE, FOUNDATION_FILE];
const SKIP = 'a model/parameters file is missing: the direction of the lower-limit rates cannot be tested';

const PARTNER = 'town/alburgh';
const EQUAL_ONE = 'ud/north-country-union-high';
const EXTRA_STUDENTS = 5;
/** Below this a change in a rate per $100 is float noise (the engine's own cut-off). */
const NO_CHANGE = 1e-9;

type Row = {
  slug: string;
  before: number;
  after: number;
  statusBefore: string;
  statusAfter: string;
  hidden: number;
  limits: number;
  limitsAfter: number;
};

type Computed = {
  data: CombinerData;
  partner: CombinerDistrict;
  rows: Row[];
  partnerAlone: CombinerResult;
  line: string;
};

let memo: Computed | null = null;

/** The members with `EXTRA_STUDENTS` added to every band that carries a lower-limit estimate. */
function withExtra(member: CombinerMember): CombinerMember {
  return {
    ...member,
    membership: {
      ...member.membership,
      adm_years: member.membership.adm_years.map((y) => {
        const next = { ...y } as Record<string, unknown>;
        for (const band of Object.keys(y.estimates ?? {})) next[band] = (y as unknown as Record<string, number>)[band]! + EXTRA_STUDENTS;
        return next as unknown as typeof y;
      }),
    },
  };
}

function compute(): Computed {
  if (memo) return memo;
  const parameters = mergeParameterSets(loadParameterFile(FY2026_FILE), loadParameterFile(FOUNDATION_FILE));
  const data = loadLowerLimitFixture();
  const options = {
    consolidation_factor: 1,
    pooled_act84_decrease: 0,
    pooled_persons_per_square_mile: 60,
    statewide_average_per_pupil: 19500,
    pooled_inputs: { state_placed_fte: 0, poverty_185_fpl: 0, english_learners: 0 },
    town_districts: townDistricts(data),
  };

  // The partner: the first district (sorted slug) nothing blocks, whose towns each have a CLA and one district.
  const partnerSlug = Object.keys(data.districts)
    .sort()
    .find((slug) => {
      const d = data.districts[slug]!;
      return (
        d.blockers.length === 0 &&
        d.towns.length > 0 &&
        d.towns.every((t) => data.towns[t]?.cla != null && data.towns[t]!.districts.length === 1)
      );
    });
  expect(partnerSlug, 'the partner district (a data change moves it)').toBe(PARTNER);
  const partner = data.districts[partnerSlug!]!;

  const partnerAlone = runCombiner(parameters, [toMember(partner, data, null, 'published')], options);

  const rows: Row[] = [];
  const lowerOk = Object.keys(data.districts)
    .sort()
    .filter((slug) => data.districts[slug]!.lower_limit_ok === true);
  for (const slug of lowerOk) {
    const d = data.districts[slug]!;
    const member = toMember(d, data, null, 'lower_limits');
    const base = runCombiner(parameters, [toMember(partner, data, null, 'published'), member], options);
    const more = runCombiner(parameters, [toMember(partner, data, null, 'published'), withExtra(member)], options);
    const a = base.townTrees[0]?.pooled.billedRate;
    const b = more.townTrees[0]?.pooled.billedRate;
    if (a?.value == null || b?.value == null) throw new Error(`${slug}: no pooled rate for the first town (${a?.status}, ${b?.status})`);

    // The hidden counts in the window: the latest two years of the pool that carry an estimate.
    const years = [...new Set([partner, d].flatMap((x) => (x.adm_years ?? []).filter((y) => y.year <= data.fiscal_year).map((y) => y.year)))].sort((x, y) => x - y);
    const window = new Set(years.slice(-2));
    const hidden = member.membership.adm_years
      .filter((y) => window.has(y.fiscal_year))
      .reduce((n, y) => n + Object.keys(y.estimates ?? {}).length, 0);

    rows.push({
      slug,
      before: a.value,
      after: b.value,
      statusBefore: a.status,
      statusAfter: b.status,
      hidden,
      limits: base.lowerLimits.length,
      limitsAfter: more.lowerLimits.length,
    });
  }

  const lower = rows.filter((r) => r.after < r.before - NO_CHANGE).length;
  const equal = rows.filter((r) => Math.abs(r.after - r.before) <= NO_CHANGE).length;
  const higher = rows.filter((r) => r.after > r.before + NO_CHANGE).length;
  const line = `lower-limit direction on the real data: ${rows.length} districts with partner ${PARTNER}: ${lower} lower, ${equal} equal, ${higher} higher`;
  memo = { data, partner, rows, partnerAlone, line };
  return memo;
}

describe('the direction of the lower-limit rates, on the frozen FY2026 inputs', () => {
  const load = (ctx: { skip: (message: string) => never }): Computed => {
    if (!FILES.every((f) => existsSync(f))) ctx.skip(SKIP);
    return compute();
  };

  it('has 30 districts that run on lower limits, and the partner is Alburgh', (ctx) => {
    const { rows, partner } = load(ctx);
    expect(partner.entity).toBe(PARTNER);
    expect(rows).toHaveLength(30);
  });

  it('5 more students in every hidden band never raise the pooled rate; 29 fall, only the one at the rate floor stays', (ctx) => {
    const { rows } = load(ctx);
    const higher = rows.filter((r) => r.after > r.before + NO_CHANGE).map((r) => r.slug);
    expect(higher).toEqual([]);
    const equal = rows.filter((r) => Math.abs(r.after - r.before) <= NO_CHANGE).map((r) => r.slug);
    const lower = rows.filter((r) => r.after < r.before - NO_CHANGE);
    expect(equal).toEqual([EQUAL_ONE]);
    expect(lower).toHaveLength(29);
  });

  it('every pooled rate is labelled estimated, with and without the extra students, the one at the rate floor too', (ctx) => {
    const { rows } = load(ctx);
    expect(rows.filter((r) => r.statusBefore !== 'estimated').map((r) => `${r.slug}: ${r.statusBefore}`)).toEqual([]);
    expect(rows.filter((r) => r.statusAfter !== 'estimated').map((r) => `${r.slug}: ${r.statusAfter}`)).toEqual([]);
  });

  it('lists one lower-limit count for each hidden count in the window', (ctx) => {
    const { rows } = load(ctx);
    for (const r of rows) {
      expect(r.hidden, r.slug).toBeGreaterThan(0);
      expect(r.limits, r.slug).toBe(r.hidden);
      expect(r.limitsAfter, r.slug).toBe(r.hidden);
    }
  });

  it('the partner alone in the published mode is ok, with no lower limits', (ctx) => {
    const { partnerAlone } = load(ctx);
    const rate = partnerAlone.townTrees[0]?.pooled.billedRate;
    expect(rate?.status).toBe('ok');
    expect(partnerAlone.lowerLimits).toEqual([]);
  });
});
