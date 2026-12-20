/**
 * The combiner's Result table and step 9 (the new formula), without a DOM.
 *
 * The Result table lists the ticked towns and every town that can't be shown
 * (with the engine's reason). Step 9 draws the card from the open tab's town
 * and one row per ticked town. The FY2025 box follows the picks until the
 * visitor types in it, and a link carries it only when it differs from the
 * members' sum. The left-out line names the group or union the picks are.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  FOUNDATION_YEARS,
  exampleDeflator,
  exampleFoundationParameters,
  formatValue,
  mergeParameterSets,
  runCombiner,
  SHARED_TOWN_TODAY_NOTE,
  type CombinerMember,
  type CombinerOptions,
  type CombinerResult,
  type DeflatorRecord,
  type MembershipInput,
} from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import type { PrefillSpending } from './adm-prefill.ts';
import { COMBINER_CARD_OPTIONS, combinerFy2025, foundationForTowns, foundationTownRows } from './combiner-foundation.ts';
import {
  FY2025_MISSING,
  NO_TOWN_NEEDS,
  cardBuild,
  combinerBoxValues,
  compareLinkFields,
  compareRows,
  districtTodayText,
  fy2025Fill,
  fy2025LinkNote,
  fy2025TouchedAfter,
  leftOutLine,
  linkedFy2025,
  linkedValue,
  noTownCard,
  pickOrigin,
  planCardModel,
  resultRows,
  resultTableView,
  sharedTodayLine,
  shownTownsText,
  step9View,
} from './combiner-result.ts';
import { suRows } from './combiner-groups.ts';
import { decodeCombiner, encodeCombiner, type CombinerShareState } from './combiner-share.ts';
import { COMBINER_MAPS, COMBINER_STEP_SET, withCardBoxes } from './combiner-steps.ts';
import { carryTicks, noTownText, pickerTowns, planLines } from './combiner-strips.ts';
import { MIN_DISTRICTS_MESSAGE, isListed, planCombiner, rateText, townDistricts, type CombinerData, type CombinerDistrict } from './combiner-view.ts';
import { loadLowerLimitFixture } from './fixtures/combiner-lower-limit-fixture.ts';
import { FIXTURE_SHARED } from './report/fixtures.ts';
import { DASH, EARLIER_STEP_NEEDS, cardModel } from './foundation-card.ts';
import { trimDeflator } from './foundation-data.ts';
import { stepRows } from './wizard/formula.ts';
import { mathMarkup } from './wizard/math-view.ts';
import type { PickerTown } from './wizard/town-picker.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PARAMETER_DIR = join(HERE, '..', '..', '..', 'model', 'parameters');
const FY2026 = loadParameterFile(join(PARAMETER_DIR, 'fy2026.yaml'));
const SIGNED_FOUNDATION = loadParameterFile(join(PARAMETER_DIR, 'fy2030-foundation.yaml'));
const NOTHING_BLANK: ReadonlySet<string> = new Set();

// ---------------------------------------------------------------------------
// The Result table
// ---------------------------------------------------------------------------

const town = (slug: string, reason: string | null = null): PickerTown => ({ slug, label: slug, cla: reason === null ? 0.9 : null, reason });
/** Two towns that can be shown, one taxed by two districts, one with no CLA. */
const TOWNS: PickerTown[] = [town('a'), town('b'), town('blend', 'it is taxed by two districts'), town('no-cla', 'no CLA')];
const ROWS = TOWNS.map((t) => ({ town: t.slug }));

describe('resultRows: the ticked towns, and every town that cannot be shown', () => {
  it('drops an unticked town; keeps the towns with a reason (never tabs, never ticked)', () => {
    expect(resultRows(ROWS, TOWNS, new Set(['a'])).map((r) => r.town)).toEqual(['a', 'blend', 'no-cla']);
    expect(resultRows(ROWS, TOWNS, new Set(['b'])).map((r) => r.town)).toEqual(['b', 'blend', 'no-cla']);
  });

  it('keeps every row, in the result’s order, when every town is ticked', () => {
    expect(resultRows(ROWS, TOWNS, new Set(['b', 'a']))).toEqual(ROWS);
  });

  it('keeps every row when no town can be ticked (each one has a reason)', () => {
    const none = [town('x', 'two districts'), town('y', 'two districts')];
    expect(resultRows(none.map((t) => ({ town: t.slug })), none, new Set()).map((r) => r.town)).toEqual(['x', 'y']);
  });

  it('keeps a row the picker does not list (never drops a town it knows nothing about)', () => {
    expect(resultRows([{ town: 'other' }], TOWNS, new Set(['a']))).toEqual([{ town: 'other' }]);
  });

  it('“Showing N of M towns” only while some are left out', () => {
    expect(shownTownsText(3, 4)).toBe('Showing 3 of 4 towns. Change this in “Which towns do you want to see?”');
    expect(shownTownsText(4, 4)).toBeNull();
    expect(shownTownsText(0, 0)).toBeNull();
  });
});

