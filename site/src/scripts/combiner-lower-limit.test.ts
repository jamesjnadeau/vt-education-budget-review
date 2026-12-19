/**
 * The combiner's count mode, on a small hand-made CombinerData (no
 * model/*.fixtures imports: TS2878). 'published' is the default and must give
 * today's answers; 'lower_limits' fills a hidden grade-band count with its
 * published lower limit, labelled, and never uses a limit of 0.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { mergeParameterSets, runCombiner } from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import type { CombinerShareState } from './combiner-share.ts';
import {
  LOWER_LIMIT_HOW,
  admScale,
  admYearsFor,
  blockedReason,
  isUsable,
  leftOutOf,
  modeOf,
  planCombiner,
  readyPicks,
  toMember,
  type CombinerAdmBand,
  type CombinerAdmYear,
  type CombinerData,
  type CombinerDistrict,
} from './combiner-view.ts';

const published = (value: number): CombinerAdmBand => ({ value, source: 'published' });
const withheld = (low: number | null | undefined, high: number | null = 49): CombinerAdmBand => ({
  value: null,
  source: 'withheld',
  ...(low === undefined ? {} : { range: { low, high } }),
});

const WITHHELD_BLOCKER = (band: string, year: number) =>
  `Average daily membership for ${band} in ${year} is withheld by the state.`;

/** Two years (2025, 2026); `k5` is the kindergarten-through-5 band, the rest are published. */
const years = (k5: (year: number) => CombinerAdmBand): CombinerAdmYear[] =>
  [2025, 2026].map((year) => ({
    year,
    bands: {
      prekindergarten: published(10),
      kindergarten_through_5: k5(year),
      grades_6_through_8: published(50),
      grades_9_through_12: published(40),
    },
  }));

function district(slug: string, label: string, town: string, over: Partial<CombinerDistrict> = {}): CombinerDistrict {
  return {
    entity: slug,
    label,
    su: null,
    towns: [town],
    adm_years: years(() => published(100)),
    spending: 2_000_000,
    state_placed_fte: null,
    poverty_185_fpl: null,
    english_learners: null,
    act84_decrease: 0,
    blockers: [],
    ...over,
  };
}

const HIDDEN_TWICE = [WITHHELD_BLOCKER('kindergarten through grade 5', 2025), WITHHELD_BLOCKER('kindergarten through grade 5', 2026)];

const DATA: CombinerData = {
  fiscal_year: 2026,
  districts: {
    'ud/ready': district('ud/ready', 'Ready', 'town/ready'),
    'ud/ready-2': district('ud/ready-2', 'Ready Two', 'town/ready-2'),
    'ud/low40': district('ud/low40', 'Low Forty', 'town/low40', {
      adm_years: years(() => withheld(40)),
      blockers: HIDDEN_TWICE,
      lower_limit_ok: true,
    }),
    'ud/low0': district('ud/low0', 'Low Zero', 'town/low0', {
      adm_years: years(() => withheld(0)),
      blockers: HIDDEN_TWICE,
      lower_limit_ok: false,
    }),
    'ud/nocount': district('ud/nocount', 'No Count', 'town/nocount', {
      adm_years: null,
      blockers: ['No average daily membership (students counted) is available.'],
    }),
    'ud/nospend': district('ud/nospend', 'No Spend', 'town/nospend', {
      spending: null,
      blockers: ['No published education spending.'],
    }),
  },
  towns: Object.fromEntries(
    ['ready', 'ready-2', 'low40', 'low0', 'nocount', 'nospend'].map((s) => [
      `town/${s}`,
      { label: s, cla: 1, cla_source: 'test', published_homestead_rate: 1.5, districts: [`ud/${s}`] },
    ]),
  ),
  sus: {},
  groupings: [],
};

const PARAMETER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'model', 'parameters');
const PARAMETERS = mergeParameterSets(
  loadParameterFile(join(PARAMETER_DIR, 'fy2026.yaml')),
  loadParameterFile(join(PARAMETER_DIR, 'fy2030-foundation.yaml')),
);

const SLUGS = Object.keys(DATA.districts);
const d = (slug: string): CombinerDistrict => DATA.districts[slug] as CombinerDistrict;

