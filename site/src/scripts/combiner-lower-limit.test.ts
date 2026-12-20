/**
 * The combiner's count mode, on a small hand-made CombinerData (no
 * model/*.fixtures imports: TS2878). 'published' is the default and must give
 * today's answers; 'lower_limits' fills a hidden grade-band count with its
 * published lower limit, labelled, and never uses a limit of 0.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { mergeParameterSets, runCombiner } from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import {
  blockedCount,
  canLeaveDistricts,
  checkSummary,
  clampOpeningStep,
  countsLeftOut,
  districtNotes,
  districtRows,
  groupRows,
  meterLabel,
  pooledText,
  readyCountText,
  studentsLine,
  suRows,
  togglePick,
} from './combiner-groups.ts';
import { COPY, checkLine, effectiveMode, lowerLimitAvailable } from './combiner-lower-limit.ts';
import { loadLowerLimitFixture } from './fixtures/combiner-lower-limit-fixture.ts';
import { leftOutLine } from './combiner-result.ts';
import type { CombinerShareState } from './combiner-share.ts';
import {
  LOWER_LIMIT_HOW,
  admScale,
  admScaleText,
  admYearsFor,
  studentsFactLabel,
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

/** A state with the switch on. */
const lowerState = (over: Partial<CombinerShareState> = {}): CombinerShareState => ({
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
    // CombinerShareState carries `lowerLimits` now, so the typed state goes in as it is.
    expect(modeOf(choices())).toBe('published');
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
    const plan = planCombiner({ ...two(), lowerLimits: true }, DATA);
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
    const off = planCombiner({ ...choices({ districts: picks }), lowerLimits: false }, DATA);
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

// ---------------------------------------------------------------------------
// Task 5: the picker, the groups and Check take the count mode
// ---------------------------------------------------------------------------

/** DATA plus a second lower-limit district, three study groups and two unions, so order and counts can differ by mode. */
const GDATA: CombinerData = {
  ...DATA,
  districts: {
    ...DATA.districts,
    'ud/low40b': district('ud/low40b', 'Low Forty B', 'town/low40b', {
      su: 'su/a',
      adm_years: years(() => withheld(40)),
      blockers: HIDDEN_TWICE,
      lower_limit_ok: true,
    }),
  },
  towns: {
    ...DATA.towns,
    'town/low40b': { label: 'low40b', cla: 1, cla_source: 'test', published_homestead_rate: 1.5, districts: ['ud/low40b'] },
  },
  sus: {
    'su/a': { label: 'Able Supervisory Union', districts: ['ud/ready', 'ud/low40', 'ud/low0'] },
    'su/b': { label: 'Baker Supervisory Union', districts: ['ud/ready', 'ud/ready-2'] },
    'su/c': { label: 'Cole Supervisory Union', districts: ['ud/low0', 'ud/nocount'] },
  },
  groupings: [
    { number: 1, name: 'Group One', members: ['ud/low40', 'ud/low40b'] },
    { number: 2, name: 'Group Two', members: ['ud/ready', 'ud/ready-2', 'ud/nocount'] },
    { number: 3, name: 'Group Three', members: ['ud/ready', 'ud/low40', 'ud/low0', 'ud/nospend'] },
  ],
};

describe('blockedCount', () => {
  it('counts the districts the mode cannot use', () => {
    // ready, ready-2 usable; low40, low40b only with the switch; low0, nocount, nospend never.
    expect(blockedCount(GDATA)).toBe(5);
    expect(blockedCount(GDATA, 'published')).toBe(5);
    expect(blockedCount(GDATA, 'lower_limits')).toBe(3);
  });
});

describe('groupRows and the count mode', () => {
  const summary = (rows: ReturnType<typeof groupRows>) => rows.map((g) => `${g.number}:${g.ready}/${g.total}`).join(' ');

  it('with no mode and the published mode, gives today’s order and counts and lower 0 everywhere', () => {
    for (const rows of [groupRows(GDATA), groupRows(GDATA, 'published')]) {
      expect(summary(rows)).toBe('2:2/3 3:1/4 1:0/2');
      expect(rows.map((g) => g.canRun)).toEqual([true, false, false]);
      expect(rows.map((g) => 'lower' in g)).toEqual([false, false, false]);
    }
  });

  it('in the lower mode orders by the mode’s ready counts, not the published ones', () => {
    const rows = groupRows(GDATA, 'lower_limits');
    expect(summary(rows)).toBe('1:2/2 2:2/3 3:2/4');
    expect(rows.map((g) => g.canRun)).toEqual([true, true, true]);
  });

  it('counts as lower only the members usable because of the mode, not the ready ones', () => {
    const byNumber = (n: number) => groupRows(GDATA, 'lower_limits').find((g) => g.number === n)!;
    expect(byNumber(1).lower).toBe(2);
    expect('lower' in byNumber(2)).toBe(false);
    expect(byNumber(3).lower).toBe(1);
    expect(byNumber(3).ready).toBe(2);
  });

  it('puts the usable districts first in a group’s names, in the lower mode too', () => {
    const g3 = groupRows(GDATA, 'lower_limits').find((g) => g.number === 3)!;
    expect(g3.names).toBe('Ready, Low Forty, Low Zero and 1 more');
    const g3p = groupRows(GDATA).find((g) => g.number === 3)!;
    expect(g3p.names).toBe('Ready, Low Forty, Low Zero and 1 more');
  });

  it('puts a usable lower-limit district ahead of a zero-limit one in the names line, in member order', () => {
    const data: CombinerData = {
      ...GDATA,
      groupings: [{ number: 4, name: 'Group Four', members: ['ud/low0', 'ud/low40', 'ud/ready', 'ud/nocount'] }],
    };
    expect(groupRows(data, 'lower_limits')[0]!.names).toBe('Low Forty, Ready, Low Zero and 1 more');
    expect(groupRows(data)[0]!.names).toBe('Ready, Low Zero, Low Forty and 1 more');
    expect(groupRows(data, 'published')[0]!.names).toBe('Ready, Low Zero, Low Forty and 1 more');
  });
});

describe('suRows and the count mode', () => {
  it('has no lower key and today’s counts by default and in the published mode', () => {
    for (const rows of [suRows(GDATA, ''), suRows(GDATA, '', 'published')]) {
      expect(rows.map((r) => `${r.slug}:${r.ready}/${r.total}`)).toEqual(['su/a:1/3', 'su/b:2/2', 'su/c:0/2']);
      expect(rows.map((r) => 'lower' in r)).toEqual([false, false, false]);
    }
  });

  it('counts the district that needs the mode as lower, and never a ready one (a 0 is left off)', () => {
    const rows = suRows(GDATA, '', 'lower_limits');
    expect(rows.map((r) => `${r.slug}:${r.ready}/${r.total}:${r.lower ?? 'none'}`)).toEqual([
      'su/a:2/3:1',
      'su/b:2/2:none',
      'su/c:0/2:none',
    ]);
    expect(rows.map((r) => 'lower' in r)).toEqual([true, false, false]);
  });
});

describe('districtRows and the count mode', () => {
  const all = { query: '', showBlocked: true };
  const row = (slug: string, opts: Parameters<typeof districtRows>[1] = all) => districtRows(GDATA, opts).find((r) => r.slug === slug)!;

  it('by default and in the published mode: lowerLimit false, canUseLower true only for a lower-limit district', () => {
    for (const opts of [all, { ...all, mode: 'published' as const }]) {
      const rows = districtRows(GDATA, opts);
      expect(rows.every((r) => r.lowerLimit === false)).toBe(true);
      expect(rows.filter((r) => r.canUseLower).map((r) => r.slug)).toEqual(['ud/low40', 'ud/low40b']);
    }
    expect(row('ud/low40')).toMatchObject({ ready: false, reason: 'The State hides 2 of its student counts.' });
  });

  it('lists a lower-limit district only with “show blocked” in the published mode', () => {
    expect(districtRows(GDATA, { query: '', showBlocked: false }).map((r) => r.slug)).toEqual(['ud/ready', 'ud/ready-2']);
  });

  it('in the lower mode: a lower-limit district is ready with no reason, tagged, and not offered the hint', () => {
    const opts = { ...all, mode: 'lower_limits' as const };
    expect(row('ud/low40', opts)).toMatchObject({ ready: true, reason: null, lowerLimit: true, canUseLower: false });
    expect(row('ud/ready', opts)).toMatchObject({ ready: true, reason: null, lowerLimit: false, canUseLower: false });
  });

  it('in the lower mode lists lower-limit districts without “show blocked”', () => {
    const rows = districtRows(GDATA, { query: '', showBlocked: false, mode: 'lower_limits' });
    expect(rows.map((r) => r.slug)).toEqual(['ud/low40', 'ud/low40b', 'ud/ready', 'ud/ready-2']);
  });

  it('in the lower mode the left-out district gets the mode’s reason, and the others keep today’s', () => {
    const opts = { ...all, mode: 'lower_limits' as const };
    expect(row('ud/low0', opts)).toMatchObject({ ready: false, lowerLimit: false, canUseLower: false, reason: NEW_SENTENCE });
    expect(row('ud/nocount', opts).reason).toBe('The State has no student count for it.');
    expect(row('ud/nospend', opts).reason).toBe('The State has no education spending figure for it.');
  });

  it('a district with nothing blocking it is never a lower-limit district, even if flagged', () => {
    const flagged: CombinerData = {
      ...GDATA,
      districts: { ...GDATA.districts, 'ud/ready': { ...d('ud/ready'), lower_limit_ok: true } },
    };
    for (const mode of ['published', 'lower_limits'] as const) {
      const r = districtRows(flagged, { query: '', showBlocked: true, mode }).find((x) => x.slug === 'ud/ready')!;
      expect(r).toMatchObject({ ready: true, lowerLimit: false, canUseLower: false });
    }
  });
});

describe('districtNotes, readyCountText and meterLabel', () => {
  const base = { suName: 'Able Supervisory Union', towns: 2 };

  it('districtNotes keeps today’s lines with three fields, or with canUseLower false', () => {
    expect(districtNotes({ ...base, reason: null })).toEqual(['Able Supervisory Union, 2 towns']);
    expect(districtNotes({ ...base, reason: null, canUseLower: false })).toEqual(['Able Supervisory Union, 2 towns']);
    expect(districtNotes({ ...base, reason: 'The State hides 2 of its student counts.', canUseLower: false })).toEqual([
      'Able Supervisory Union, 2 towns',
      'Can’t be combined yet. The State hides 2 of its student counts.',
    ]);
  });

  it('districtNotes adds the picker hint when canUseLower is true', () => {
    expect(districtNotes({ ...base, reason: 'The State hides 2 of its student counts.', canUseLower: true })).toEqual([
      'Able Supervisory Union, 2 towns',
      'Can’t be combined yet. The State hides 2 of its student counts.',
      COPY.pickerHint,
    ]);
  });

  it('readyCountText is today’s line unless some districts need the mode', () => {
    expect(readyCountText({ ready: 3, total: 8 })).toBe('3 of 8 can run');
    expect(readyCountText({ ready: 3, total: 8, lower: 0 })).toBe('3 of 8 can run');
    expect(readyCountText({ ready: 3, total: 8, lower: 2 })).toBe(COPY.startCount({ ready: 3, total: 8, lower: 2 }));
    expect(readyCountText({ ready: 3, total: 8, lower: 2 })).toBe('3 of 8 can run, 2 with lowest counts');
  });

  it('meterLabel keeps its words, and counts the mode’s ready districts as combined', () => {
    expect(meterLabel({ ready: 3, total: 8 })).toBe('3 of 8 districts can be combined');
    expect(meterLabel({ ready: 1, total: 1 })).toBe('1 of 1 district can be combined');
    expect(meterLabel({ ready: 3, total: 8, lower: 2 })).toBe('3 of 8 districts can be combined');
  });
});

describe('checkSummary and the count mode', () => {
  const PICKS = ['ud/ready', 'ud/low40', 'ud/low0'];

  it('by default and in the published mode: low-40 is left out, and there is no lowerLimit key', () => {
    for (const s of [checkSummary(PICKS, GDATA), checkSummary(PICKS, GDATA, 'published')]) {
      expect(s.ready).toEqual(['ud/ready']);
      expect(s.leftOut.map((l) => l.slug)).toEqual(['ud/low40', 'ud/low0']);
      expect(s.leftOut[0]?.reason).toBe('The State hides 2 of its student counts.');
      expect('lowerLimit' in s).toBe(false);
      expect(Object.keys(s).sort()).toEqual(['leftOut', 'pooledStudents', 'ready', 'students', 'towns']);
      expect(s.pooledStudents).toBe(200);
    }
  });

  it('in the lower mode: low-40 is ready with a labelled line, low-0 is left out with the new sentence', () => {
    const s = checkSummary(PICKS, GDATA, 'lower_limits');
    expect(s.ready).toEqual(['ud/ready', 'ud/low40']);
    expect(s.leftOut).toEqual([{ slug: 'ud/low0', name: 'Low Zero', reason: NEW_SENTENCE }]);
    expect(s.lowerLimit).toEqual([{ slug: 'ud/low40', name: 'Low Forty', line: checkLine(d('ud/low40'), GDATA) }]);
    expect(s.lowerLimit?.[0]?.line).toContain('the State hid 2 of its student counts');
    expect(s.towns).toBe(2);
  });

  it('in the lower mode the student counts add the limit, and say so only for the lower-limit district', () => {
    const s = checkSummary(PICKS, GDATA, 'lower_limits');
    expect(s.students.map((x) => [x.slug, x.count])).toEqual([['ud/ready', 200], ['ud/low40', 140]]);
    expect(s.pooledStudents).toBe(340);
    // Published: the hidden band adds nothing, so the same district would count 100.
    expect(admScale(['ud/low40'], GDATA)?.students).toBe(100);
  });

  it('in the lower mode with nothing hidden among the picks: no lowerLimit key', () => {
    expect('lowerLimit' in checkSummary(['ud/ready', 'ud/ready-2'], GDATA, 'lower_limits')).toBe(false);
  });

  it('lists the lower-limit lines in pick order, not data order', () => {
    // 'ud/low40' comes before 'ud/low40b' in the data; the picks name them the other way round.
    const s = checkSummary(['ud/low40b', 'ud/ready', 'ud/low40'], GDATA, 'lower_limits');
    expect(s.ready).toEqual(['ud/low40b', 'ud/ready', 'ud/low40']);
    expect(s.lowerLimit?.map((l) => l.slug)).toEqual(['ud/low40b', 'ud/low40']);
    expect(s.lowerLimit?.map((l) => l.name)).toEqual(['Low Forty B', 'Low Forty']);
  });

  it('counts a repeated lower-limit pick once', () => {
    const s = checkSummary(['ud/low40', 'ud/low40', 'ud/ready'], GDATA, 'lower_limits');
    expect(s.ready).toEqual(['ud/low40', 'ud/ready']);
    expect(s.lowerLimit?.map((l) => l.slug)).toEqual(['ud/low40']);
  });

  it('the new reason sentence still shows “What does that mean?”', () => {
    const lower = checkSummary(['ud/low0'], GDATA, 'lower_limits').leftOut;
    expect(lower[0]?.reason).toBe(NEW_SENTENCE);
    expect(countsLeftOut(lower)).toBe(true);
  });
});

describe('the picker’s gates and the count mode', () => {
  const LOW = ['ud/ready', 'ud/low40'];

  it('canLeaveDistricts needs two usable picks in the mode', () => {
    expect(canLeaveDistricts(LOW, GDATA)).toBe(false);
    expect(canLeaveDistricts(LOW, GDATA, 'published')).toBe(false);
    expect(canLeaveDistricts(LOW, GDATA, 'lower_limits')).toBe(true);
    expect(canLeaveDistricts(['ud/ready', 'ud/ready-2'], GDATA)).toBe(true);
  });

  it('clampOpeningStep takes the mode: a link past step 2 with one usable pick opens at step 2 only in the published mode', () => {
    expect(clampOpeningStep(3, LOW, GDATA)).toBe(1);
    expect(clampOpeningStep(3, LOW, GDATA, 'published')).toBe(1);
    expect(clampOpeningStep(3, LOW, GDATA, 'lower_limits')).toBe(3);
    expect(clampOpeningStep(1, [], GDATA, 'lower_limits')).toBe(1);
    expect(clampOpeningStep(0, [], GDATA, 'lower_limits')).toBe(0);
  });

  it('togglePick adds a lower-limit district only in the lower mode', () => {
    expect(togglePick(['ud/ready'], 'ud/low40', GDATA)).toEqual(['ud/ready']);
    expect(togglePick(['ud/ready'], 'ud/low40', GDATA, 'published')).toEqual(['ud/ready']);
    expect(togglePick(['ud/ready'], 'ud/low40', GDATA, 'lower_limits')).toEqual(['ud/ready', 'ud/low40']);
  });

  it('togglePick never adds a zero-limit district, and takes any picked district out in either mode', () => {
    expect(togglePick(['ud/ready'], 'ud/low0', GDATA, 'lower_limits')).toEqual(['ud/ready']);
    expect(togglePick(['ud/ready', 'ud/low40'], 'ud/low40', GDATA)).toEqual(['ud/ready']);
    expect(togglePick(['ud/ready', 'ud/low40'], 'ud/low40', GDATA, 'lower_limits')).toEqual(['ud/ready']);
  });
});

describe('leftOutLine and the count mode', () => {
  const G3 = { kind: 'group', number: 3 } as const;
  const picks = GDATA.groupings[2]!.members;

  it('is null in the published mode when fewer than two can be combined, and says so in the lower mode', () => {
    expect(leftOutLine(picks, GDATA, G3, true)).toBeNull();
    expect(leftOutLine(picks, GDATA, G3, true, 'published')).toBeNull();
    expect(leftOutLine(picks, GDATA, G3, true, 'lower_limits')).toBe(
      'These rates are for the 2 districts that can be combined, not all 4 in Group 3.',
    );
    expect(leftOutLine(picks, GDATA, G3, false, 'lower_limits')).toBe(
      'Only the 2 districts that can be combined are used here, not all 4 in Group 3.',
    );
  });

  it('is null in the lower mode when every member can be combined', () => {
    expect(leftOutLine(GDATA.groupings[0]!.members, GDATA, { kind: 'group', number: 1 }, true, 'lower_limits')).toBeNull();
  });
});

describe('the real data and the count mode', () => {
  const file = fileURLToPath(new URL('../generated/combiner.json', import.meta.url));
  const SKIP = 'site/src/generated/combiner.json is missing: run `npm run build:data` to test the real count mode';
  const load = (ctx: { skip: (message: string) => never }): CombinerData => {
    if (!existsSync(file)) ctx.skip(SKIP);
    return JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
  };

  it('blockedCount is 0 in both modes (no real district needs the lowest counts now)', (ctx) => {
    // Was 11 / 11 / 11 (P1): those 11 are not listed now (Q28/Q32), and every listed district can be combined.
    const data = load(ctx);
    expect(blockedCount(data)).toBe(0);
    expect(blockedCount(data, 'published')).toBe(0);
    expect(blockedCount(data, 'lower_limits')).toBe(0);
  });

  it('lists the groups in the lower mode’s order with its ready counts; 17 can run', (ctx) => {
    const rows = groupRows(load(ctx), 'lower_limits');
    expect(rows.map((g) => g.number)).toEqual([1, 2, 4, 5, 7, 8, 9, 10, 11, 12, 13, 15, 17, 18, 19, 20, 3, 14]);
    expect(rows.map((g) => `${g.number}:${g.ready}/${g.total}`).join(' ')).toBe(
      '1:3/3 2:8/8 4:4/4 5:7/7 7:6/6 8:6/6 9:8/8 10:7/7 11:6/6 12:16/16 13:3/3 15:9/9 17:7/7 18:3/3 19:5/5 20:6/6 3:12/13 14:1/1',
    );
    expect(rows.filter((g) => g.canRun)).toHaveLength(17);
    expect('lower' in rows.find((g) => g.number === 17)!).toBe(false);
  });

  it('the published mode still gives today’s order and no lower key on any group or union', (ctx) => {
    const data = load(ctx);
    const rows = groupRows(data);
    expect(rows.map((g) => g.number)).toEqual([1, 2, 4, 5, 7, 8, 9, 10, 11, 12, 13, 15, 17, 18, 19, 20, 3, 14]);
    expect(rows.some((g) => 'lower' in g)).toBe(false);
    expect(suRows(data, '').some((r) => 'lower' in r)).toBe(false);
  });

  it('a group’s lower count is what the mode adds to its published ready count, and absent when that is 0', (ctx) => {
    const data = load(ctx);
    const published = new Map(groupRows(data).map((g) => [g.number, g.ready]));
    for (const g of groupRows(data, 'lower_limits')) {
      const added = g.ready - (published.get(g.number) as number);
      if (added === 0) expect('lower' in g).toBe(false);
      else expect(g.lower).toBe(added);
    }
  });

  it('checks Group 3 in the lower mode as 12 ready and 1 left out, with no lower-limit pick left to line up', (ctx) => {
    // With AOE's long-term counts no Group 3 district needs the lowest counts, so the lower mode
    // checks the group as the published mode does. The Check lines for lower-limit picks are pinned
    // on the frozen FY2026 fixture (combiner-lower-limit-copy.test.ts) and on DATA above.
    const data = load(ctx);
    const members = data.groupings.find((g) => g.number === 3)!.members;
    const s = checkSummary(members, data, 'lower_limits');
    expect(s.ready).toHaveLength(12);
    expect(s.leftOut.map((l) => l.slug)).toEqual(['town/somerset']);
    const viaMode = s.ready.filter((slug) => (data.districts[slug]?.blockers.length ?? 0) > 0);
    expect(viaMode).toEqual([]);
    expect('lowerLimit' in s).toBe(false);
    expect('lowerLimit' in checkSummary(members, data)).toBe(false);
    expect(checkSummary(members, data).ready).toHaveLength(12);
  });

  it('togglePick adds a lower-limit district only in the lower mode, on the frozen FY2026 inputs', () => {
    // The real data no longer flags any district, so this runs on the frozen fixture (see its loader).
    const data = loadLowerLimitFixture();
    const slug = Object.keys(data.districts).find((s) => data.districts[s]?.lower_limit_ok === true) as string;
    expect(togglePick([], slug, data)).toEqual([]);
    expect(togglePick([], slug, data, 'lower_limits')).toEqual([slug]);
  });

  it('clampOpeningStep(7, [], data, lower) is 1', (ctx) => {
    expect(clampOpeningStep(7, [], load(ctx), 'lower_limits')).toBe(1);
  });

  it('leftOutLine for Group 3 says 12 of 13 in both modes', (ctx) => {
    const data = load(ctx);
    const members = data.groupings.find((g) => g.number === 3)!.members;
    const g3 = { kind: 'group', number: 3 } as const;
    expect(leftOutLine(members, data, g3, true, 'lower_limits')).toBe(
      'These rates are for the 12 districts that can be combined, not all 13 in Group 3.',
    );
    expect(leftOutLine(members, data, g3, true)).toBe(
      'These rates are for the 12 districts that can be combined, not all 13 in Group 3.',
    );
  });
});

describe('“as published” goes when the scale is a floor', () => {
  const FLOOR = { students: 340, year: 2026, complete: false };
  const WHOLE = { students: 200, year: 2026, complete: true };

  it('the scale line drops “as published” for an incomplete scale in the lower mode, and says it is a floor', () => {
    const text = admScaleText(FLOOR, 'lower_limits');
    expect(text).not.toContain('as published');
    expect(text).toContain('at least 340 students in all (average daily membership, FY2026)');
    expect(text).toContain('the real number is higher');
  });

  it('the scale line is today’s text in the published mode, and for a complete scale in either mode', () => {
    expect(admScaleText(FLOOR)).toBe(admScaleText(FLOOR, 'published'));
    expect(admScaleText(FLOOR)).toContain('FY2026, as published)');
    expect(admScaleText(WHOLE, 'lower_limits')).toBe(admScaleText(WHOLE));
    expect(admScaleText(WHOLE)).toContain('about 200 students in all (average daily membership, FY2026, as published)');
  });

  it('the Result fact label drops “, as published” only for an incomplete scale in the lower mode', () => {
    expect(studentsFactLabel(2026, FLOOR, 'lower_limits')).toBe('Students, FY2026 (average daily membership)');
    expect(studentsFactLabel(2026, WHOLE, 'lower_limits')).toBe('Students, FY2026 (average daily membership, as published)');
    expect(studentsFactLabel(2026, FLOOR, 'published')).toBe('Students, FY2026 (average daily membership, as published)');
    expect(studentsFactLabel(2026, null, 'lower_limits')).toBe('Students, FY2026 (average daily membership, as published)');
  });
});

describe('Check says “at least” when a count is a lowest count', () => {
  const LOWER = checkSummary(['ud/ready', 'ud/low40'], GDATA, 'lower_limits');
  const PUBLISHED = checkSummary(['ud/ready', 'ud/ready-2'], GDATA, 'published');

  it('the pooled text starts “Pooled: at least ” when a lowest count is in the pick', () => {
    expect(pooledText(LOWER)).toBe('Pooled: at least 340 students');
  });

  it('the lower-limit district’s students text starts “at least ”, and the other district’s does not', () => {
    expect(studentsLine(LOWER, 'ud/low40')).toBe('at least 140 students');
    expect(studentsLine(LOWER, 'ud/ready')).toBe('200 students');
  });

  it('in the lower mode with nothing hidden, both texts are today’s text', () => {
    const none = checkSummary(['ud/ready', 'ud/ready-2'], GDATA, 'lower_limits');
    expect(pooledText(none)).toBe(`Pooled: ${none.pooledStudents?.toLocaleString('en-US')} students`);
    expect(studentsLine(none, 'ud/ready')).toBe('200 students');
  });

  it('in the published mode both texts are today’s text', () => {
    expect(pooledText(PUBLISHED)?.startsWith('Pooled: at least')).toBe(false);
    expect(pooledText(PUBLISHED)).toBe(`Pooled: ${PUBLISHED.pooledStudents?.toLocaleString('en-US')} students`);
    expect(studentsLine(PUBLISHED, 'ud/ready')).toBe('200 students');
  });

  it('a lowest-count district with no count never reads “at least no student count”', () => {
    const s = { ...LOWER, students: [{ slug: 'ud/low40', name: 'Low Forty', count: null }] };
    expect(studentsLine(s, 'ud/low40')).toBe('no student count on file');
  });
});

describe('the switch is offered only when some district needs it (Q34)', () => {
  const noneFlagged: CombinerData = {
    ...DATA,
    districts: Object.fromEntries(Object.entries(DATA.districts).map(([slug, d]) => [slug, { ...d, lower_limit_ok: false }])),
  };

  it('lowerLimitAvailable is false on data where no district is flagged, and true when one is', () => {
    expect(Object.values(DATA.districts).some((d) => d.blockers.length > 0 && d.lower_limit_ok === true)).toBe(true);
    expect(lowerLimitAvailable(DATA)).toBe(true);
    expect(lowerLimitAvailable(noneFlagged)).toBe(false);
    // A flag on a district with no blockers does not count: nothing needs the switch.
    const flaggedButReady: CombinerData = {
      ...noneFlagged,
      districts: { ...noneFlagged.districts, x: { ...Object.values(noneFlagged.districts)[0]!, blockers: [], lower_limit_ok: true } },
    };
    expect(lowerLimitAvailable(flaggedButReady)).toBe(false);
  });

  it('effectiveMode ignores a link’s lowerLimits when the switch is unavailable', () => {
    expect(effectiveMode({ lowerLimits: true }, DATA)).toBe('lower_limits');
    expect(effectiveMode({}, DATA)).toBe('published');
    expect(effectiveMode({ lowerLimits: true }, noneFlagged)).toBe('published');
    expect(effectiveMode({ lowerLimits: false }, noneFlagged)).toBe('published');
    // planCombiner reads it too: a link with the switch on runs in the published mode.
    const state = choices({ lowerLimits: true, districts: Object.keys(noneFlagged.districts) });
    const plan = planCombiner(state, noneFlagged);
    const published = planCombiner({ ...state, lowerLimits: false }, noneFlagged);
    expect(plan).toEqual(published);
  });
});
