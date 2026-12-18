/**
 * The first three wizard steps' pure view logic: which study groups can run and
 * in what order, which supervisory unions and districts the pickers list, and
 * the summary of a picked group. A synthetic fixture covers every rule; the
 * real-data block pins the numbers on the built combiner.json.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { cantRunText, checkSummary, districtRows, groupRows, suRows, type GroupRow } from './combiner-groups.ts';
import { admScale, nameOf, type CombinerData, type CombinerDistrict } from './combiner-view.ts';

const BANDS = ['prekindergarten', 'kindergarten_through_5', 'grades_6_through_8', 'grades_9_through_12'] as const;

/** A ready district whose four bands sum to `count`. */
function ready(slug: string, label: string, su: string | null, towns: string[], count: number): CombinerDistrict {
  const each = count / 4;
  return {
    entity: slug,
    label,
    su,
    towns,
    adm_years: [
      {
        year: 2026,
        bands: Object.fromEntries(BANDS.map((b) => [b, { value: each, source: 'aoe' }])),
      },
    ],
    spending: 1_000_000,
    state_placed_fte: null,
    poverty_185_fpl: null,
    english_learners: null,
    act84_decrease: 0,
    blockers: [],
  };
}

function withheld(slug: string, label: string, su: string | null, towns: string[]): CombinerDistrict {
  return {
    ...ready(slug, label, su, towns, 100),
    adm_years: [
      {
        year: 2026,
        bands: {
          prekindergarten: { value: null, source: 'withheld', range: { low: 0, high: 10 } },
          kindergarten_through_5: { value: 50, source: 'aoe' },
          grades_6_through_8: { value: null, source: 'withheld', range: { low: 0, high: 10 } },
          grades_9_through_12: { value: 50, source: 'aoe' },
        },
      },
    ],
    blockers: [
      'Average daily membership for prekindergarten in 2026 is withheld by the state.',
      'Average daily membership for grades_6_through_8 in 2026 is withheld by the state.',
    ],
  };
}

function noCount(slug: string, label: string, su: string | null, towns: string[]): CombinerDistrict {
  return {
    ...ready(slug, label, su, towns, 100),
    adm_years: null,
    blockers: ['No average daily membership (students counted) is available.'],
  };
}

// Six ready districts (a..f), one with two withheld bands (x), one with no count (y).
const FIXTURE: CombinerData = {
  fiscal_year: 2026,
  districts: {
    'ud/a': ready('ud/a', 'Alpha Unified', 'su/one', ['town/ta'], 200),
    'ud/b': ready('ud/b', 'Bravo Unified', 'su/one', ['town/tb'], 100),
    'ud/c': ready('ud/c', 'Charlie Unified', 'su/two', ['town/tc', 'town/td'], 400),
    'ud/d': ready('ud/d', 'Delta Unified', 'su/two', ['town/te'], 80),
    'ud/e': ready('ud/e', 'Echo Unified', null, ['town/tf'], 60),
    // Shares town/ta with Alpha: a town taxed by two districts counts once.
    'ud/f': ready('ud/f', 'Foxtrot Unified', 'su/one', ['town/tg', 'town/ta'], 40),
    'ud/x': withheld('ud/x', 'Xray Unified', 'su/two', ['town/tx']),
    'ud/y': noCount('ud/y', 'Yankee Unified', null, ['town/ty']),
  },
  towns: {},
  sus: {
    'su/two': { label: 'Zulu Supervisory Union', districts: ['ud/c', 'ud/d', 'ud/x'] },
    'su/one': { label: 'Able Supervisory Union', districts: ['ud/a', 'ud/b', 'ud/f'] },
  },
  // Data order is deliberately not the sorted order: 5, 1, 4, 2, 3.
  groupings: [
    { number: 5, name: 'Five', members: ['ud/a', 'ud/b', 'ud/x', 'ud/y'] }, // 2 of 4 ready
    { number: 1, name: 'One', members: ['ud/d'] }, // 1 of 1 ready: cannot run
    { number: 4, name: 'Four', members: ['ud/c', 'ud/e', 'ud/x', 'ud/y'] }, // 2 of 4 ready
    { number: 2, name: 'Two', members: ['ud/a', 'ud/c', 'ud/x'] }, // 2 of 3 ready
    { number: 3, name: 'Three', members: ['ud/a', 'ud/b', 'ud/c', 'ud/d', 'ud/e', 'ud/x'] }, // 5 of 6 ready
  ],
};

