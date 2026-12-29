/**
 * The first three wizard steps' pure view logic: which study groups can run and
 * in what order, which supervisory unions and districts the pickers list, and
 * the summary of a picked group. A synthetic fixture covers every rule; the
 * real-data block pins the numbers on the built combiner.json.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  allPublishedWeights,
  blockedCount,
  cantRunText,
  checkSummary,
  countSourceLine,
  countsLeftOut,
  districtRows,
  groupRows,
  hiddenBoxes,
  notListedLine,
  readyCountText,
  studentsNote,
  suRows,
  type GroupRow,
} from './combiner-groups.ts';
import { admScale, nameOf, NOT_LISTED_REASON, type CombinerData, type CombinerDistrict } from './combiner-view.ts';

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

describe('not-listed districts (synthetic)', () => {
  // November is ready by its own data but not listed: it must still be left out everywhere a pick is listed.
  const NL: CombinerData = {
    ...FIXTURE,
    districts: { ...FIXTURE.districts, 'ud/n': ready('ud/n', 'November Unified', 'su/one', ['town/ta', 'town/tn'], 50) },
    sus: { ...FIXTURE.sus, 'su/one': { label: 'Able Supervisory Union', districts: ['ud/a', 'ud/b', 'ud/f', 'ud/n'] } },
    groupings: FIXTURE.groupings.map((g) => (g.number === 3 ? { ...g, members: [...g.members, 'ud/n'] } : g)),
    not_listed: [{ entity: 'ud/n', why: 'no_town_government' }],
  };

  it('districtRows and suRows leave out not-listed districts; groupRows keeps them as members', () => {
    expect(districtRows(NL, { query: '', showBlocked: true })).toEqual(districtRows(FIXTURE, { query: '', showBlocked: true }));
    expect(districtRows(NL, { query: 'november', showBlocked: true })).toEqual([]);
    expect(suRows(NL, '')).toEqual(suRows(FIXTURE, ''));
    expect(blockedCount(NL)).toBe(blockedCount(FIXTURE));
    const g3 = groupRows(NL).find((g) => g.number === 3)!;
    expect(`${g3.ready}/${g3.total}`).toBe('5/7');
    expect(g3.memberSlugs).toContain('ud/n');
  });

  it('drops a supervisory union with no listed district', () => {
    const lonely: CombinerData = { ...NL, sus: { ...NL.sus, 'su/gore': { label: 'Gore Supervisory Union', districts: ['ud/n'] } } };
    expect(suRows(lonely, '').map((r) => r.slug)).toEqual(['su/one', 'su/two']);
  });

  it('checkSummary leaves a not-listed pick out with the not-listed reason', () => {
    const s = checkSummary(['ud/a', 'ud/n', 'ud/b'], NL);
    expect(s.ready).toEqual(['ud/a', 'ud/b']);
    expect(s.leftOut).toEqual([{ slug: 'ud/n', name: 'November Unified', reason: NOT_LISTED_REASON }]);
    expect(countsLeftOut(s.leftOut)).toBe(false);
  });

  it('notListedLine is null when nothing is not listed, and says "has" for one place', () => {
    expect(notListedLine(FIXTURE)).toBeNull();
    expect(notListedLine({ ...NL, not_listed: [] })).toBeNull();
    expect(notListedLine(NL)).toBe(
      'Not listed: 1 place that has no school district budget of its own. November Unified has no town government.',
    );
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
    expect(rows.map((g) => g.number)).toEqual([1, 2, 4, 5, 7, 8, 9, 10, 11, 12, 13, 15, 17, 18, 19, 20, 3, 14]);
    expect(rows.map((g) => `${g.number}:${g.ready}/${g.total}`).join(' ')).toBe(
      '1:3/3 2:8/8 4:4/4 5:7/7 7:6/6 8:6/6 9:8/8 10:7/7 11:6/6 12:16/16 13:3/3 15:9/9 17:7/7 18:3/3 19:5/5 20:6/6 3:12/13 14:1/1',
    );
  });

  it('marks only Group 14 (one district) as unable to run, and the other 17 as able', (ctx) => {
    const rows = groupRows(load(ctx));
    expect(rows.filter((g) => !g.canRun).map((g) => g.number)).toEqual([14]);
    expect(rows.find((g) => g.number === 14)?.canRun).toBe(false);
    expect(rows.filter((g) => g.canRun)).toHaveLength(17);
  });

  it('gives every group three names and a count of the rest', (ctx) => {
    const data = load(ctx);
    const g12 = groupRows(data).find((g) => g.number === 12)!;
    expect(g12.names.endsWith(' and 13 more')).toBe(true);
    expect(g12.names.split(' and ')[0]!.split(', ')).toHaveLength(3);
  });

  it('names Group 2 by its first three ready districts, then "and 5 more"', (ctx) => {
    const data = load(ctx);
    const g2 = groupRows(data).find((g) => g.number === 2)!;
    const readyInOrder = g2.memberSlugs.filter((s) => data.districts[s]?.blockers.length === 0);
    expect([...readyInOrder].sort()).toEqual([
      'town/ira', 'town/rutland-city', 'town/rutland-town', 'ud/barstow-49',
      'ud/mill-river-52', 'ud/otter-valley-53', 'ud/quarry-valley-70', 'ud/slate-valley-62',
    ]);
    expect(g2.names).toBe('Barstow Unified Union School District #49, Ira, Mill River Unified Union School District #52 and 5 more');
  });

  it('checks Group 2 as 8 ready, 0 left out, 24 towns', (ctx) => {
    const data = load(ctx);
    const g2 = groupRows(data).find((g) => g.number === 2)!;
    expect(g2.ready).toBe(8);
    const s = checkSummary(g2.memberSlugs, data);
    expect([...s.ready].sort()).toEqual([
      'town/ira', 'town/rutland-city', 'town/rutland-town', 'ud/barstow-49',
      'ud/mill-river-52', 'ud/otter-valley-53', 'ud/quarry-valley-70', 'ud/slate-valley-62',
    ]);
    expect(s.leftOut).toHaveLength(0);
    expect(s.towns).toBe(24);
    // A ready district always has every band published: counts are numbers, and the pool is their sum.
    expect(s.students.map((x) => x.slug)).toEqual(s.ready);
    for (const x of s.students) expect(typeof x.count).toBe('number');
    expect(s.pooledStudents).toBe(admScale(s.ready, data)?.students);
    expect(s.pooledStudents).toBeCloseTo(s.students.reduce((n, x) => n + (x.count as number), 0), 6);
    for (const l of s.leftOut) expect(l.reason).toMatch(/^The State /);
  });

  it('lists 120 districts, with or without the blocked ones shown', (ctx) => {
    // Was (after P1): 120 hidden / 131 shown / 11 not ready. P2 stops listing the 11 places with no
    // school budget of their own (11 not listed, Q28/Q32), and every listed district can be combined.
    const data = load(ctx);
    const hidden = districtRows(data, { query: '', showBlocked: false });
    expect(hidden).toHaveLength(120);
    expect(hidden.every((r) => r.ready && r.reason === null)).toBe(true);
    const all = districtRows(data, { query: '', showBlocked: true });
    expect(all).toHaveLength(120);
    expect(all.filter((r) => !r.ready)).toHaveLength(0);
    expect(blockedCount(data)).toBe(0);
  });

  it('districtRows and suRows leave out not-listed districts; groupRows keeps Group 3 at 13 with 12 ready', (ctx) => {
    const data = load(ctx);
    const notListed = new Set((data.not_listed ?? []).map((n) => n.entity));
    expect(notListed.size).toBe(11);
    const shown = districtRows(data, { query: '', showBlocked: true }).map((r) => r.slug);
    expect(shown.filter((s) => notListed.has(s))).toEqual([]);
    const sus = suRows(data, '');
    expect(sus.flatMap((r) => r.districts).filter((s) => notListed.has(s))).toEqual([]);
    expect(sus.every((r) => r.total === r.districts.length && r.ready === r.total)).toBe(true);
    // Essex North keeps its 2 town districts; its 6 unorganized towns and gores are not listed.
    const essex = sus.find((r) => r.slug === 'su/essex-north')!;
    expect(essex.districts).toHaveLength(2);
    expect(readyCountText(essex)).toBe('2 of 2 can run');
    // Somerset stays a Group 3 member (Q40), as /groupings/3/ lists it, and is the one that can't run.
    const g3 = groupRows(data).find((g) => g.number === 3)!;
    expect(`${g3.ready}/${g3.total}`).toBe('12/13');
    expect(g3.memberSlugs).toContain('town/somerset');
    const check = checkSummary(g3.memberSlugs, data);
    expect(check.leftOut).toEqual([{ slug: 'town/somerset', name: 'Somerset', reason: NOT_LISTED_REASON }]);
  });

  it('notListedLine names all 11 and why', (ctx) => {
    expect(notListedLine(load(ctx))).toBe(
      'Not listed: 11 places that have no school district budget of their own. ' +
        'Averill, Averys Gore, Ferdinand, Glastenbury, Lewis, Somerset, Warners Grant and Warren Gore have no town government. ' +
        'Fairfield’s schools are part of Maple Run Unified Union School District #57. ' +
        'Orford is a town in New Hampshire. ' +
        'Dresden is a school district that Norwich shares with Hanover, New Hampshire; Norwich’s own budget covers its part.',
    );
  });

  it('lists 52 supervisory unions', (ctx) => {
    expect(suRows(load(ctx), '')).toHaveLength(52);
  });
});

describe('where the student counts come from (Q35)', () => {
  const aoe = (d: CombinerDistrict): CombinerDistrict => ({
    ...d,
    adm_long_term: {
      bands: { prekindergarten: 0, kindergarten_through_5: 10, grades_6_through_8: 0, grades_9_through_12: 0 },
      total: 10,
      fiscal_year: 2026,
      source: 'AOE FY2026 weighting file',
      includes_state_placed: true,
    },
  });
  const data: CombinerData = {
    ...FIXTURE,
    districts: {
      ...FIXTURE.districts,
      'ud/a': aoe(FIXTURE.districts['ud/a']!),
      'ud/b': aoe(FIXTURE.districts['ud/b']!),
    },
  };

  it('countSourceLine names the AOE FY2026 weighting file for an all-AOE pick, and both sources for a mixed pick', () => {
    expect(countSourceLine(['ud/a', 'ud/b'], data)).toBe('Student counts come from the AOE FY2026 weighting file.');
    const others = Object.keys(FIXTURE.districts).filter((s) => s !== 'ud/a' && s !== 'ud/b' && FIXTURE.districts[s]!.adm_years);
    const other = others[0]!;
    expect(countSourceLine(['ud/a', other], data)).toBe(
      `Student counts for ${nameOf('ud/a', data)} come from the AOE FY2026 weighting file. ` +
        `Student counts for ${nameOf(other, data)} are the State’s counts by town, added up.`,
    );
    expect(countSourceLine(['ud/a', 'ud/b', other], data)).toContain(`for ${nameOf('ud/a', data)} and ${nameOf('ud/b', data)} come from`);
    expect(countSourceLine([other], data)).toBe('Student counts are the State’s counts by town, added up.');
    expect(countSourceLine([], data)).toBeNull();
  });

  it('studentsNote says the counts are AOE’s long-term counts when they are', () => {
    expect(studentsNote(2026, true)).toBe(
      'Student counts are the State’s long-term counts for FY2026. Each one is the average daily membership (the number of students ' +
        'who live in a district and are enrolled in school) over two school years, with State-placed students already in it. ' +
        'They come from the Agency of Education (AOE) FY2026 weighting file.',
    );
    // Without AOE counts (a later year, Q34) the note is today's.
    expect(studentsNote(2026)).toBe(studentsNote(2026, false));
    expect(studentsNote(2026)).toContain('published average daily membership for FY2026');
  });
});

describe('AOE’s published weighted amounts (plan 2026-12-19-combiner-rate-today, P2)', () => {
  const WEIGHTS = {
    grade: { prekindergarten: 0, grades_6_through_8: 0, grades_9_through_12: 0 },
    poverty: 1,
    english_learner: 0,
    sparsity: 0,
    small_school: 0,
    ltwadm: 11,
    source: 'AOE FY2026 weighting file',
  };
  const withWeights = (d: CombinerDistrict): CombinerDistrict => ({ ...d, aoe_weights: WEIGHTS });
  const data: CombinerData = {
    ...FIXTURE,
    districts: { ...FIXTURE.districts, 'ud/a': withWeights(FIXTURE.districts['ud/a']!), 'ud/b': withWeights(FIXTURE.districts['ud/b']!) },
  };
  const other = Object.keys(FIXTURE.districts).find((s) => s !== 'ud/a' && s !== 'ud/b')!;

  it('allPublishedWeights is true for an all-AOE pick and false when one pick lacks them', () => {
    expect(allPublishedWeights(['ud/a', 'ud/b'], data)).toBe(true);
    expect(allPublishedWeights(['ud/a', other], data)).toBe(false);
    expect(allPublishedWeights([], data)).toBe(false);
    expect(allPublishedWeights(['ud/a', 'ud/nowhere'], data)).toBe(false);
    // An explicit null is no figure.
    const nulled: CombinerData = { ...data, districts: { ...data.districts, 'ud/b': { ...data.districts['ud/b']!, aoe_weights: null } } };
    expect(allPublishedWeights(['ud/a', 'ud/b'], nulled)).toBe(false);
  });
});

describe('the boxes the page hides for the picks', () => {
  const longTerm = {
    bands: { prekindergarten: 0, kindergarten_through_5: 10, grades_6_through_8: 0, grades_9_through_12: 0 },
    total: 10,
    fiscal_year: 2026,
    source: 'AOE FY2026 weighting file',
    includes_state_placed: true,
  };
  const weights = {
    grade: { prekindergarten: 0, grades_6_through_8: 0, grades_9_through_12: 0 },
    poverty: 1, english_learner: 0, sparsity: 0, small_school: 0, ltwadm: 11, source: 'AOE FY2026 weighting file',
  };
  const both = (d: CombinerDistrict): CombinerDistrict => ({ ...d, adm_long_term: longTerm, aoe_weights: weights });
  const data: CombinerData = {
    ...FIXTURE,
    districts: { ...FIXTURE.districts, 'ud/a': both(FIXTURE.districts['ud/a']!), 'ud/b': both(FIXTURE.districts['ud/b']!) },
  };
  const other = Object.keys(FIXTURE.districts).find((s) => s !== 'ud/a' && s !== 'ud/b')!;

  it('lists the State-placed box when every pick has long-term counts, and the weight boxes when every pick has weights', () => {
    expect(hiddenBoxes(['ud/a', 'ud/b'], data)).toEqual([
      'combiner-state-placed', 'combiner-poverty', 'combiner-el', 'combiner-school', 'combiner-enrollment', 'combiner-school-in',
      // Small-school rows 2..10 hide with row 1.
      ...[2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((n) => [`combiner-school-${n}`, `combiner-enrollment-${n}`, `combiner-school-in-${n}`]),
    ]);
    expect(hiddenBoxes(['ud/a', other], data)).toEqual([]);
    expect(hiddenBoxes([], data)).toEqual([]);
  });
});

describe('hiddenBoxes and the small-school rows', () => {
  const longTerm = {
    bands: { prekindergarten: 1, kindergarten_through_5: 5, grades_6_through_8: 3, grades_9_through_12: 2 },
    total: 11,
    fiscal_year: 2026,
    source: 'AOE FY2026 weighting file',
    includes_state_placed: true,
  };
  const weights = {
    grade: { prekindergarten: 0, grades_6_through_8: 0, grades_9_through_12: 0 },
    poverty: 1, english_learner: 0, sparsity: 0, small_school: 0, ltwadm: 11, source: 'AOE FY2026 weighting file',
  };
  const both = (d: CombinerDistrict): CombinerDistrict => ({ ...d, adm_long_term: longTerm, aoe_weights: weights });
  const data: CombinerData = {
    ...FIXTURE,
    districts: { ...FIXTURE.districts, 'ud/a': both(FIXTURE.districts['ud/a']!), 'ud/b': both(FIXTURE.districts['ud/b']!) },
  };
  const other = Object.keys(FIXTURE.districts).find((s) => s !== 'ud/a' && s !== 'ud/b')!;
  /** Every row's three boxes, row by row: row 1 bare, row n with `-n`. */
  const ROW_BOXES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((n) =>
    n === 1
      ? ['combiner-school', 'combiner-enrollment', 'combiner-school-in']
      : [`combiner-school-${n}`, `combiner-enrollment-${n}`, `combiner-school-in-${n}`],
  );

  it('hides all 30 row boxes when every pick has AOE’s weighted amounts, after the other weight boxes', () => {
    expect(ROW_BOXES).toHaveLength(30);
    expect(hiddenBoxes(['ud/a', 'ud/b'], data)).toEqual(['combiner-state-placed', 'combiner-poverty', 'combiner-el', ...ROW_BOXES]);
  });

  it('hides no row when one pick has no weighted amounts', () => {
    expect(hiddenBoxes(['ud/a', other], data)).toEqual([]);
  });
});
