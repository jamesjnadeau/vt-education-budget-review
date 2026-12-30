import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { checkSummary, districtRows, groupRows, suRows } from './combiner-groups.ts';
import { leftOutLine } from './combiner-result.ts';
import type { CombinerShareState } from './combiner-share.ts';
import { admScale, NOT_LISTED_REASON, planCombiner, type CombinerData } from './combiner-view.ts';

const file = fileURLToPath(new URL('../generated/combiner.json', import.meta.url));
const SKIP = 'site/src/generated/combiner.json is missing: run `npm run build:data` to pin the default-mode outputs';
const load = (ctx: { skip: (message: string) => never }): CombinerData => {
  if (!existsSync(file)) ctx.skip(SKIP);
  return JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
};

/**
 * The lower-limit work adds these four keys to rows, summaries and plans. With
 * the switch off they must hold default values (each task that adds one
 * asserts that in its own tests), and every other field must stay byte-equal.
 * So the pin hashes a projection of today's fields: today none of these keys
 * exist, so the projection is the identity and the hashes below are of the
 * raw outputs.
 */
const NEW_KEYS = new Set(['lower', 'lowerLimit', 'canUseLower', 'lowerLimitPicks']);

/** A deep copy (JSON round trip) with every key in NEW_KEYS removed at any depth. */
const withoutNewKeys = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value), function (this: unknown, key: string, v: unknown) {
    return NEW_KEYS.has(key) ? undefined : v;
  });

const sha = (value: unknown): string => createHash('sha256').update(JSON.stringify(withoutNewKeys(value))).digest('hex');

const stateFor = (data: CombinerData, districts: string[]): CombinerShareState => ({
  year: data.fiscal_year,
  districts,
  factor: '1',
  act84: '0',
  density: '60',
  statePlaced: '0',
  poverty: '0',
  el: '0',
  school: '',
  enrollment: '',
  schoolIn: '',
  avg: '19500',
  povertyEstimate: false,
  elEstimate: false,
});

const membersOfGroup = (data: CombinerData, number: number): string[] => {
  const g = data.groupings.find((x) => x.number === number);
  if (!g) throw new Error(`Group ${number} is not in the data`);
  return g.members;
};

/**
 * Characterization: the combiner's pure view logic with no mode argument,
 * hashed (sha256 of JSON.stringify) on the real data. Every case also asserts
 * a few numbers a reader can check, so a failure says what moved before the
 * hash says that something did. If the data is rebuilt on purpose, re-derive
 * both. Later work adds a mode parameter that defaults to 'published'; these
 * outputs must not change.
 */