const NEW_SENTENCE =
  'The State hides every town’s count for one of its grade groups, so there is no lowest student count to use.';

function choices(over: Partial<CombinerShareState> = {}): CombinerShareState {
  return {
    year: 2026,
    districts: ['ud/ready', 'ud/ready-2'],
    factor: '1',
    act84: '0',
    density: '60',
    statePlaced: '0',
    poverty: '0',
    el: '0',
    school: '',
    enrollment: '',
    schoolIn: '',
    avg: '13497',
    povertyEstimate: false,
    elEstimate: false,
    ...over,
  };
}

/** A state with the switch on. `lowerLimits` joins CombinerShareState with the link work; modeOf reads it. */
const lowerState = (over: Partial<CombinerShareState> = {}): CombinerShareState & { lowerLimits: boolean } => ({
  ...choices(over),
  lowerLimits: true,
});

describe('LOWER_LIMIT_HOW', () => {
  it('says the State hid some towns’ counts and this is the total of the towns it published', () => {
    expect(LOWER_LIMIT_HOW).toBe(
      'the State hid some towns’ counts, so this is the total of the towns whose counts it published',
    );
  });
});

describe('modeOf', () => {
  it('is published unless the state turns lower limits on', () => {
    expect(modeOf({})).toBe('published');
    expect(modeOf({ lowerLimits: false })).toBe('published');
    expect(modeOf({ lowerLimits: true })).toBe('lower_limits');
    // CombinerShareState has no `lowerLimits` yet (the link work adds it), hence the cast.
    expect(modeOf(choices() as { lowerLimits?: boolean })).toBe('published');
  });
});

describe('isUsable', () => {
  it('is true for a district with no blockers in both modes', () => {
    expect(isUsable(d('ud/ready'))).toBe(true);
    expect(isUsable(d('ud/ready'), 'published')).toBe(true);
    expect(isUsable(d('ud/ready'), 'lower_limits')).toBe(true);
  });

  it('is true for a lower_limit_ok district only in the lower mode', () => {
    expect(isUsable(d('ud/low40'))).toBe(false);
    expect(isUsable(d('ud/low40'), 'published')).toBe(false);
    expect(isUsable(d('ud/low40'), 'lower_limits')).toBe(true);
  });

  it('is false for a zero limit, no count, or no spending in both modes', () => {
    for (const slug of ['ud/low0', 'ud/nocount', 'ud/nospend']) {
      expect(isUsable(d(slug), 'published')).toBe(false);
      expect(isUsable(d(slug), 'lower_limits')).toBe(false);
    }
  });

  it('is false for an unknown district, and for an old build with no lower_limit_ok flag', () => {
    expect(isUsable(undefined)).toBe(false);
    expect(isUsable(undefined, 'lower_limits')).toBe(false);
    const { lower_limit_ok: _flag, ...old } = d('ud/low40');
    expect(isUsable(old as CombinerDistrict, 'lower_limits')).toBe(false);
  });
});

describe('readyPicks', () => {
  it('defaults to the published mode', () => {
    expect(readyPicks(SLUGS, DATA)).toEqual(['ud/ready', 'ud/ready-2']);
    expect(readyPicks(SLUGS, DATA)).toEqual(readyPicks(SLUGS, DATA, 'published'));
  });

  it('adds only the low-40 district in the lower mode, in pick order', () => {
    expect(readyPicks(SLUGS, DATA, 'lower_limits')).toEqual(['ud/ready', 'ud/ready-2', 'ud/low40']);
  });

  it('drops unknown slugs in both modes', () => {
    expect(readyPicks(['ud/nope', 'ud/ready'], DATA)).toEqual(['ud/ready']);
    expect(readyPicks(['ud/nope', 'ud/ready'], DATA, 'lower_limits')).toEqual(['ud/ready']);
  });
});