describe('groupRows (synthetic)', () => {
  const rows = groupRows(FIXTURE);
  const byNumber = (n: number) => rows.find((r) => r.number === n)!;

  it('puts groups that can run first, then by ready share high to low, then by number', () => {
    // 3 (5/6), 2 (2/3), then 4 and 5 tie at 2/4 and go by number; 1 (1/1) cannot run, so it is last.
    expect(rows.map((r) => r.number)).toEqual([3, 2, 4, 5, 1]);
  });

  it('counts ready and total, and canRun means two or more ready', () => {
    expect(byNumber(3)).toMatchObject({ total: 6, ready: 5, canRun: true });
    expect(byNumber(5)).toMatchObject({ total: 4, ready: 2, canRun: true });
    expect(byNumber(1)).toMatchObject({ total: 1, ready: 1, canRun: false });
  });

  it('keeps the member slugs in the data order', () => {
    expect(byNumber(4).memberSlugs).toEqual(['ud/c', 'ud/e', 'ud/x', 'ud/y']);
  });

  it('names the first three members and says how many more', () => {
    expect(byNumber(3).names).toBe('Alpha Unified, Bravo Unified, Charlie Unified and 3 more');
    expect(byNumber(2).names).toBe('Alpha Unified, Charlie Unified, Xray Unified');
    expect(byNumber(1).names).toBe('Delta Unified');
  });

  it('names the districts that can be combined first, then the left-out ones, each in member order', () => {
    const data: CombinerData = {
      ...FIXTURE,
      groupings: [
        { number: 7, name: 'Seven', members: ['ud/x', 'ud/a', 'ud/y', 'ud/b', 'ud/c', 'ud/d'] }, // ready: a b c d
        { number: 8, name: 'Eight', members: ['ud/x', 'ud/a', 'ud/y'] }, // ready: a
      ],
    };
    const rows = groupRows(data);
    expect(rows.find((r) => r.number === 7)!.names).toBe('Alpha Unified, Bravo Unified, Charlie Unified and 3 more');
    expect(rows.find((r) => r.number === 8)!.names).toBe('Alpha Unified, Xray Unified, Yankee Unified');
  });

  it('carries the group name', () => {
    expect(byNumber(2).name).toBe('Two');
  });

  it('does not count a member the data does not know as ready', () => {
    const data: CombinerData = {
      ...FIXTURE,
      groupings: [{ number: 9, name: 'Nine', members: ['ud/a', 'ud/b', 'ud/ghost'] }],
    };
    expect(groupRows(data)[0]).toMatchObject({ total: 3, ready: 2, canRun: true });
  });

  it('is empty when the data has no groups', () => {
    expect(groupRows({ ...FIXTURE, groupings: [] })).toEqual([]);
  });
});

describe('cantRunText', () => {
  const row = (ready: number, total: number): GroupRow => ({
    number: 1,
    name: 'Group 1',
    total,
    ready,
    canRun: ready >= 2,
    names: '',
    memberSlugs: [],
  });

  it('says nothing for a group that can run', () => {
    expect(cantRunText(row(2, 2))).toBeNull();
    expect(cantRunText(row(7, 9))).toBeNull();
  });

  it('says why a group cannot run, with how many it has, in words for none and one', () => {
    expect(cantRunText(row(0, 3))).toBe('Needs two or more districts that can be combined. This group has none.');
    expect(cantRunText(row(1, 1))).toBe('Needs two or more districts that can be combined. This group has one.');
  });

  it('follows canRun, not the count alone', () => {
    expect(cantRunText({ ...row(3, 3), canRun: false })).toBe('Needs two or more districts that can be combined. This group has 3.');
  });
});

describe('suRows (synthetic)', () => {
  it('lists the supervisory unions by name, with how many of their districts are ready', () => {
    expect(suRows(FIXTURE, '')).toEqual([
      { slug: 'su/one', name: 'Able Supervisory Union', districts: ['ud/a', 'ud/b', 'ud/f'], total: 3, ready: 3 },
      { slug: 'su/two', name: 'Zulu Supervisory Union', districts: ['ud/c', 'ud/d', 'ud/x'], total: 3, ready: 2 },
    ]);
  });

  it('filters on the name, ignoring case and spaces at the ends', () => {
    expect(suRows(FIXTURE, '  zULU ').map((r) => r.slug)).toEqual(['su/two']);
    expect(suRows(FIXTURE, 'nothing like it')).toEqual([]);
  });
});