describe('the combiner’s default-mode outputs, pinned', () => {
  it('withoutNewKeys drops exactly the four lower-limit keys at any depth', () => {
    const input = {
      keep: 1,
      lower: 5,
      rows: [{ name: 'a', lowerLimit: true, canUseLower: false, nested: { lowerLimitPicks: [1], other: 'x' } }, 7],
      deep: { list: [[{ lower: 0, kept: null }]] },
    };
    expect(withoutNewKeys(input)).toEqual({
      keep: 1,
      rows: [{ name: 'a', nested: { other: 'x' } }, 7],
      deep: { list: [[{ kept: null }]] },
    });
    expect(input.lower).toBe(5);
    expect(sha({ a: 1, lower: 2 })).toBe(sha({ a: 1 }));
  });

  it('groupRows', (ctx) => {
    const rows = groupRows(load(ctx));
    expect(rows).toHaveLength(18);
    expect(rows[0]!.number).toBe(1);
    expect(sha(rows)).toBe('cc761cbbb56a7522b7b6c79bff56fd91717d423dda49378c4d0db52059dd8c0e');
  });

  it('suRows with no search', (ctx) => {
    // Was a67574359b67638113ed71624601f4dd583afbf9646c8ba4e3e5230ae39d428d (P1): each union now lists only
    // its listed districts (11 not listed, Q28/Q32), 120 in all, every one ready.
    const rows = suRows(load(ctx), '');
    expect(rows).toHaveLength(52);
    expect(rows.reduce((n, r) => n + r.total, 0)).toBe(120);
    expect(rows.every((r) => r.ready === r.total)).toBe(true);
    expect(rows.find((r) => r.slug === 'su/essex-north')?.total).toBe(2);
    expect(sha(rows)).toBe('5f9374eeec19dc60f9e4c18706eeebaaefb9096d640dc6861d93c950d2b4e195');
  });

  it('districtRows, blocked districts hidden', (ctx) => {
    const rows = districtRows(load(ctx), { query: '', showBlocked: false });
    expect(rows).toHaveLength(120);
    expect(sha(rows)).toBe('c041f1e055fac583961e132eb9f77dfd2b06c687cbd75d5d8fd8cf9be3ecc4ad');
  });

  it('districtRows, blocked districts shown', (ctx) => {
    // Was 131 rows, db8a5a7cb9caa35a6c2bb38ab19ac03af4b361c236d6aedbafcdb08da5c44c1c (P1). The 11 not listed
    // (Q28/Q32) were the only blocked rows, so the list is now the hidden one, hash and all.
    const data = load(ctx);
    const rows = districtRows(data, { query: '', showBlocked: true });
    expect(rows).toHaveLength(120);
    expect(rows).toEqual(districtRows(data, { query: '', showBlocked: false }));
    expect(sha(rows)).toBe('c041f1e055fac583961e132eb9f77dfd2b06c687cbd75d5d8fd8cf9be3ecc4ad');
  });

  /**
   * P2 (11 not listed, Q28/Q32) moves two things in a summary or plan: a not-listed pick's left-out
   * reason (Somerset's was the no-spending sentence) and the engine's town lists (a not-listed district
   * is left out of every town). Put both back and the P1 hash must come back: nothing else moved.
   */
  const undoP2 = (value: unknown, data: CombinerData): unknown => {
    const copy = JSON.parse(JSON.stringify(value)) as {
      leftOut?: { slug: string; reason: string }[];
      options?: { town_districts?: Record<string, string[]> };
    };
    for (const l of copy.leftOut ?? []) if (l.slug === 'town/somerset') l.reason = 'The State has no education spending figure for it.';
    if (copy.options?.town_districts) {
      copy.options.town_districts = Object.fromEntries(Object.entries(data.towns).map(([slug, t]) => [slug, t.districts]));
    }
    return copy;
  };

  /**
   * Plan 2026-12-19-combiner-rate-today P2 moves a plan's members and its pooled entries: each member gains AOE's
   * published amounts (`published_weights`) and its poverty and EL counts (were null), and the pooled poverty and
   * EL entries are no longer read when every pick has AOE's amounts (the boxes are hidden; were the state's typed 0).
   * Put those back and the hash from before P2 must come back: nothing else moved.
   */
  const undoAoe = (value: unknown): unknown => {
    const copy = JSON.parse(JSON.stringify(value)) as {
      members?: { membership: Record<string, unknown> }[];
      options?: { pooled_inputs?: Record<string, number | null> };
    };
    for (const m of copy.members ?? []) {
      delete m.membership['published_weights'];
      m.membership['poverty_185_fpl'] = null;
      m.membership['english_learners'] = null;
    }
    if (copy.options?.pooled_inputs) {
      copy.options.pooled_inputs['poverty_185_fpl'] = 0;
      copy.options.pooled_inputs['english_learners'] = 0;
    }
    return copy;
  };

  /**
   * data/underhill-town-cla gives town/underhill-town its CLA (0.8416) from the Tax table's "Underhill" row.
   * This moves each member's towns entry for underhill-town: cla null→0.8416, cla_source changes.
   * Put those back and the pre-fix hash must come back.
   */
  const undoUnderhill = (value: unknown): unknown => {
    const copy = JSON.parse(JSON.stringify(value)) as {
      members?: { towns?: { town: string; cla: number | null; cla_source: string }[] }[];
    };
    for (const m of copy.members ?? []) {
      for (const t of m.towns ?? []) {
        if (t.town === 'town/underhill-town') {
          t.cla = null;
          t.cla_source = 'no common level of appraisal on file';
        }
      }
    }
    return copy;
  };

  /** Each pick list with the numbers a reader can check: ready, left out, towns, what the plan does. */
  const lists: {
    name: string;
    pick: (data: CombinerData) => string[];
    ready: number;
    leftOut: number;
    towns: number;
    plan: string;
    summaryHash: string;
    planHash: string;
    /** The P1 hashes, where P2 moved them (see undoP2). */
    p1SummaryHash?: string;
    p1PlanHash?: string;
    /** The plan hash before AOE's weighted amounts (plan 2026-12-19-combiner-rate-today P2; see undoAoe). */
    preAoePlanHash?: string;
    /** The plan hash before data/underhill-town-cla gave underhill-town its CLA (see undoUnderhill). */
    underhillPlanHash?: string;
  }[] = [
    // Plan was d5b852cf… (P1): town_districts dropped the not-listed districts. Then 40c89d01… until
    // plan 2026-12-19-combiner-rate-today P2 (AOE weighted amounts, this plan; see undoAoe). Then
    // 5a76123e… until data/underhill-town-cla gave underhill-town its CLA (see undoUnderhill).
    { name: 'Group 13', pick: (d) => membersOfGroup(d, 13), ready: 3, leftOut: 0, towns: 16, plan: 'ready', summaryHash: 'a8709d24bc9d897c74b4e7621e27c103ee205f1562aac3074919523e4a41544a', planHash: '66abd23c85ca54fe0f840306de581cb22d393073c3cd75f38f70a1986e49172f', preAoePlanHash: '40c89d0119b2423eaaad0ac6f941be2413b4f526c8413ad82770885a5080edfc', p1PlanHash: 'd5b852cfba1c3004de233139b08d67b445f5c9893455ea064dac556b6ec8d665', underhillPlanHash: '5a76123e8a6d6fe7a642b03979ac4664dbb876b6f64a05ad504fdd9ee6729a15' },
    // Summary was cfa0b648… and plan 6eb3c44a… (P1): Somerset's reason, and town_districts. Then plan 5844b520…
    // until plan 2026-12-19-combiner-rate-today P2 (AOE weighted amounts, this plan; see undoAoe).
    { name: 'Group 3', pick: (d) => membersOfGroup(d, 3), ready: 12, leftOut: 1, towns: 24, plan: 'ready', summaryHash: 'faa5b3200b04c07a442a2a4ec716ef3ea34eb010440a0b0c59a00ceaebc01c64', planHash: '8087c7edebdfaa28c1cd7167448a043c2bdc7b50975d1f89abf941f6292c3112', preAoePlanHash: '5844b520cd77936428d8ed3f6b76c719352e7704dc4726e08fdc5803de314a88', p1SummaryHash: 'cfa0b6486d710dabe9c0bcdd5734d1c6a8a05eccffaeb8c6ce3cb3dcea4d6751', p1PlanHash: '6eb3c44a90ba393567e2f6a6d6434f2a8789f2287d1586577a1e0c7840df3571' },
    { name: 'one unknown slug', pick: () => ['ud/not-a-district'], ready: 0, leftOut: 1, towns: 0, plan: 'too_few', summaryHash: 'c1acdc0ddd090af2a578f22fbd4580acca973d873a5d9098d4e70591a528e3f1', planHash: '4f0bf4497748b4bfec599085a336b85a59fb602844b24eb3ebb70d816d0067c1' },
  ];

  for (const list of lists) {
    it(`checkSummary for ${list.name}`, (ctx) => {
      const data = load(ctx);
      const summary = checkSummary(list.pick(data), data);
      expect(summary.ready).toHaveLength(list.ready);
      expect(summary.leftOut).toHaveLength(list.leftOut);
      expect(summary.towns).toBe(list.towns);
      if (list.name === 'Group 3') {
        expect(summary.leftOut).toEqual([{ slug: 'town/somerset', name: 'Somerset', reason: NOT_LISTED_REASON }]);
      }
      expect(sha(summary)).toBe(list.summaryHash);
      if (list.p1SummaryHash) expect(sha(undoP2(summary, data))).toBe(list.p1SummaryHash);
    });

    it(`planCombiner for ${list.name}`, (ctx) => {
      const data = load(ctx);
      const plan = planCombiner(stateFor(data, list.pick(data)), data);
      expect(plan.kind).toBe(list.plan);
      if (plan.kind === 'input') throw new Error('the plan should have no input problems');
      expect(plan.leftOut).toHaveLength(list.leftOut);
      if (plan.kind === 'ready') {
        expect(plan.options.town_districts['town/fairfield']).toEqual(['ud/maple-run-57']);
        expect(plan.options.town_districts['town/norwich']).toEqual(['town/norwich']);
        // Every member carries AOE's amounts and counts; the hidden boxes' entries are not read (P2 of the rate-today plan).
        expect(plan.members.every((m) => m.membership.published_weights && m.membership.poverty_185_fpl !== null && m.membership.english_learners !== null)).toBe(true);
        expect(plan.options.pooled_inputs).toEqual({ state_placed_fte: 0, poverty_185_fpl: null, english_learners: null });
      }
      expect(sha(plan)).toBe(list.planHash);
      if (list.underhillPlanHash) expect(sha(undoUnderhill(plan))).toBe(list.underhillPlanHash);
      if (list.preAoePlanHash) expect(sha(undoAoe(undoUnderhill(plan)))).toBe(list.preAoePlanHash);
      if (list.p1PlanHash) expect(sha(undoP2(undoAoe(undoUnderhill(plan)), data))).toBe(list.p1PlanHash);
    });
  }

  it('leftOutLine for Group 3 pressed, with and without rates', (ctx) => {
    const data = load(ctx);
    const picks = membersOfGroup(data, 3);
    const pressed = { kind: 'group', number: 3 } as const;
    const shown = leftOutLine(picks, data, pressed, true);
    const hidden = leftOutLine(picks, data, pressed, false);
    expect(shown).toBe('These rates are for the 12 districts that can be combined, not all 13 in Group 3.');
    expect(hidden).toBe('Only the 12 districts that can be combined are used here, not all 13 in Group 3.');
    expect(sha({ shown, hidden })).toBe('6ec164f665bc87b921482cedae3c62dc610d59d65a789f1f5a8ed6d0423e9247');
  });

  const scales = [
    { name: 'Group 13', number: 13, students: 8382.85, hash: 'ffafd7d4a747eb36cd3ef24ca3d3649e6533cc02cff0a6d7945fec247f43ae8b' },
    { name: 'Group 3', number: 3, students: 3262.21, hash: '172bf8c210e71e96299f7dd53c8d4da0fdd3c57c414ab05a288233d6224f267a' },
  ];
  for (const s of scales) {
    it(`admScale for ${s.name}`, (ctx) => {
      const data = load(ctx);
      const scale = admScale(membersOfGroup(data, s.number), data);
      expect(scale).toMatchObject({ year: 2026, complete: true });
      expect(scale!.students).toBeCloseTo(s.students, 2);
      expect(sha(scale)).toBe(s.hash);
    });
  }
});