describe('blockedReason', () => {
  it('is today’s sentence by default and in the published mode', () => {
    expect(blockedReason(d('ud/low0'))).toBe('The State hides 2 of its student counts.');
    expect(blockedReason(d('ud/low0'), 'published')).toBe('The State hides 2 of its student counts.');
    expect(blockedReason(d('ud/nocount'))).toBe('The State has no student count for it.');
    expect(blockedReason(d('ud/nospend'))).toBe('The State has no education spending figure for it.');
  });

  it('says 1 count, singular, for one hidden count', () => {
    const one = district('ud/one', 'One', 'town/one', { blockers: [HIDDEN_TWICE[0] as string] });
    expect(blockedReason(one)).toBe('The State hides 1 of its student counts.');
  });

  it('gives the new sentence in the lower mode for a zero-limit district', () => {
    expect(blockedReason(d('ud/low0'), 'lower_limits')).toBe(NEW_SENTENCE);
  });

  it('keeps today’s sentence in the lower mode for no count and no spending', () => {
    expect(blockedReason(d('ud/nocount'), 'lower_limits')).toBe('The State has no student count for it.');
    expect(blockedReason(d('ud/nospend'), 'lower_limits')).toBe(
      'The State has no education spending figure for it.',
    );
  });

  it('keeps today’s sentence in the lower mode when a no-spending blocker comes with hidden counts', () => {
    const both = district('ud/both', 'Both', 'town/both', {
      spending: null,
      blockers: [...HIDDEN_TWICE, 'No published education spending.'],
    });
    expect(blockedReason(both, 'lower_limits')).toBe('The State hides 2 of its student counts.');
  });

  it('keeps today’s sentence in the lower mode for a district that can run (flagged ok)', () => {
    expect(blockedReason(d('ud/low40'), 'lower_limits')).toBe('The State hides 2 of its student counts.');
  });
});

describe('leftOutOf', () => {
  const reasons = (mode?: 'published' | 'lower_limits') =>
    Object.fromEntries(leftOutOf(SLUGS, DATA, mode).map((l) => [l.slug, l.reason]));

  it('lists every blocked pick with today’s reason by default', () => {
    expect(reasons()).toEqual({
      'ud/low40': 'The State hides 2 of its student counts.',
      'ud/low0': 'The State hides 2 of its student counts.',
      'ud/nocount': 'The State has no student count for it.',
      'ud/nospend': 'The State has no education spending figure for it.',
    });
    expect(leftOutOf(SLUGS, DATA)).toEqual(leftOutOf(SLUGS, DATA, 'published'));
  });

  it('drops the low-40 district and rewords the zero-limit one in the lower mode', () => {
    expect(reasons('lower_limits')).toEqual({
      'ud/low0': NEW_SENTENCE,
      'ud/nocount': 'The State has no student count for it.',
      'ud/nospend': 'The State has no education spending figure for it.',
    });
  });

  it('keeps pick order and the not-in-the-data sentence', () => {
    const out = leftOutOf(['ud/nope', 'ud/low0'], DATA, 'lower_limits');
    expect(out.map((l) => l.slug)).toEqual(['ud/nope', 'ud/low0']);
    expect(out[0]?.reason).toBe('This district is not in the data this page was built with.');
  });
});