describe('districtRows (synthetic)', () => {
  it('hides the districts that cannot be combined unless showBlocked is on', () => {
    const hidden = districtRows(FIXTURE, { query: '', showBlocked: false });
    expect(hidden.map((r) => r.slug)).toEqual(['ud/a', 'ud/b', 'ud/c', 'ud/d', 'ud/e', 'ud/f']);
    expect(hidden.every((r) => r.ready && r.reason === null)).toBe(true);

    const all = districtRows(FIXTURE, { query: '', showBlocked: true });
    expect(all.map((r) => r.slug)).toEqual(['ud/a', 'ud/b', 'ud/c', 'ud/d', 'ud/e', 'ud/f', 'ud/x', 'ud/y']);
  });

  it('gives a blocked district its reason and no reason to a ready one', () => {
    const all = districtRows(FIXTURE, { query: '', showBlocked: true });
    const row = (slug: string) => all.find((r) => r.slug === slug)!;
    expect(row('ud/x')).toMatchObject({ ready: false, reason: 'The State hides 2 of its student counts.' });
    expect(row('ud/y')).toMatchObject({ ready: false, reason: 'The State has no student count for it.' });
    expect(row('ud/a')).toMatchObject({ ready: true, reason: null });
  });

  it('shows the name, the supervisory union and the town count', () => {
    const all = districtRows(FIXTURE, { query: '', showBlocked: true });
    const row = (slug: string) => all.find((r) => r.slug === slug)!;
    expect(row('ud/c')).toMatchObject({ name: 'Charlie Unified', suName: 'Zulu Supervisory Union', towns: 2 });
    expect(row('ud/e').suName).toBe('Not in a supervisory union');
  });

  it('searches district names and supervisory-union names together', () => {
    const q = (query: string, showBlocked = false) =>
      districtRows(FIXTURE, { query, showBlocked }).map((r) => r.slug);
    expect(q('charlie')).toEqual(['ud/c']);
    expect(q('zulu')).toEqual(['ud/c', 'ud/d']); // ud/x is in Zulu but hidden
    expect(q('zulu', true)).toEqual(['ud/c', 'ud/d', 'ud/x']);
    expect(q('xray')).toEqual([]);
    expect(q('xray', true)).toEqual(['ud/x']);
  });

  it('sorts by name', () => {
    const data: CombinerData = {
      ...FIXTURE,
      districts: {
        'ud/z': ready('ud/z', 'Zed Unified', null, ['town/tz'], 10),
        'ud/m': ready('ud/m', 'Mike Unified', null, ['town/tm'], 10),
      },
    };
    expect(districtRows(data, { query: '', showBlocked: false }).map((r) => r.slug)).toEqual(['ud/m', 'ud/z']);
  });
});

describe('checkSummary (synthetic)', () => {
  it('splits the picks into ready and left out, with a reason for each left out', () => {
    const s = checkSummary(['ud/a', 'ud/x', 'ud/c', 'ud/y', 'ud/ghost'], FIXTURE);
    expect(s.ready).toEqual(['ud/a', 'ud/c']);
    expect(s.leftOut).toEqual([
      { slug: 'ud/x', name: 'Xray Unified', reason: 'The State hides 2 of its student counts.' },
      { slug: 'ud/y', name: 'Yankee Unified', reason: 'The State has no student count for it.' },
      { slug: 'ud/ghost', name: 'ud/ghost', reason: 'This district is not in the data this page was built with.' },
    ]);
  });

  it('counts the towns of the ready districts only, each town once', () => {
    expect(checkSummary(['ud/a', 'ud/c', 'ud/x'], FIXTURE).towns).toBe(3); // ta, tc, td; tx is left out
    expect(checkSummary(['ud/a', 'ud/f'], FIXTURE).towns).toBe(2); // ta is shared; tg
  });

  it('gives each ready district its student count and the pool the same figure the page uses', () => {
    const s = checkSummary(['ud/a', 'ud/b', 'ud/x'], FIXTURE);
    expect(s.students).toEqual([
      { slug: 'ud/a', name: 'Alpha Unified', count: 200 },
      { slug: 'ud/b', name: 'Bravo Unified', count: 100 },
    ]);
    expect(s.pooledStudents).toBe(300);
    expect(s.pooledStudents).toBe(admScale(['ud/a', 'ud/b'], FIXTURE)?.students);
  });

  it('counts a repeated pick once, so the pool, towns and lists do not double', () => {
    const s = checkSummary(['ud/a', 'ud/a', 'ud/b', 'ud/x', 'ud/x'], FIXTURE);
    expect(s.ready).toEqual(['ud/a', 'ud/b']);
    expect(s.students.map((x) => x.slug)).toEqual(['ud/a', 'ud/b']);
    expect(s.pooledStudents).toBe(300);
    expect(s.towns).toBe(2);
    expect(s.leftOut.map((l) => l.slug)).toEqual(['ud/x']);
  });

  it('has no counts, no towns and a null pool when nothing is ready', () => {
    expect(checkSummary(['ud/x', 'ud/y'], FIXTURE)).toMatchObject({
      ready: [],
      towns: 0,
      students: [],
      pooledStudents: null,
    });
    expect(checkSummary([], FIXTURE)).toEqual({ ready: [], leftOut: [], towns: 0, students: [], pooledStudents: null });
  });
});