describe('towns every serving district joins (Q30)', () => {
  const NOTE = SHARED_TOWN_TODAY_NOTE;
  const THREE: CombinerData = {
    ...FIXTURE_SHARED,
    districts: { ...FIXTURE_SHARED.districts, 'ud/withheld-2': { ...FIXTURE_SHARED.districts['ud/withheld-2']!, towns: ['town/delta', 'town/epsilon'] } },
    towns: { ...FIXTURE_SHARED.towns, 'town/epsilon': { ...FIXTURE_SHARED.towns['town/epsilon']!, districts: ['town/alpha', 'ud/beta-1', 'ud/withheld-2'] } },
  };

  it('districtTodayText names both districts for a shared town', () => {
    expect(districtTodayText({ town: 'town/epsilon', district: 'town/alpha', todayNote: NOTE }, FIXTURE_SHARED)).toBe(
      'Alpha and Beta Unified Union School District #1',
    );
    // Three districts read as a list.
    expect(districtTodayText({ town: 'town/epsilon', district: 'town/alpha', todayNote: NOTE }, THREE)).toBe(
      'Alpha, Beta Unified Union School District #1 and Withheld Union School District #2',
    );
    // A row with no note names its one district, as before.
    expect(districtTodayText({ town: 'town/beta', district: 'ud/beta-1' }, FIXTURE_SHARED)).toBe('Beta Unified Union School District #1');
    // A refused shared town (no note) also keeps the one district its row names.
    expect(districtTodayText({ town: 'town/epsilon', district: 'town/alpha' }, FIXTURE_SHARED)).toBe('Alpha');
  });

  it('districtTodayText leaves out a not-listed district', () => {
    const marked: CombinerData = { ...THREE, not_listed: [{ entity: 'ud/withheld-2', why: 'interstate' }] };
    expect(districtTodayText({ town: 'town/epsilon', district: 'town/alpha', todayNote: NOTE }, marked)).toBe(
      'Alpha and Beta Unified Union School District #1',
    );
  });

  it('sharedTodayLine lists the shared towns, and is null when there are none', () => {
    const shared = { town: 'town/epsilon', district: 'town/alpha', todayNote: NOTE };
    const plain = { town: 'town/alpha', district: 'town/alpha' };
    expect(sharedTodayLine([plain, shared], FIXTURE_SHARED)).toBe(
      'Rate today is left blank for Epsilon. Today this town pays school tax to more than one district.',
    );
    expect(sharedTodayLine([shared, plain, { town: 'town/beta', district: 'ud/beta-1', todayNote: NOTE }, { town: 'town/delta', district: 'ud/withheld-2', todayNote: NOTE }], FIXTURE_SHARED)).toBe(
      'Rate today is left blank for Epsilon, Beta and Delta. Today each of these towns pays school tax to more than one district.',
    );
    expect(sharedTodayLine([plain], FIXTURE_SHARED)).toBeNull();
    expect(sharedTodayLine([], FIXTURE_SHARED)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Step 9 on small fixtures
// ---------------------------------------------------------------------------

function district(entity: string, scale: number): MembershipInput {
  return {
    entity,
    adm_years: [
      { fiscal_year: 2025, prekindergarten: 10 * scale, kindergarten_through_5: 100 * scale, grades_6_through_8: 60 * scale, grades_9_through_12: 40 * scale },
      { fiscal_year: 2026, prekindergarten: 20 * scale, kindergarten_through_5: 200 * scale, grades_6_through_8: 100 * scale, grades_9_through_12: 80 * scale },
    ],
    state_placed_fte: 5,
    poverty_185_fpl: 40,
    english_learners: 8,
    persons_per_square_mile: 120,
    small_schools: [],
    source: 'test fixture',
  };
}

function member(entity: string, scale: number, spending: number, towns: ReadonlyArray<readonly [string, number | null]>): CombinerMember {
  return {
    entity,
    membership: district(entity, scale),
    education_spending: spending,
    act84_decrease: 0,
    towns: towns.map(([slug, cla]) => ({ town: slug, cla, cla_source: 'test fixture' })),
  };
}

const OPTIONS: CombinerOptions = {
  consolidation_factor: 1,
  pooled_act84_decrease: 0,
  pooled_persons_per_square_mile: 120,
  statewide_average_per_pupil: 10_000,
  town_districts: {},
};

/** Two districts, three towns (three CLAs) and a town with no CLA. */
function pool(): CombinerResult {
  return runCombiner(
    mergeParameterSets(FY2026, exampleFoundationParameters()),
    [
      member('ud/a', 1, 5_000_000, [['town/a', 0.8], ['town/a2', 1.05]]),
      member('ud/b', 2, 11_000_000, [['town/b', 1.1], ['town/no-cla', null]]),
    ],
    OPTIONS,
  );
}
const BOXES = { fy2025Spending: 15_000_000, statewideRate: 1.0, supplementalYield: 10_000 };

describe('step 9: the card’s town and the per-town rows', () => {
  const result = pool();
  const found = foundationForTowns(result, { boxes: BOXES, series: exampleDeflator() });

  it('draws the card from the open tab’s town; with no town open, from the district-wide build', () => {
    expect(cardBuild(found, 'town/a2')).toBe(found.towns[1]!.foundation);
    expect(cardBuild(found, 'town/b')).toBe(found.towns[2]!.foundation);
    expect(cardBuild(found, null)).toBe(found.district);
    expect(cardBuild(found, 'town/unknown')).toBe(found.district);
  });

  it('the open town sets the card’s rate lines; the payment and limit are the same for every town', () => {
    const a = cardModel(cardBuild(found, 'town/a')!, 2034, NOTHING_BLANK, COMBINER_CARD_OPTIONS);
    const b = cardModel(cardBuild(found, 'town/b')!, 2034, NOTHING_BLANK, COMBINER_CARD_OPTIONS);
    const text = (m: typeof a, id: string) => m.lines.find((l) => l.id === id)?.text;
    expect(text(a, 'payment')).toBe(text(b, 'payment'));
    expect(text(a, 'limit')).toBe(text(b, 'limit'));
    expect(a.foundationText).not.toBe(b.foundationText);
    expect(a.foundationText).toBe(formatValue(found.towns[0]!.foundation.years[2034].billedRate.value, 'rate_per_100'));
  });

  it('one row per ticked town, in the result’s order, the same as foundationTownRows gives for that town', () => {
    const all = foundationTownRows(result, found, 2032);
    const rows = compareRows(result, found, 2032, new Set(['town/b', 'town/a']));
    expect(rows.map((r) => r.town)).toEqual(['town/a', 'town/b']);
    expect(rows).toEqual([all[0], all[2]]);
  });

  it('no row for an unticked town, nor for a town with no CLA (it is never ticked)', () => {
    const ticks = carryTicks(new Set(), new Set(), pickerTowns(result, { fiscal_year: 2026, districts: {}, towns: {}, sus: {}, groupings: [] }));
    expect([...ticks].sort()).toEqual(['town/a', 'town/a2', 'town/b']);
    expect(compareRows(result, found, 2034, ticks).map((r) => r.town)).toEqual(['town/a', 'town/a2', 'town/b']);
    expect(compareRows(result, found, 2034, new Set())).toEqual([]);
  });

  it('reads the combiner’s three boxes by /model/’s rule: a blank statewide rate is the base rate', () => {
    const boxes: Record<string, string> = { 'combiner-fy2025': '15000000', 'combiner-frate': '1.2', 'combiner-fyield': '9000' };
    const asked: string[] = [];
    const read = (id: string): string | null => {
      asked.push(id);
      return boxes[id] ?? null;
    };
    expect(combinerBoxValues(read, 1)).toEqual({ fy2025Spending: 15_000_000, statewideRate: 1.2, supplementalYield: 9000 });
    expect(asked.sort()).toEqual(['combiner-frate', 'combiner-fy2025', 'combiner-fyield']);
    boxes['combiner-frate'] = '';
    boxes['combiner-fyield'] = '';
    expect(combinerBoxValues(read, 1)).toEqual({ fy2025Spending: 15_000_000, statewideRate: 1, supplementalYield: null });
    expect(combinerBoxValues(() => null, null)).toEqual({ fy2025Spending: null, statewideRate: null, supplementalYield: null });
  });
});

// ---------------------------------------------------------------------------
// The FY2025 box
// ---------------------------------------------------------------------------

describe('the FY2025 box: follows the picks until the visitor types in it', () => {
  const SUM = { value: 172_393_810, note: 'from the AOE figures for FY2025, added up for 7 districts' };
  const AOE = 'Agency of Education (AOE)';

  it('untouched: the sum and its own note, AOE spelled out; with no sum, blank and why', () => {
    expect(fy2025Fill(false, SUM, 7)).toEqual({ value: '172393810', note: `from the ${AOE} figures for FY2025, added up for 7 districts` });
    expect(fy2025Fill(false, SUM, 1).note).toBe(`from the ${AOE} figures for FY2025, added up for 1 district`);
    expect(fy2025Fill(false, null, 7)).toEqual({ value: '', note: FY2025_MISSING });
    expect(FY2025_MISSING).toBe(`Not every district has an ${AOE} figure for FY2025, so this box starts blank.`);
  });

  it('typed in: the box is kept (value null); the note gives the sum to compare, or why there is none', () => {
    expect(fy2025Fill(true, SUM, 7)).toEqual({ value: null, note: `The ${AOE} figures for FY2025 add up to $172,393,810.` });
    expect(fy2025Fill(true, null, 7)).toEqual({ value: null, note: FY2025_MISSING });
  });

  it('every note says AOE only with its full name', () => {
    for (const fill of [fy2025Fill(false, SUM, 7), fy2025Fill(true, SUM, 7), fy2025Fill(false, null, 7)]) {
      expect(fill.note.replaceAll(AOE, '')).not.toMatch(/AOE/);
    }
  });

  it('a run of pick changes: the box follows them, then keeps what was typed', () => {
    let box = '';
    let touched = false;
    const picksChange = (sum: typeof SUM | null): void => {
      box = fy2025Fill(touched, sum, 7).value ?? box;
    };
    picksChange(SUM);
    expect(box).toBe('172393810');
    picksChange(null);
    expect(box).toBe('');
    picksChange({ value: 1_000, note: 'x' });
    expect(box).toBe('1000');
    box = '2500';
    touched = fy2025TouchedAfter(touched, { kind: 'typed' });
    picksChange(SUM);
    expect(box).toBe('2500');
    picksChange(null);
    expect(box).toBe('2500');
  });

  it('touched: by a keystroke in the box, or by a link with a number (even one equal to the sum); never undone', () => {
    expect(fy2025TouchedAfter(false, { kind: 'typed' })).toBe(true);
    expect(fy2025TouchedAfter(false, { kind: 'link', value: '5000000' })).toBe(true);
    // An old link whose figure is the sum is still an explicit number: it stays fixed as the picks change.
    expect(fy2025TouchedAfter(false, { kind: 'link', value: '172393810' })).toBe(true);
    expect(fy2025TouchedAfter(false, { kind: 'link', value: undefined })).toBe(false);
    expect(fy2025TouchedAfter(false, { kind: 'link', value: ' ' })).toBe(false);
    expect(fy2025TouchedAfter(false, { kind: 'link', value: 'lots' })).toBe(false);
    expect(fy2025TouchedAfter(true, { kind: 'link', value: undefined })).toBe(true);
  });

  it('a linked figure that is not a number is ignored like a blank', () => {
    expect(linkedFy2025('lots')).toBe('');
    expect(linkedFy2025(undefined)).toBe('');
    expect(linkedFy2025('  ')).toBe('');
    expect(linkedFy2025('1e400')).toBe('');
    expect(linkedFy2025(' 5000000 ')).toBe('5000000');
    expect(linkedFy2025('0')).toBe('0');
  });

  it('a link carries it only when it differs from the sum', () => {
    expect(linkedValue('172393810', 172_393_810)).toBe('');
    expect(linkedValue(' 172393810.0 ', 172_393_810)).toBe('');
    expect(linkedValue('', 172_393_810)).toBe('');
    expect(linkedValue('  ', null)).toBe('');
    expect(linkedValue('5000000', 172_393_810)).toBe('5000000');
    expect(linkedValue(' 5000000 ', null)).toBe('5000000');
    // The statewide rate box, against the base rate it starts at.
    expect(linkedValue('1', 1)).toBe('');
    expect(linkedValue('1.00', 1)).toBe('');
    expect(linkedValue('1.1', 1)).toBe('1.1');
  });

  it('the share link’s three card fields: FY2025 against the sum, the rate against the base rate, the yield when not blank', () => {
    expect(compareLinkFields({ fy2025: '172393810', frate: '1', fyield: '12000' }, 172_393_810, 1)).toEqual({ fy2025: '', frate: '', fyield: '12000' });
    expect(compareLinkFields({ fy2025: '150000000', frate: '1.1', fyield: '' }, 172_393_810, 1)).toEqual({
      fy2025: '150000000',
      frate: '1.1',
      fyield: '',
    });
    expect(compareLinkFields({ fy2025: '150000000', frate: '1', fyield: ' 9000 ' }, null, null)).toEqual({ fy2025: '150000000', frate: '1', fyield: '9000' });
  });

  it('round trip: a link made with the sum has no fy2025; one with a typed figure carries it back', () => {
    const base: CombinerShareState = {
      year: 2026, districts: ['ud/a', 'ud/b'], factor: '1', act84: '0', density: '', statePlaced: '', poverty: '', el: '',
      school: '', enrollment: '', schoolIn: '', avg: '', povertyEstimate: false, elEstimate: false,
    };
    const known = new Set(['ud/a', 'ud/b']);
    const same = encodeCombiner({ ...base, ...compareLinkFields({ fy2025: '172393810', frate: '1', fyield: '' }, 172_393_810, 1) });
    expect(new URLSearchParams(same).has('fy2025')).toBe(false);
    expect(new URLSearchParams(same).has('frate')).toBe(false);
    expect(decodeCombiner(same, known).state.fy2025).toBeUndefined();
    const typed = encodeCombiner({ ...base, ...compareLinkFields({ fy2025: '5000000', frate: '1', fyield: '' }, 172_393_810, 1) });
    expect(decodeCombiner(typed, known).state.fy2025).toBe('5000000');
  });

  it('the link note: one plain sentence when a link’s figure is its own; none when it matches the sum, is absent or is not a number', () => {
    expect(fy2025LinkNote('5000000', 172_393_810)).toBe('This link has its own FY2025 spending number: $5,000,000.');
    expect(fy2025LinkNote('5000000', null)).toBe('This link has its own FY2025 spending number: $5,000,000.');
    expect(fy2025LinkNote('172393810', 172_393_810)).toBeNull();
    expect(fy2025LinkNote(undefined, 172_393_810)).toBeNull();
    expect(fy2025LinkNote(' ', null)).toBeNull();
    expect(fy2025LinkNote('lots', null)).toBeNull();
    expect(fy2025LinkNote('x'.repeat(60), 172_393_810)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// The left-out line
// ---------------------------------------------------------------------------

function d(entity: string, ready: boolean): CombinerDistrict {
  return {
    entity, label: entity, su: null, towns: [], adm_years: null, spending: null, state_placed_fte: null,
    poverty_185_fpl: null, english_learners: null, act84_decrease: null, blockers: ready ? [] : ['No published counts.'],
  };
}
const DATA: CombinerData = {
  fiscal_year: 2026,
  districts: { 'ud/a': d('ud/a', true), 'ud/b': d('ud/b', true), 'ud/c': d('ud/c', false), 'ud/e': d('ud/e', true) },
  towns: {},
  sus: {
    'su/x': { label: 'X Supervisory Union', districts: ['ud/a', 'ud/b', 'ud/c'] },
    'su/y': { label: 'Y Supervisory Union', districts: ['ud/b', 'ud/c'] },
  },
  groupings: [
    { number: 5, name: 'Group 5', members: ['ud/c', 'ud/b', 'ud/a'] },
    { number: 6, name: 'Group 6', members: ['ud/a', 'ud/e'] },
  ],
};

describe('leftOutLine', () => {
  const G5 = { kind: 'group', number: 5 } as const;
  it('a study group with districts left out: the verbatim sentence, with the counts and the group number', () => {
    expect(leftOutLine(['ud/c', 'ud/b', 'ud/a'], DATA, G5, true)).toBe('These rates are for the 2 districts that can be combined, not all 3 in Group 5.');
  });

  it('a pool with no town that can be shown has no rates: the line says what is used, never “These rates”', () => {
    const line = leftOutLine(['ud/c', 'ud/b', 'ud/a'], DATA, G5, false);
    expect(line).toBe('Only the 2 districts that can be combined are used here, not all 3 in Group 5.');
    expect(line).not.toMatch(/rate/i);
    expect(leftOutLine(['ud/a', 'ud/e'], DATA, { kind: 'group', number: 6 }, false)).toBeNull();
  });

  it('a union: its name; a union with the same districts as a group says the one that was picked', () => {
    expect(leftOutLine(['ud/a', 'ud/b', 'ud/c'], DATA, { kind: 'union', slug: 'su/x' }, true)).toBe(
      'These rates are for the 2 districts that can be combined, not all 3 in X Supervisory Union.',
    );
  });

  it('none while fewer than two can be combined: there are no rates to speak of', () => {
    expect(pickOrigin(['ud/b', 'ud/c'], DATA, { kind: 'union', slug: 'su/y' })).toEqual({ kind: 'union', slug: 'su/y' });
    expect(leftOutLine(['ud/b', 'ud/c'], DATA, { kind: 'union', slug: 'su/y' }, true)).toBeNull();
    expect(leftOutLine(['ud/b', 'ud/c'], DATA, { kind: 'union', slug: 'su/y' }, false)).toBeNull();
  });

  it('a link (no button pressed): the study group with the same districts, then the union', () => {
    expect(pickOrigin(['ud/a', 'ud/c', 'ud/b'], DATA, null)).toEqual({ kind: 'group', number: 5 });
    expect(pickOrigin(['ud/c', 'ud/b'], DATA, null)).toEqual({ kind: 'union', slug: 'su/y' });
    expect(pickOrigin(['ud/a', 'ud/b', 'ud/c', 'ud/a'], DATA, null)).toEqual({ kind: 'group', number: 5 });
  });

  it('none when nothing is left out, for the visitor’s own picks, or once the picks no longer match the group', () => {
    expect(leftOutLine(['ud/a', 'ud/e'], DATA, { kind: 'group', number: 6 }, true)).toBeNull();
    expect(leftOutLine(['ud/a', 'ud/b'], DATA, null, true)).toBeNull();
    expect(leftOutLine(['ud/a', 'ud/b'], DATA, G5, true)).toBeNull();
    expect(leftOutLine(['ud/a', 'ud/b', 'ud/c', 'ud/e'], DATA, G5, true)).toBeNull();
    expect(leftOutLine([], DATA, null, true)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Real data
// ---------------------------------------------------------------------------

const GENERATED = join(HERE, '..', 'generated');
const REAL_FILES = ['combiner.json', 'resolved-adm.json', 'deflator.json'].map((f) => join(GENERATED, f));

describe.skipIf(!REAL_FILES.every((f) => existsSync(f)))('on the real files', () => {
  const read = <T,>(file: string): T => JSON.parse(readFileSync(join(GENERATED, file), 'utf8')) as T;
  const REAL = read<CombinerData>('combiner.json');
  const SPENDING = read<{ spending: Record<string, Record<string, PrefillSpending>> }>('resolved-adm.json').spending;
  const SERIES = trimDeflator(read<DeflatorRecord>('deflator.json'), 2025);
  const PARAMETERS = mergeParameterSets(FY2026, SIGNED_FOUNDATION);
  const avg = FY2026.inputs.get('statewide_average_per_pupil')?.value ?? null;
  const group = (n: number) => REAL.groupings.find((g) => g.number === n)!;
  /**
   * The build as it was before P2 (Q28, Q32): every record is the same, only nothing is marked not
   * listed. Fairfield's town is then taxed by two districts (Fairfield and Maple Run), so it is the
   * reason row the group 17 table tests below need. On the real build Maple Run alone serves it.
   */
  const PRE_P2: CombinerData = { ...REAL, not_listed: [] };
  /**
   * The build as it was before plan 2026-12-19-combiner-rate-today P2: no district carries AOE's weighted amounts
   * or its poverty and EL counts, so the pool used the typed counts (2000, 150) and no member had a rate today.
   * The figures pinned before P2 must come back on it: proof that only those inputs moved them.
   */
  const preAoe = (data: CombinerData): CombinerData => ({
    ...data,
    districts: Object.fromEntries(
      Object.entries(data.districts).map(([slug, d]) => [slug, { ...d, aoe_weights: null, poverty_185_fpl: null, english_learners: null }]),
    ),
  });

  function run(districts: readonly string[], statePlaced: string, data: CombinerData = REAL) {
    const state: CombinerShareState = {
      year: 2026, districts: [...districts], factor: '1', act84: '0', density: '80', statePlaced, poverty: '2000', el: '150',
      school: '', enrollment: '', schoolIn: '', avg: avg === null ? '' : String(avg), povertyEstimate: false, elEstimate: false,
    };
    const plan = planCombiner(state, data);
    if (plan.kind !== 'ready') throw new Error(`not ready: ${plan.kind}`);
    const result = runCombiner(PARAMETERS, plan.members, plan.options);
    const members = plan.members.map((m) => m.entity);
    return { result, members, towns: pickerTowns(result, data) };
  }
  /** The boxes as the page reads them: FY2025 from the members' sum, the base rate 1.00, a yield of 12,000. */
  const boxesFor = (fy2025: string) =>
    combinerBoxValues((id) => ({ 'combiner-fy2025': fy2025, 'combiner-frate': '1', 'combiner-fyield': '12000' })[id] ?? null, 1);

  describe('group 17', () => {
    const typed = run(group(17).members, '10', PRE_P2);
    const sum = combinerFy2025(typed.members, SPENDING);
    const found = foundationForTowns(typed.result, { boxes: boxesFor(fy2025Fill(false, sum, typed.members.length).value ?? ''), series: SERIES });
    const byLabel = (label: string) => typed.towns.find((t) => t.label === label)!.slug;

    it('all ticked: a row for every town with a tree, numbers in every year; the Result table shows every town', () => {
      const ticks = carryTicks(new Set(), new Set(), typed.towns);
      expect(ticks.size).toBe(14);
      expect(resultRows(typed.result.towns, typed.towns, ticks)).toHaveLength(typed.result.towns.length);
      expect(shownTownsText(typed.result.towns.length, typed.result.towns.length)).toBeNull();
      for (const year of FOUNDATION_YEARS) {
        const rows = compareRows(typed.result, found, year, ticks);
        expect(rows).toHaveLength(14);
        for (const row of rows) expect([row.combinedTodayText, row.combinedFoundationText, row.differenceText], `${year} ${row.town}`).not.toContain(DASH);
      }
    });

    it('two towns ticked: the table keeps them and Fairfield (taxed by two districts); step 9 has their two rows', () => {
      const ticks = new Set([byLabel('Richford'), byLabel('Enosburgh')]);
      const shown = resultRows(typed.result.towns, typed.towns, ticks);
      expect(shown.map((r) => REAL.towns[r.town]?.label).sort()).toEqual(['Enosburgh', 'Fairfield', 'Richford']);
      expect(shownTownsText(shown.length, typed.result.towns.length)).toBe('Showing 3 of 15 towns. Change this in “Which towns do you want to see?”');
      expect(compareRows(typed.result, found, 2034, ticks).map((r) => REAL.towns[r.town]?.label)).toEqual(['Enosburgh', 'Richford']);
    });

    it('hand check: Richford in 2034 under the new formula', () => {
      const richford = byLabel('Richford');
      const tree = typed.result.townTrees.find((t) => t.town === richford)!.pooled;
      const y = cardBuild(found, richford)!.years[2034];
      // The extra part, equalized: the spending above the payment (capped at the limit) over the students, over the yield.
      const above = Math.min(typed.result.pooled.spending.value! - y.payment.value!, y.cap.value!);
      const extra = above / typed.result.pooled.membership.longTermMembership.value! / 12_000;
      // Billed: (statewide rate 1.00 + the extra part) over the town's CLA divisor.
      const billed = (1 + extra) / tree.claDivisor.value!;
      expect(y.billedRate.value).toBeCloseTo(billed, 9);
      const row = compareRows(typed.result, found, 2034, new Set([richford]))[0]!;
      expect(row.combinedFoundationText).toBe(formatValue(billed, 'rate_per_100'));
      // AOE weighted amounts, this plan (2026-12-19-combiner-rate-today P2): every member now carries AOE's poverty
      // and EL counts, so the pool adds them up (3694.56 and 62.25) and ignores the typed 2000 and 150. Were
      // $0.8402, $1.2760 and $0.4358 less (on AOE's long-term counts, P1, Q27; $1.3240 and $0.4838 less on the
      // town sums before that). The density box is 80, over 55, so no small-school amount is carried.
      expect(row.combinedFoundationText).toBe('$0.7567');
      expect(row.combinedTodayText).toBe('$1.1348');
      expect(row.differenceText).toBe('$0.3781 less');
      expect(typed.result.pooled.membership.povertyCount.value).toBeCloseTo(3694.56, 6);
      expect(typed.result.pooled.membership.englishLearnerCount.value).toBeCloseTo(62.25, 6);

      // Undo: without AOE's amounts and counts the pre-P2 figures come back, so nothing else moved.
      const before = run(group(17).members, '10', preAoe(PRE_P2));
      const beforeSum = combinerFy2025(before.members, SPENDING);
      const beforeFound = foundationForTowns(before.result, { boxes: boxesFor(fy2025Fill(false, beforeSum, before.members.length).value ?? ''), series: SERIES });
      const beforeRow = compareRows(before.result, beforeFound, 2034, new Set([richford]))[0]!;
      expect([beforeRow.combinedFoundationText, beforeRow.combinedTodayText, beforeRow.differenceText]).toEqual(['$0.8402', '$1.2760', '$0.4358 less']);
    });

    it('State-placed blank: the card’s lines are dashes naming the State-placed box; every ticked row is dashes', () => {
      // AOE's long-term counts already hold State-placed students, so the real data does not need the
      // box (Q39). The yearly-count path (a year without AOE counts) runs on the frozen FY2026 inputs,
      // where group 17 has no AOE counts (fixtures/combiner-lower-limit-fixture.ts).
      const blankRun = run(group(17).members, '', loadLowerLimitFixture());
      const blankFound = foundationForTowns(blankRun.result, { boxes: boxesFor(String(sum!.value)), series: SERIES });
      const ticks = carryTicks(new Set(), new Set(), blankRun.towns);
      const open = [...ticks][0]!;
      const model = cardModel(cardBuild(blankFound, open)!, 2034, new Set(['combiner-state-placed']), COMBINER_CARD_OPTIONS);
      const payment = model.lines.find((l) => l.id === 'payment')!;
      expect(payment.text).toBe(DASH);
      expect(payment.needs).toBe('State-placed students is blank. Fill it in on the “Check your group” step.');
      for (const row of compareRows(blankRun.result, blankFound, 2034, ticks)) {
        expect([row.combinedTodayText, row.combinedFoundationText, row.differenceText]).toEqual([DASH, DASH, DASH]);
      }
    });

    it('no real group has a district that can be combined but lacks an FY2025 figure; with one removed, dashes and the needs line', () => {
      for (const g of REAL.groupings) {
        const ready = g.members.filter((s) => REAL.districts[s]?.blockers.length === 0);
        expect(ready.filter((s) => !((SPENDING[s]?.['2025']?.value ?? 0) > 0)), `group ${g.number}`).toEqual([]);
      }
      // Group 17 with Richford's district's FY2025 figure taken out: no sum, the box is blank.
      const [first, ...rest] = typed.members;
      const holed = { ...SPENDING, [first!]: {} };
      expect(combinerFy2025([first!, ...rest], holed)).toBeNull();
      const fill = fy2025Fill(false, combinerFy2025(typed.members, holed), typed.members.length);
      expect(fill).toEqual({ value: '', note: FY2025_MISSING });
      const holedFound = foundationForTowns(typed.result, { boxes: boxesFor(fill.value!), series: SERIES });
      const open = byLabel('Richford');
      for (const year of [2030, 2031, 2032, 2033] as const) {
        const model = cardModel(cardBuild(holedFound, open)!, year, new Set(['combiner-fy2025']), COMBINER_CARD_OPTIONS);
        const payment = model.lines.find((l) => l.id === 'payment')!;
        expect([payment.text, payment.needs], `${year}`).toEqual([DASH, 'Combined education spending in FY2025 is blank']);
        expect(compareRows(typed.result, holedFound, year, new Set([open]))[0]!.combinedFoundationText).toBe(DASH);
      }
      // 2034 does not use FY2025 spending: numbers (was $0.8402 before AOE's weighted amounts; see the hand check).
      expect(compareRows(typed.result, holedFound, 2034, new Set([open]))[0]!.combinedFoundationText).toBe('$0.7567');
    });
  });

  describe('rate today and the change (plan 2026-12-19-combiner-rate-today, P2)', () => {
    it('Group 1: all 16 towns have a rate today and a change', () => {
      const g1 = run(group(1).members, '');
      expect(g1.result.towns).toHaveLength(16);
      expect(g1.result.towns.filter((r) => r.today !== null)).toHaveLength(16);
      expect(g1.result.towns.filter((r) => r.delta !== null && r.direction !== null)).toHaveLength(16);
    });

    it('Group 12: 1 of 19 towns has a rate today; the 18 shared towns show the Why fold with SHARED_TOWN_TODAY_NOTE', () => {
      const g12 = run(group(12).members, '');
      expect(g12.result.towns).toHaveLength(19);
      expect(g12.result.towns.filter((r) => r.today !== null)).toHaveLength(1);
      const shared = g12.result.towns.filter((r) => r.todayNote !== undefined);
      expect(shared).toHaveLength(18);
      for (const r of shared) {
        expect(r.todayNote).toBe(SHARED_TOWN_TODAY_NOTE);
        expect(r.today).toBeNull();
        expect(r.delta).toBeNull();
        expect(r.pooled).not.toBeNull();
      }
    });

    it('Grand Isle SU: Alburgh’s rate today is $1.7310 billed', () => {
      const gi = run(REAL.sus['su/grand-isle']!.districts, '');
      const alburgh = gi.result.towns.find((r) => r.town === 'town/alburgh')!;
      expect(rateText(alburgh.today)).toBe('$1.7310');
      // The Tax Department published 1.731 for Alburgh's homestead rate (warehouse/tax-rates/fy2026.yaml); this
      // page works it out on its own, and the test pins only the page's figure.
      expect(alburgh.today?.equalizedRate.value?.toFixed(4)).toBe('1.5243');
    });
  });

  it('Q30: five study groups give a pooled rate to 40 of the 42 shared towns; Stannard and Windham still refuse in theirs', () => {
    const shared = Object.entries(townDistricts(REAL)).filter(([, ds]) => ds.length > 1).map(([t]) => t);
    expect(shared).toHaveLength(42);
    const byGroup: Record<number, number> = {};
    const pooled = new Set<string>();
    const refused = new Set<string>();
    for (const g of REAL.groupings) {
      const ready = g.members.filter((s) => REAL.districts[s]?.blockers.length === 0 && isListed(s, REAL));
      if (ready.length < 2) continue; // group 14: one district, nothing to run
      const { result } = run(g.members, '');
      for (const row of result.towns) {
        if (row.todayNote !== undefined) {
          expect(row.todayNote, row.town).toBe(SHARED_TOWN_TODAY_NOTE);
          expect(row.pooled?.billedRate.value, row.town).toEqual(expect.any(Number));
          expect([row.today, row.delta, row.direction, row.notComputable], row.town).toEqual([null, null, null, null]);
          expect(result.townTrees.find((t) => t.town === row.town)?.today, row.town).toBeNull();
          expect(districtTodayText(row, REAL), row.town).toMatch(/ and /);
          byGroup[g.number] = (byGroup[g.number] ?? 0) + 1;
          pooled.add(row.town);
        } else if ((row.notComputable ?? '').includes('rate blends more than one district')) {
          refused.add(REAL.towns[row.town]?.label ?? row.town);
        }
      }
    }
    expect(byGroup).toEqual({ 4: 5, 5: 4, 7: 4, 12: 18, 15: 9 });
    expect(pooled.size).toBe(40);
    expect(shared.filter((t) => !pooled.has(t)).map((t) => REAL.towns[t]?.label).sort()).toEqual(['Stannard', 'Windham']);
    expect([...refused].sort()).toEqual(['Stannard', 'Windham']);
  });

  it('Q30: Group 11 refuses Stannard; with Mountain View Union Elementary added, Stannard gets a pooled rate', () => {
    const stannard = 'town/stannard';
    const mountainView = 'ud/mountain-view-union-elementary-94';
    expect(townDistricts(REAL)[stannard]).toEqual(['town/stannard', mountainView]);
    const alone = run(group(11).members, '');
    expect(alone.members).not.toContain(mountainView);
    const before = alone.result.towns.find((r) => r.town === stannard)!;
    expect(before.notComputable).toBe(`not computable yet: rate blends more than one district (town/stannard, ${mountainView})`);
    expect(before.todayNote).toBeUndefined();
    expect(alone.towns.find((t) => t.slug === stannard)?.reason).toMatch(/^rate blends more than one district \(Stannard, /);
    const added = run([...group(11).members, mountainView], '');
    const after = added.result.towns.find((r) => r.town === stannard)!;
    expect(after.todayNote).toBe(SHARED_TOWN_TODAY_NOTE);
    expect(after.pooled?.billedRate.value).toEqual(expect.any(Number));
    expect(added.towns.find((t) => t.slug === stannard)?.reason).toBeNull();
    expect(sharedTodayLine(added.result.towns, REAL)).toBe(
      'Rate today is left blank for Stannard. Today this town pays school tax to more than one district.',
    );
  });

  it('group 2: all eight can be combined on AOE’s long-term counts, so there is no left-out line', () => {
    // It was 3 of 8 on the town sums (P1, Q27). The line's words are pinned on Group 3 in combiner-default-mode.test.ts.
    const g = group(2);
    expect(g.members.filter((s) => REAL.districts[s]?.blockers.length === 0)).toHaveLength(8);
    expect(leftOutLine(g.members, REAL, { kind: 'group', number: 2 }, true)).toBeNull();
    expect(leftOutLine(g.members, REAL, null, true)).toBeNull();
    expect(leftOutLine(g.members.slice(1), REAL, { kind: 'group', number: 2 }, true)).toBeNull();
  });

  /** Step 9's math box as the page draws it, without its title and the engine's legal-words folds. */
  const CARD_MAPS = withCardBoxes(COMBINER_MAPS);
  const plainMath = (rows: ReturnType<typeof stepRows>): string =>
    mathMarkup(rows, 'compare', null, new Set(), COMBINER_STEP_SET, CARD_MAPS)
      .replace(/<h3 class="wizard-math-title">[\s\S]*?<\/h3>/, '')
      .replace(/<details class="wizard-why"[\s\S]*?<\/details>/g, '');

  it('withCardBoxes: the card’s three boxes added for step 9 only; the page’s maps unchanged', () => {
    expect(CARD_MAPS.boxForSlot).toEqual({
      ...COMBINER_MAPS.boxForSlot,
      fy2025_spending: 'combiner-fy2025',
      statewide_rate: 'combiner-frate',
      supplemental_yield: 'combiner-fyield',
    });
    expect(COMBINER_MAPS.boxForSlot.fy2025_spending).toBeUndefined();
    expect({ ...CARD_MAPS, boxForSlot: null }).toEqual({ ...COMBINER_MAPS, boxForSlot: null });
  });

  it('step 9’s math box never says “today’s rate” or “your”: both rates are “if combined”', () => {
    const g17 = run(group(17).members, '10');
    const blankRun = run(group(17).members, '');
    const g17Found = foundationForTowns(g17.result, { boxes: boxesFor('172393810'), series: SERIES });
    const blankFound = foundationForTowns(blankRun.result, { boxes: boxesFor(''), series: SERIES });
    let rowsSeen = 0;
    for (const [outcome, f, blank] of [
      [g17.result, g17Found, NOTHING_BLANK],
      [blankRun.result, blankFound, new Set(['combiner-state-placed', 'combiner-fy2025'])],
    ] as const) {
      for (const build of [f.district!, ...f.towns.map((t) => t.foundation)]) {
        for (const year of FOUNDATION_YEARS) {
          const rows = stepRows(outcome.ctx, build.rootsFor(year), 'compare', blank, COMBINER_STEP_SET, CARD_MAPS);
          rowsSeen += rows.length;
          const text = plainMath(rows);
          expect(text, `${year}`).not.toMatch(/today[’']s rate/i);
          // "your" may speak only of the visitor: a chip's "Your number in …" and the step called "Check your group".
          expect(text.replace(/Your number in /g, '').replace(/Check your group/g, ''), `${year}`).not.toMatch(/\byour\b/i);
          // A blank FY2025 box is named, in the years that use it.
          if (blank.has('combiner-fy2025') && year !== 2034) expect(text, `${year}`).toContain('Combined education spending in FY2025');
        }
      }
    }
    expect(rowsSeen).toBeGreaterThan(100);
    const rows = stepRows(g17.result.ctx, g17Found.towns[0]!.foundation.rootsFor(2031), 'compare', NOTHING_BLANK, COMBINER_STEP_SET, CARD_MAPS);
    const name = (key: string) => rows.find((r) => r.key === key)?.name;
    expect(name('compare.difference')).toBe('change from the rate under today’s rules');
    expect(name('compare.rate_gap')).toBe('rate under today’s rules, above the statewide rate');
  });

  it('group 17 with the spending factor cleared: step 9 keeps its card, every line a dash, and says why with a link back', () => {
    const state: CombinerShareState = {
      year: 2026, districts: [...group(17).members], factor: '', act84: '0', density: '80', statePlaced: '10', poverty: '2000', el: '150',
      school: '', enrollment: '', schoolIn: '', avg: avg === null ? '' : String(avg), povertyEstimate: false, elEstimate: false,
    };
    const plan = planCombiner(state, REAL);
    if (plan.kind === 'ready') throw new Error('a cleared factor should not run');
    const view = step9View({ kind: 'plan', plan }, null, null, 2034, NOTHING_BLANK);
    if (view.kind !== 'plan') throw new Error(view.kind);
    expect(view.lines).toEqual(planLines(plan, 'compare', COMBINER_MAPS));
    expect(view.lines.join(' ')).toMatch(/Spending factor/);
    expect(view.lines.join(' ')).toContain('data-goto-box="combiner-factor"');
    for (const l of view.model.lines) expect([l.text, l.needs, l.note], l.id).toEqual([DASH, null, null]);
    expect([view.model.todayText, view.model.foundationText, view.model.blocked, view.model.mathNote]).toEqual([DASH, DASH, 'none', null]);
    expect(view.model.strip.every((s) => s.paymentText === DASH && s.rateText === DASH)).toBe(true);
    // Its labels are the real card's, line for line (the spending line in its not-over-the-limit words).
    const real = cardModel(foundationForTowns(run(group(17).members, '10').result, { boxes: boxesFor('172393810'), series: SERIES }).district!, 2034, NOTHING_BLANK, COMBINER_CARD_OPTIONS);
    expect(view.model.lines.map((l) => [l.id, l.label, l.direction])).toEqual(
      real.lines.map((l) => (l.id === 'extra_spending' ? [l.id, 'Spending above that, at most', 'at_most'] : [l.id, l.label, l.direction])),
    );
    expect([view.model.todayLabel, view.model.foundationLabel, view.model.yearWords]).toEqual([real.todayLabel, real.foundationLabel, real.yearWords]);
    // Every year, too: in 2031 to 2033 the payment and the spending under the limit carry no direction (the floor, F3(a)).
    const realBuild = foundationForTowns(run(group(17).members, '10').result, { boxes: boxesFor('172393810'), series: SERIES }).district!;
    for (const year of FOUNDATION_YEARS) {
      const realYear = cardModel(realBuild, year, NOTHING_BLANK, COMBINER_CARD_OPTIONS);
      const under = year === 2031 || year === 2032 || year === 2033 ? ['Spending above that', null] : ['Spending above that, at most', 'at_most'];
      expect(planCardModel(year).lines.map((l) => [l.id, l.label, l.direction]), String(year)).toEqual(
        realYear.lines.map((l) => (l.id === 'extra_spending' ? [l.id, ...under] : [l.id, l.label, l.direction])),
      );
    }
    expect(planCardModel(2031).lines.find((l) => l.id === 'payment')?.label).toBe('The State would pay the combined district');
    // Too few districts, and a page with no parameter set, say so too.
    const few = planCombiner({ ...state, districts: [group(17).members[0]!] }, REAL);
    if (few.kind === 'ready') throw new Error('one district should not run');
    const fewView = step9View({ kind: 'plan', plan: few }, null, null, 2034, NOTHING_BLANK);
    expect(fewView.kind === 'plan' && fewView.lines).toEqual([MIN_DISTRICTS_MESSAGE]);
    const missing = step9View({ kind: 'missing', message: 'No <set>.' }, null, null, 2030, NOTHING_BLANK);
    expect(missing.kind === 'plan' && missing.lines).toEqual(['No &lt;set&gt;.']);
  });

  it('step9View when the plan ran: the open town’s card; hidden with no foundation set', () => {
    const g17 = run(group(17).members, '10');
    const f = foundationForTowns(g17.result, { boxes: boxesFor('172393810'), series: SERIES });
    const source = { kind: 'ran', result: g17.result, noTown: '' } as const;
    const richford = g17.towns.find((t) => t.label === 'Richford')!.slug;
    const view = step9View(source, f, richford, 2034, NOTHING_BLANK);
    if (view.kind !== 'card') throw new Error(view.kind);
    expect(view.build).toBe(cardBuild(f, richford));
    expect(view.model).toEqual(cardModel(view.build, 2034, NOTHING_BLANK, COMBINER_CARD_OPTIONS));
    // Was $0.8402 before AOE's weighted amounts (P2 of plan 2026-12-19-combiner-rate-today; see the group 17 hand check).
    expect(view.model.foundationText).toBe('$0.7567');
    expect(step9View(source, null, richford, 2034, NOTHING_BLANK)).toEqual({ kind: 'hidden' });
    expect(step9View(source, { district: null, towns: [] }, null, 2034, NOTHING_BLANK)).toEqual({ kind: 'hidden' });
  });

  describe('Windham Northeast without Bellows Falls Union High: no town can be shown', () => {
    // Q30: every Windham Northeast town is served by its own district and Bellows Falls Union High,
    // all in the union, so the whole union now gives each town a pooled rate (the test after this
    // block). Leaving Bellows Falls out brings back the case these tests are about: every town is
    // still served by a district outside the pool, so none can be shown. The 4 towns are the same.
    const su = REAL.sus['su/windham-northeast']!;
    const BELLOWS_FALLS = 'ud/bellows-falls-union-high-27';
    const wne = run(su.districts.filter((s) => s !== BELLOWS_FALLS), '5');
    const noTown = noTownText(wne.towns)!;
    const found = foundationForTowns(wne.result, { boxes: boxesFor('1000000'), series: SERIES });

    it('no town can be ticked, every town keeps its row, and step 9 has no row and no throw', () => {
      const ticks = carryTicks(new Set(), new Set(), wne.towns);
      expect(ticks.size).toBe(0);
      expect(noTown).not.toBeNull();
      expect(resultRows(wne.result.towns, wne.towns, ticks)).toHaveLength(wne.result.towns.length);
      expect(compareRows(wne.result, found, 2034, ticks)).toEqual([]);
      expect(cardBuild(found, null)).toBe(found.district);
      expect(found.district).not.toBeNull();
    });

    it('the Result table: every row, the reason once, no “Showing” line', () => {
      const view = resultTableView(wne.result.towns, wne.towns, new Set());
      expect(view.rows).toHaveLength(4);
      expect([view.none, view.showing]).toEqual([noTown, null]);
    });

    it('the card points to the reason instead of asking for a blank box that is not there', () => {
      for (const year of FOUNDATION_YEARS) {
        const model = cardModel(found.district!, year, NOTHING_BLANK, COMBINER_CARD_OPTIONS);
        const generic = model.lines.filter((l) => l.needs === EARLIER_STEP_NEEDS).map((l) => l.id);
        expect(generic, `${year}`).toEqual(['statewide_part', 'extra_part', 'compare']);
        const fixed = noTownCard(model, noTown);
        for (const l of fixed.lines) {
          const before = model.lines.find((b) => b.id === l.id)!;
          expect(l.needs, `${year} ${l.id}`).toBe(generic.includes(l.id) ? NO_TOWN_NEEDS : before.needs);
          expect({ ...l, needs: null }).toEqual({ ...before, needs: null });
        }
        expect(fixed.lines.map((l) => l.needs).join(' ')).not.toContain('Fill in the blank boxes');
        expect(noTownCard(model, null)).toEqual(model);
        const view = step9View({ kind: 'ran', result: wne.result, noTown }, found, null, year, NOTHING_BLANK);
        expect(view.kind === 'card' && view.model).toEqual(fixed);
      }
      expect(NO_TOWN_NEEDS).toBe('Rates are worked out one town at a time, and the note above the card says why no town can be shown.');
    });

    it('a line that names its own need keeps it: only the generic line is replaced', () => {
      const noYield = foundationForTowns(wne.result, {
        boxes: combinerBoxValues((id) => ({ 'combiner-fy2025': '1000000', 'combiner-frate': '1', 'combiner-fyield': '' })[id] ?? null, 1),
        series: SERIES,
      });
      const model = cardModel(noYield.district!, 2034, new Set(['combiner-fyield']), COMBINER_CARD_OPTIONS);
      const needs = (m: typeof model, id: string) => m.lines.find((l) => l.id === id)!.needs;
      expect(needs(model, 'extra_part')).toMatch(/yield/);
      const fixed = noTownCard(model, noTown);
      expect(needs(fixed, 'extra_part')).toBe(needs(model, 'extra_part'));
      expect(needs(fixed, 'statewide_part')).toBe(NO_TOWN_NEEDS);
    });

    it('no district is left out on AOE’s long-term counts, so there is no left-out line either way', () => {
      // It was 2 of 4 on the town sums (P1, Q27). The no-rates wording ("Only the N districts … are used
      // here") is pinned on Group 3 in combiner-default-mode.test.ts.
      const ready = su.districts.filter((s) => REAL.districts[s]?.blockers.length === 0).length;
      expect(ready).toBe(4);
      const origin = { kind: 'union', slug: 'su/windham-northeast' } as const;
      expect(leftOutLine(su.districts, REAL, origin, false)).toBeNull();
      expect(leftOutLine(su.districts, REAL, origin, true)).toBeNull();
    });
  });

  it('Windham Northeast whole: each of its 4 towns gets a pooled rate and names both districts (Q30)', () => {
    const su = REAL.sus['su/windham-northeast']!;
    const whole = run(su.districts, '5');
    expect(noTownText(whole.towns)).toBeNull();
    expect(carryTicks(new Set(), new Set(), whole.towns).size).toBe(4);
    expect(whole.result.towns.map((r) => [REAL.towns[r.town]?.label, r.todayNote === SHARED_TOWN_TODAY_NOTE, typeof r.pooled?.billedRate.value])).toEqual([
      ['Rockingham', true, 'number'],
      ['Westminster', true, 'number'],
      ['Athens', true, 'number'],
      ['Grafton', true, 'number'],
    ]);
    const rockingham = whole.result.towns[0]!;
    expect(districtTodayText(rockingham, REAL)).toBe('Rockingham and Bellows Falls Union High School District #27');
    expect(sharedTodayLine(whole.result.towns, REAL)).toBe(
      'Rate today is left blank for Rockingham, Westminster, Athens and Grafton. Today each of these towns pays school tax to more than one district.',
    );
  });

  it('a union’s “Use these” picks (its listed districts) are still that union, with no left-out line', () => {
    // Essex North lists 2 districts; its 6 unorganized towns and gores are not listed (Q28, Q32).
    const essex = suRows(REAL, '').find((r) => r.slug === 'su/essex-north')!;
    expect(essex.districts).toHaveLength(2);
    const origin = { kind: 'union', slug: 'su/essex-north' } as const;
    expect(pickOrigin(essex.districts, REAL, origin)).toEqual(origin);
    expect(pickOrigin(essex.districts, REAL, null)).toEqual(origin);
    expect(leftOutLine(essex.districts, REAL, origin, true)).toBeNull();
  });

  it('group 17 on the real build: Fairfield is served by Maple Run alone, so all 15 towns get a rate (Q41)', () => {
    const real = run(group(17).members, '10');
    const fairfield = real.towns.find((t) => t.label === 'Fairfield')!.slug;
    const row = real.result.towns.find((t) => t.town === fairfield)!;
    expect(row.notComputable ?? '').not.toMatch(/more than one district/);
    expect(row.pooled?.billedRate.value).toEqual(expect.any(Number));
    expect(real.result.townTrees).toHaveLength(15);
    // Before P2 the same group had 14 towns with a tree: Fairfield was a reason row.
    expect(run(group(17).members, '10', PRE_P2).result.townTrees).toHaveLength(14);
  });

  it('resultTableView on group 17: the ticked towns and the reason rows, with “Showing N of M”', () => {
    const g17 = run(group(17).members, '10', PRE_P2);
    const ticks = new Set([g17.towns.find((t) => t.label === 'Sheldon')!.slug]);
    const view = resultTableView(g17.result.towns, g17.towns, ticks);
    expect(view.rows).toEqual(resultRows(g17.result.towns, g17.towns, ticks));
    expect(view.rows.map((r) => REAL.towns[r.town]?.label)).toEqual(['Fairfield', 'Sheldon']);
    expect(view.showing).toBe('Showing 2 of 15 towns. Change this in “Which towns do you want to see?”');
    expect(view.none).toBeNull();
    const all = resultTableView(g17.result.towns, g17.towns, carryTicks(new Set(), new Set(), g17.towns));
    expect([all.rows.length, all.showing, all.none]).toEqual([15, null, null]);
  });
});