describe('admYearsFor', () => {
  const k5 = (ys: ReturnType<typeof admYearsFor>) => ys.map((y) => y.kindergarten_through_5);

  it('leaves a hidden band null with no estimates by default and in the published mode', () => {
    for (const ys of [admYearsFor(d('ud/low40'), 2026), admYearsFor(d('ud/low40'), 2026, 'published')]) {
      expect(k5(ys)).toEqual([null, null]);
      for (const y of ys) expect('estimates' in y).toBe(false);
    }
  });

  it('takes the limit and labels that band, and only that band, in the lower mode', () => {
    const ys = admYearsFor(d('ud/low40'), 2026, 'lower_limits');
    expect(ys.map((y) => y.fiscal_year)).toEqual([2025, 2026]);
    expect(k5(ys)).toEqual([40, 40]);
    for (const y of ys) {
      expect(y.estimates).toStrictEqual({ kindergarten_through_5: { how: LOWER_LIMIT_HOW, lowerLimit: true } });
      expect(y.prekindergarten).toBe(10);
      expect(y.grades_6_through_8).toBe(50);
      expect(y.grades_9_through_12).toBe(40);
    }
  });

  it('labels whichever band is hidden, not a fixed one', () => {
    const grades9 = district('ud/g9', 'G9', 'town/g9', {
      adm_years: [
        {
          year: 2026,
          bands: {
            prekindergarten: published(10),
            kindergarten_through_5: published(100),
            grades_6_through_8: published(50),
            grades_9_through_12: withheld(15),
          },
        },
      ],
    });
    const [y] = admYearsFor(grades9, 2026, 'lower_limits');
    expect(y?.grades_9_through_12).toBe(15);
    expect(y?.kindergarten_through_5).toBe(100);
    expect(y?.estimates).toStrictEqual({ grades_9_through_12: { how: LOWER_LIMIT_HOW, lowerLimit: true } });
  });

  it('never uses a limit of 0: the band stays null with no estimate', () => {
    const ys = admYearsFor(d('ud/low0'), 2026, 'lower_limits');
    expect(k5(ys)).toEqual([null, null]);
    for (const y of ys) expect('estimates' in y).toBe(false);
  });

  it('keeps a hidden band with no range, or a null low, null with no estimate', () => {
    for (const band of [withheld(undefined), withheld(null)]) {
      const dd = district('ud/x', 'X', 'town/x', { adm_years: years(() => band) });
      const ys = admYearsFor(dd, 2026, 'lower_limits');
      expect(k5(ys)).toEqual([null, null]);
      for (const y of ys) expect('estimates' in y).toBe(false);
    }
  });

  it('labels a limit only on a withheld band: a published or not-published band is untouched', () => {
    const odd = district('ud/odd', 'Odd', 'town/odd', {
      adm_years: years((year) =>
        year === 2025
          ? { value: 77, source: 'published', range: { low: 5, high: 9 } }
          : { value: null, source: 'not_published', range: { low: 5, high: 9 } },
      ),
    });
    const ys = admYearsFor(odd, 2026, 'lower_limits');
    expect(k5(ys)).toEqual([77, null]);
    for (const y of ys) expect('estimates' in y).toBe(false);
  });

  it('does not touch a district with nothing hidden, in either mode', () => {
    const published_ = admYearsFor(d('ud/ready'), 2026, 'published');
    expect(admYearsFor(d('ud/ready'), 2026, 'lower_limits')).toStrictEqual(published_);
    expect(admYearsFor(d('ud/ready'), 2026)).toStrictEqual(published_);
  });

  it('still drops later years, and treats no data as no years, in the lower mode', () => {
    expect(admYearsFor(d('ud/low40'), 2025, 'lower_limits').map((y) => y.fiscal_year)).toEqual([2025]);
    expect(admYearsFor(d('ud/nocount'), 2026, 'lower_limits')).toEqual([]);
  });
});

describe('toMember', () => {
  it('ignores the mode by default and in the published mode: no value, no estimate', () => {
    const base = toMember(d('ud/low40'), DATA, null);
    expect(toMember(d('ud/low40'), DATA, null, 'published')).toStrictEqual(base);
    for (const y of base.membership.adm_years) {
      expect(y.kindergarten_through_5).toBeNull();
      expect('estimates' in y).toBe(false);
    }
  });

  it('carries the limits and their labels into the member in the lower mode', () => {
    const m = toMember(d('ud/low40'), DATA, null, 'lower_limits');
    expect(m.membership.adm_years.map((y) => y.kindergarten_through_5)).toEqual([40, 40]);
    for (const y of m.membership.adm_years) {
      expect(y.estimates).toStrictEqual({ kindergarten_through_5: { how: LOWER_LIMIT_HOW, lowerLimit: true } });
    }
  });

  it('changes nothing but the membership years between the modes', () => {
    const a = toMember(d('ud/low40'), DATA, null, 'published');
    const b = toMember(d('ud/low40'), DATA, null, 'lower_limits');
    expect({ ...b, membership: { ...b.membership, adm_years: [] } }).toStrictEqual({
      ...a,
      membership: { ...a.membership, adm_years: [] },
    });
  });
});

