import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { checkSummary, districtRows, groupRows, suRows } from './combiner-groups.ts';
import { leftOutLine } from './combiner-result.ts';
import type { CombinerShareState } from './combiner-share.ts';
import { admScale, planCombiner, type CombinerData } from './combiner-view.ts';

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
    expect(rows[0]!.number).toBe(17);
    expect(sha(rows)).toBe('cf5599e3123f817183aad1e30a892bb8109bacce3026dfa168ac0d19519a950a');
  });

  it('suRows with no search', (ctx) => {
    const rows = suRows(load(ctx), '');
    expect(rows).toHaveLength(52);
    expect(sha(rows)).toBe('c3ded83c892168ab1c78acd25cb11796ddae94d9b401b2e28e5d9632fa380a1a');
  });

  it('districtRows, blocked districts hidden', (ctx) => {
    const rows = districtRows(load(ctx), { query: '', showBlocked: false });
    expect(rows).toHaveLength(53);
    expect(sha(rows)).toBe('19942ed5614be09e303b7a4019f3e5c8ba1d05c8b2248a469b37a0d446ece032');
  });

  it('districtRows, blocked districts shown', (ctx) => {
    const rows = districtRows(load(ctx), { query: '', showBlocked: true });
    expect(rows).toHaveLength(131);
    expect(sha(rows)).toBe('de1c05b8de2eda69e1d414f558d1291d420b9a13753ee3b11cb197082ce9f7fd');
  });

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
  }[] = [
    { name: 'Group 13', pick: (d) => membersOfGroup(d, 13), ready: 1, leftOut: 2, towns: 6, plan: 'too_few', summaryHash: '554bb6c2b8d8c1782f81adc6ede923fbc319af95d9f66b163552293b916d175b', planHash: 'f6430344816238cedab778f91449eb3cd467b64546dc00d0d1865f5e622464c8' },
    { name: 'Group 3', pick: (d) => membersOfGroup(d, 3), ready: 2, leftOut: 11, towns: 3, plan: 'ready', summaryHash: '8dedf8cbbde2e909745e2212ae0e014ccf2e2a6e992fd41328ef5d0954c7e5e2', planHash: 'c01b3dbff8b08af844af03c17e609f1a7091c4f1613fc7afada6411f37506349' },
    { name: 'one unknown slug', pick: () => ['ud/not-a-district'], ready: 0, leftOut: 1, towns: 0, plan: 'too_few', summaryHash: 'c1acdc0ddd090af2a578f22fbd4580acca973d873a5d9098d4e70591a528e3f1', planHash: '4f0bf4497748b4bfec599085a336b85a59fb602844b24eb3ebb70d816d0067c1' },
  ];

  for (const list of lists) {
    it(`checkSummary for ${list.name}`, (ctx) => {
      const data = load(ctx);
      const summary = checkSummary(list.pick(data), data);
      expect(summary.ready).toHaveLength(list.ready);
      expect(summary.leftOut).toHaveLength(list.leftOut);
      expect(summary.towns).toBe(list.towns);
      expect(sha(summary)).toBe(list.summaryHash);
    });

    it(`planCombiner for ${list.name}`, (ctx) => {
      const data = load(ctx);
      const plan = planCombiner(stateFor(data, list.pick(data)), data);
      expect(plan.kind).toBe(list.plan);
      if (plan.kind === 'input') throw new Error('the plan should have no input problems');
      expect(plan.leftOut).toHaveLength(list.leftOut);
      expect(sha(plan)).toBe(list.planHash);
    });
  }

  it('leftOutLine for Group 3 pressed, with and without rates', (ctx) => {
    const data = load(ctx);
    const picks = membersOfGroup(data, 3);
    const pressed = { kind: 'group', number: 3 } as const;
    const shown = leftOutLine(picks, data, pressed, true);
    const hidden = leftOutLine(picks, data, pressed, false);
    expect(shown).toBe('These rates are for the 2 districts that can be combined, not all 13 in Group 3.');
    expect(hidden).toBe('Only the 2 districts that can be combined are used here, not all 13 in Group 3.');
    expect(sha({ shown, hidden })).toBe('6fcdf7b02c372eeea691c3f0c47a99e1867a0f1ae63c26d6f95491de59dc195f');
  });

  const scales = [
    { name: 'Group 13', number: 13, students: 6111.09, hash: '3d3970b89c90683a0a388579c58ccaf5e7095469698c1f4bb9e4defc573787ba' },
    { name: 'Group 3', number: 3, students: 1259.16, hash: 'a062f2f281a73636d741ef71bc7149917a2b9ead26fef9e59dbe7af7e9ecd14a' },
  ];
  for (const s of scales) {
    it(`admScale for ${s.name}`, (ctx) => {
      const data = load(ctx);
      const scale = admScale(membersOfGroup(data, s.number), data);
      expect(scale).toMatchObject({ year: 2026, complete: false });
      expect(scale!.students).toBeCloseTo(s.students, 2);
      expect(sha(scale)).toBe(s.hash);
    });
  }
});