describe('the real data', () => {
  const file = fileURLToPath(new URL('../generated/combiner.json', import.meta.url));
  const SKIP = 'site/src/generated/combiner.json is missing: run `npm run build:data` to test the real groups';
  const load = (ctx: { skip: (message: string) => never }): CombinerData => {
    if (!existsSync(file)) ctx.skip(SKIP);
    return JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
  };

  it('orders the 18 study groups: can run first, then ready share, then number', (ctx) => {
    const rows = groupRows(load(ctx));
    expect(rows.map((g) => g.number)).toEqual([17, 18, 19, 10, 9, 4, 7, 8, 11, 20, 5, 2, 15, 3, 14, 1, 13, 12]);
    expect(rows.map((g) => `${g.number}:${g.ready}/${g.total}`).join(' ')).toBe(
      '17:7/7 18:3/3 19:4/5 10:5/7 9:5/8 4:2/4 7:3/6 8:3/6 11:3/6 20:3/6 5:3/7 2:3/8 15:3/9 3:2/13 14:1/1 1:1/3 13:1/3 12:1/16',
    );
  });

  it('marks Groups 14, 1, 13 and 12 as unable to run, and the rest as able', (ctx) => {
    const rows = groupRows(load(ctx));
    expect(rows.filter((g) => !g.canRun).map((g) => g.number)).toEqual([14, 1, 13, 12]);
    expect(rows.find((g) => g.number === 14)?.canRun).toBe(false);
    expect(rows.filter((g) => g.canRun)).toHaveLength(14);
  });

  it('gives every group three names and a count of the rest', (ctx) => {
    const data = load(ctx);
    const g12 = groupRows(data).find((g) => g.number === 12)!;
    expect(g12.names.endsWith(' and 13 more')).toBe(true);
    expect(g12.names.split(' and ')[0]!.split(', ')).toHaveLength(3);
  });

  it('names Group 2 by its three ready districts, then "and 5 more"', (ctx) => {
    const data = load(ctx);
    const g2 = groupRows(data).find((g) => g.number === 2)!;
    const readyInOrder = g2.memberSlugs.filter((s) => data.districts[s]?.blockers.length === 0);
    expect([...readyInOrder].sort()).toEqual(['town/rutland-city', 'town/rutland-town', 'ud/quarry-valley-70']);
    expect(g2.names).toBe(`${readyInOrder.map((s) => nameOf(s, data)).join(', ')} and 5 more`);
    for (const part of ['Quarry Valley', 'Rutland City', 'Rutland Town']) expect(g2.names).toContain(part);
    for (const out of ['Barstow', 'Ira', 'Mill River']) expect(g2.names).not.toContain(out);
  });

  it('checks Group 2 as 3 ready, 5 left out, 5 towns', (ctx) => {
    const data = load(ctx);
    const g2 = groupRows(data).find((g) => g.number === 2)!;
    expect(g2.ready).toBe(3);
    const s = checkSummary(g2.memberSlugs, data);
    expect([...s.ready].sort()).toEqual(['town/rutland-city', 'town/rutland-town', 'ud/quarry-valley-70']);
    expect(s.leftOut).toHaveLength(5);
    expect(s.towns).toBe(5);
    // A ready district always has every band published: counts are numbers, and the pool is their sum.
    expect(s.students.map((x) => x.slug)).toEqual(s.ready);
    for (const x of s.students) expect(typeof x.count).toBe('number');
    expect(s.pooledStudents).toBe(admScale(s.ready, data)?.students);
    expect(s.pooledStudents).toBeCloseTo(s.students.reduce((n, x) => n + (x.count as number), 0), 6);
    for (const l of s.leftOut) expect(l.reason).toMatch(/^The State /);
  });

  it('lists 53 districts, or 131 with the blocked ones shown', (ctx) => {
    const data = load(ctx);
    const hidden = districtRows(data, { query: '', showBlocked: false });
    expect(hidden).toHaveLength(53);
    expect(hidden.every((r) => r.ready && r.reason === null)).toBe(true);
    const all = districtRows(data, { query: '', showBlocked: true });
    expect(all).toHaveLength(131);
    expect(all.filter((r) => !r.ready)).toHaveLength(78);
    expect(all.filter((r) => !r.ready).every((r) => typeof r.reason === 'string' && r.reason.length > 0)).toBe(true);
  });

  it('lists 52 supervisory unions', (ctx) => {
    expect(suRows(load(ctx), '')).toHaveLength(52);
  });
});