describe('admScale', () => {
  it('leaves a hidden band out and says incomplete, by default and in the published mode', () => {
    expect(admScale(['ud/low40'], DATA)).toEqual({ students: 100, year: 2026, complete: false });
    expect(admScale(['ud/low40'], DATA, 'published')).toEqual({ students: 100, year: 2026, complete: false });
  });

  it('adds the hidden band’s limit in the lower mode and stays incomplete', () => {
    expect(admScale(['ud/low40'], DATA, 'lower_limits')).toEqual({ students: 140, year: 2026, complete: false });
  });

  it('never adds a limit of 0, and a district with nothing hidden is unchanged', () => {
    expect(admScale(['ud/low0'], DATA, 'lower_limits')).toEqual({ students: 100, year: 2026, complete: false });
    expect(admScale(['ud/ready'], DATA, 'lower_limits')).toEqual({ students: 200, year: 2026, complete: true });
    expect(admScale(['ud/ready'], DATA)).toEqual({ students: 200, year: 2026, complete: true });
  });

  it('adds the limit to the published counts of several districts', () => {
    expect(admScale(['ud/ready', 'ud/low40'], DATA, 'lower_limits')).toEqual({
      students: 340,
      year: 2026,
      complete: false,
    });
  });

  it('is still null when nothing is published and no limit is above 0', () => {
    expect(admScale(['ud/nocount'], DATA, 'lower_limits')).toBeNull();
  });
});

describe('planCombiner and the count mode', () => {
  const two = (over: Partial<CombinerShareState> = {}) => choices({ districts: ['ud/ready', 'ud/low40'], ...over });

  it('with the switch off, leaves out the low-40 district and has fewer than two to run', () => {
    const plan = planCombiner(two(), DATA);
    expect(plan.kind).toBe('too_few');
    if (plan.kind === 'too_few') {
      expect(plan.leftOut).toEqual([
        { slug: 'ud/low40', name: 'Low Forty', reason: 'The State hides 2 of its student counts.' },
      ]);
    }
  });

  it('with the switch on, runs the low-40 district with labelled bands', () => {
    const plan = planCombiner({ ...two(), lowerLimits: true } as CombinerShareState, DATA);
    expect(plan.kind).toBe('ready');
    if (plan.kind !== 'ready') return;
    expect(plan.leftOut).toEqual([]);
    expect(plan.lowerLimitPicks).toEqual(['ud/low40']);
    expect(plan.members.map((m) => m.entity)).toEqual(['ud/ready', 'ud/low40']);
    const [ready, low] = plan.members;
    for (const y of low?.membership.adm_years ?? []) {
      expect(y.kindergarten_through_5).toBe(40);
      expect(y.estimates).toStrictEqual({ kindergarten_through_5: { how: LOWER_LIMIT_HOW, lowerLimit: true } });
    }
    for (const y of ready?.membership.adm_years ?? []) {
      expect(y.kindergarten_through_5).toBe(100);
      expect('estimates' in y).toBe(false);
    }
  });

  it('in the lower mode the engine labels the answer an estimate and counts the limits', () => {
    const plan = planCombiner(lowerState({ districts: ['ud/ready', 'ud/low40'] }), DATA);
    if (plan.kind !== 'ready') throw new Error('expected a ready plan');
    const result = runCombiner(PARAMETERS, plan.members, plan.options);
    expect(result.lowerLimits.length).toBeGreaterThan(0);
    expect(new Set(result.lowerLimits.map((l) => l.entity))).toEqual(new Set(['ud/low40']));
    expect(result.assumptions.map((a) => a.key)).toContain('adm.lower_limits');
  });

  it('in the lower mode still leaves out the zero-limit district, with the new sentence', () => {
    const plan = planCombiner(lowerState({ districts: ['ud/ready', 'ud/ready-2', 'ud/low0'] }), DATA);
    if (plan.kind !== 'ready') throw new Error('expected a ready plan');
    expect(plan.members.map((m) => m.entity)).toEqual(['ud/ready', 'ud/ready-2']);
    expect(plan.leftOut).toEqual([{ slug: 'ud/low0', name: 'Low Zero', reason: NEW_SENTENCE }]);
    expect(plan.lowerLimitPicks).toEqual([]);
  });

  it('in the published mode returns exactly the members it returned with no mode, with defaults for the new things', () => {
    const picks = ['ud/ready', 'ud/ready-2', 'ud/low40', 'ud/low0'];
    const plain = planCombiner(choices({ districts: picks }), DATA);
    const off = planCombiner({ ...choices({ districts: picks }), lowerLimits: false } as CombinerShareState, DATA);
    expect(off).toStrictEqual(plain);
    if (plain.kind !== 'ready') throw new Error('expected a ready plan');
    expect(plain.lowerLimitPicks).toEqual([]);
    expect(plain.members.map((m) => m.entity)).toEqual(['ud/ready', 'ud/ready-2']);
    for (const m of plain.members) {
      for (const y of m.membership.adm_years) expect('estimates' in y).toBe(false);
    }
    expect(plain.leftOut.map((l) => l.reason)).toEqual([
      'The State hides 2 of its student counts.',
      'The State hides 2 of its student counts.',
    ]);
  });

  it('with nothing hidden, the lower mode returns the same members and no lower-limit picks', () => {
    const off = planCombiner(choices(), DATA);
    const on = planCombiner(lowerState(), DATA);
    if (off.kind !== 'ready' || on.kind !== 'ready') throw new Error('expected ready plans');
    expect(on.members).toStrictEqual(off.members);
    expect(on.options).toStrictEqual(off.options);
    expect(on.lowerLimitPicks).toEqual([]);
  });

  it('the small-school pick must be a district the mode runs', () => {
    const base = { school: 'Tiny', enrollment: '20' };
    const off = planCombiner(choices({ ...base, districts: ['ud/ready', 'ud/ready-2'], schoolIn: 'ud/low40' }), DATA);
    expect(off.kind).toBe('input');
    const on = planCombiner(lowerState({ ...base, districts: ['ud/ready', 'ud/low40'], schoolIn: 'ud/low40' }), DATA);
    expect(on.kind).toBe('ready');
  });
});

describe('review fixes', () => {
  const NOT_AVAILABLE = 'Average daily membership for prekindergarten in 2025 is not available.';
  const TODAY = (n: number) => `The State hides ${n} of its student counts.`;

  it('admScale in the lower mode is null when the only hidden band has a limit of 0 and nothing else is published', () => {
    const nothing = district('ud/nothing', 'Nothing', 'town/nothing', {
      adm_years: [
        {
          year: 2026,
          bands: {
            prekindergarten: { value: null, source: 'not_published' },
            kindergarten_through_5: withheld(0),
            grades_6_through_8: { value: null, source: 'not_published' },
            grades_9_through_12: { value: null, source: 'not_published' },
          },
        },
      ],
      blockers: [WITHHELD_BLOCKER('kindergarten through grade 5', 2026)],
    });
    const data: CombinerData = { ...DATA, districts: { ...DATA.districts, 'ud/nothing': nothing } };
    expect(admScale(['ud/nothing'], data, 'lower_limits')).toBeNull();
    expect(admScale(['ud/nothing'], data)).toBeNull();
  });

  it('keeps today’s sentence in the lower mode for a district whose only blockers are "is not available"', () => {
    const only = district('ud/na', 'NA', 'town/na', { blockers: [NOT_AVAILABLE] });
    expect(blockedReason(only, 'lower_limits')).toBe(blockedReason(only, 'published'));
    expect(blockedReason(only, 'lower_limits')).not.toBe(NEW_SENTENCE);
  });

  it('keeps today’s sentence in the lower mode for one withheld blocker plus one "is not available"', () => {
    const mixed = district('ud/mixed', 'Mixed', 'town/mixed', {
      blockers: [HIDDEN_TWICE[0] as string, NOT_AVAILABLE],
      lower_limit_ok: false,
    });
    expect(blockedReason(mixed, 'lower_limits')).toBe(TODAY(1));
    expect(blockedReason(mixed, 'lower_limits')).not.toBe(NEW_SENTENCE);
  });

  it('keeps today’s sentence in the lower mode for a zero-limit withheld blocker plus the no-spending blocker', () => {
    const zeroNoSpend = district('ud/zns', 'ZNS', 'town/zns', {
      adm_years: years(() => withheld(0)),
      spending: null,
      blockers: [...HIDDEN_TWICE, 'No published education spending.'],
      lower_limit_ok: false,
    });
    expect(blockedReason(zeroNoSpend, 'lower_limits')).toBe(TODAY(2));
  });
});
