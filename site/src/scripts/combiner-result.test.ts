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
  cardBuild,
  combinerBoxValues,
  compareRows,
  fy2025Fill,
  linkedValue,
  fy2025LinkNote,
  leftOutLine,
  pickOrigin,
  resultRows,
  shownTownsText,
} from './combiner-result.ts';
import { decodeCombiner, encodeCombiner, type CombinerShareState } from './combiner-share.ts';
import { carryTicks, noTownText, pickerTowns } from './combiner-strips.ts';
import { planCombiner, type CombinerData, type CombinerDistrict } from './combiner-view.ts';
import { DASH, cardModel } from './foundation-card.ts';
import { trimDeflator } from './foundation-data.ts';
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

  it('untouched: the sum and its note; with no sum, blank and why', () => {
    expect(fy2025Fill(false, SUM)).toEqual({ value: '172393810', note: SUM.note });
    expect(fy2025Fill(false, null)).toEqual({ value: '', note: FY2025_MISSING });
  });

  it('typed in: the box is kept (value null); the note gives the sum to compare, or why there is none', () => {
    expect(fy2025Fill(true, SUM)).toEqual({ value: null, note: 'The AOE figures for FY2025 add up to $172,393,810.' });
    expect(fy2025Fill(true, null)).toEqual({ value: null, note: FY2025_MISSING });
  });

  it('a run of pick changes: the box follows them, then keeps what was typed', () => {
    let box = '';
    let touched = false;
    const picksChange = (sum: typeof SUM | null): void => {
      box = fy2025Fill(touched, sum).value ?? box;
    };
    picksChange(SUM);
    expect(box).toBe('172393810');
    picksChange(null);
    expect(box).toBe('');
    picksChange({ value: 1_000, note: 'x' });
    expect(box).toBe('1000');
    box = '2500';
    touched = true;
    picksChange(SUM);
    expect(box).toBe('2500');
    picksChange(null);
    expect(box).toBe('2500');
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

  it('round trip: a link made with the sum has no fy2025; one with a typed figure carries it back', () => {
    const base: CombinerShareState = {
      year: 2026, districts: ['ud/a', 'ud/b'], factor: '1', act84: '0', density: '', statePlaced: '', poverty: '', el: '',
      school: '', enrollment: '', schoolIn: '', avg: '', povertyEstimate: false, elEstimate: false,
    };
    const known = new Set(['ud/a', 'ud/b']);
    const same = encodeCombiner({ ...base, fy2025: linkedValue('172393810', 172_393_810) });
    expect(new URLSearchParams(same).has('fy2025')).toBe(false);
    expect(decodeCombiner(same, known).state.fy2025).toBeUndefined();
    const typed = encodeCombiner({ ...base, fy2025: linkedValue('5000000', 172_393_810) });
    expect(decodeCombiner(typed, known).state.fy2025).toBe('5000000');
  });

  it('the link note: one plain sentence when a link’s figure is its own; none when it matches the sum or is absent', () => {
    expect(fy2025LinkNote('5000000', 172_393_810)).toBe('This link has its own FY2025 spending number: $5,000,000.');
    expect(fy2025LinkNote('5000000', null)).toBe('This link has its own FY2025 spending number: $5,000,000.');
    expect(fy2025LinkNote('172393810', 172_393_810)).toBeNull();
    expect(fy2025LinkNote(undefined, 172_393_810)).toBeNull();
    expect(fy2025LinkNote(' ', null)).toBeNull();
    expect(fy2025LinkNote('lots', null)).toBe('This link has its own FY2025 spending number: lots.');
    expect(fy2025LinkNote('x'.repeat(60), null)).toBe(`This link has its own FY2025 spending number: ${'x'.repeat(39)}….`);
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
  it('a study group with districts left out: the verbatim sentence, with the counts and the group number', () => {
    expect(leftOutLine(['ud/c', 'ud/b', 'ud/a'], DATA, { kind: 'group', number: 5 })).toBe(
      'These rates are for the 2 districts that can be combined, not all 3 in Group 5.',
    );
  });

  it('a union: its name; a union with the same districts as a group says the one that was picked', () => {
    expect(leftOutLine(['ud/a', 'ud/b', 'ud/c'], DATA, { kind: 'union', slug: 'su/x' })).toBe(
      'These rates are for the 2 districts that can be combined, not all 3 in X Supervisory Union.',
    );
  });

  it('none while fewer than two can be combined: there are no rates to speak of', () => {
    expect(pickOrigin(['ud/b', 'ud/c'], DATA, { kind: 'union', slug: 'su/y' })).toEqual({ kind: 'union', slug: 'su/y' });
    expect(leftOutLine(['ud/b', 'ud/c'], DATA, { kind: 'union', slug: 'su/y' })).toBeNull();
  });

  it('a link (no button pressed): the study group with the same districts, then the union', () => {
    expect(pickOrigin(['ud/a', 'ud/c', 'ud/b'], DATA, null)).toEqual({ kind: 'group', number: 5 });
    expect(pickOrigin(['ud/c', 'ud/b'], DATA, null)).toEqual({ kind: 'union', slug: 'su/y' });
    expect(pickOrigin(['ud/a', 'ud/b', 'ud/c', 'ud/a'], DATA, null)).toEqual({ kind: 'group', number: 5 });
  });

  it('none when nothing is left out, for the visitor’s own picks, or once the picks no longer match the group', () => {
    expect(leftOutLine(['ud/a', 'ud/e'], DATA, { kind: 'group', number: 6 })).toBeNull();
    expect(leftOutLine(['ud/a', 'ud/b'], DATA, null)).toBeNull();
    expect(leftOutLine(['ud/a', 'ud/b'], DATA, { kind: 'group', number: 5 })).toBeNull();
    expect(leftOutLine(['ud/a', 'ud/b', 'ud/c', 'ud/e'], DATA, { kind: 'group', number: 5 })).toBeNull();
    expect(leftOutLine([], DATA, null)).toBeNull();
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

  function run(districts: readonly string[], statePlaced: string) {
    const state: CombinerShareState = {
      year: 2026, districts: [...districts], factor: '1', act84: '0', density: '80', statePlaced, poverty: '2000', el: '150',
      school: '', enrollment: '', schoolIn: '', avg: avg === null ? '' : String(avg), povertyEstimate: false, elEstimate: false,
    };
    const plan = planCombiner(state, REAL);
    if (plan.kind !== 'ready') throw new Error(`not ready: ${plan.kind}`);
    const result = runCombiner(PARAMETERS, plan.members, plan.options);
    const members = plan.members.map((m) => m.entity);
    return { result, members, towns: pickerTowns(result, REAL) };
  }
  /** The boxes as the page reads them: FY2025 from the members' sum, the base rate 1.00, a yield of 12,000. */
  const boxesFor = (fy2025: string) =>
    combinerBoxValues((id) => ({ 'combiner-fy2025': fy2025, 'combiner-frate': '1', 'combiner-fyield': '12000' })[id] ?? null, 1);

  describe('group 17', () => {
    const typed = run(group(17).members, '10');
    const sum = combinerFy2025(typed.members, SPENDING);
    const found = foundationForTowns(typed.result, { boxes: boxesFor(fy2025Fill(false, sum).value ?? ''), series: SERIES });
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
      expect(row.combinedFoundationText).toBe('$0.8402');
      expect(row.combinedTodayText).toBe('$1.3240');
      expect(row.differenceText).toBe('$0.4838 less');
    });

    it('State-placed blank: the card’s lines are dashes naming the State-placed box; every ticked row is dashes', () => {
      const blankRun = run(group(17).members, '');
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
      const fill = fy2025Fill(false, combinerFy2025(typed.members, holed));
      expect(fill).toEqual({ value: '', note: FY2025_MISSING });
      const holedFound = foundationForTowns(typed.result, { boxes: boxesFor(fill.value!), series: SERIES });
      const open = byLabel('Richford');
      for (const year of [2030, 2031, 2032, 2033] as const) {
        const model = cardModel(cardBuild(holedFound, open)!, year, new Set(['combiner-fy2025']), COMBINER_CARD_OPTIONS);
        const payment = model.lines.find((l) => l.id === 'payment')!;
        expect([payment.text, payment.needs], `${year}`).toEqual([DASH, 'Combined education spending in FY2025 is blank']);
        expect(compareRows(typed.result, holedFound, year, new Set([open]))[0]!.combinedFoundationText).toBe(DASH);
      }
      // 2034 does not use FY2025 spending: numbers.
      expect(compareRows(typed.result, holedFound, 2034, new Set([open]))[0]!.combinedFoundationText).toBe('$0.8402');
    });
  });

  it('group 2: three of eight can be combined, and the line says so', () => {
    const g = group(2);
    expect(leftOutLine(g.members, REAL, { kind: 'group', number: 2 })).toBe(
      'These rates are for the 3 districts that can be combined, not all 8 in Group 2.',
    );
    expect(leftOutLine(g.members, REAL, null)).toBe('These rates are for the 3 districts that can be combined, not all 8 in Group 2.');
    expect(leftOutLine(g.members.slice(1), REAL, { kind: 'group', number: 2 })).toBeNull();
  });

  it('Windham Northeast: no town can be ticked, every town keeps its row, and step 9 has no row and no throw', () => {
    const su = REAL.sus['su/windham-northeast']!;
    const wne = run(su.districts, '5');
    const ticks = carryTicks(new Set(), new Set(), wne.towns);
    expect(ticks.size).toBe(0);
    expect(noTownText(wne.towns)).not.toBeNull();
    expect(resultRows(wne.result.towns, wne.towns, ticks)).toHaveLength(wne.result.towns.length);
    const found = foundationForTowns(wne.result, { boxes: boxesFor('1000000'), series: SERIES });
    expect(compareRows(wne.result, found, 2034, ticks)).toEqual([]);
    expect(cardBuild(found, null)).toBe(found.district);
    expect(found.district).not.toBeNull();
    const ready = su.districts.filter((s) => REAL.districts[s]?.blockers.length === 0).length;
    expect(leftOutLine(su.districts, REAL, { kind: 'union', slug: 'su/windham-northeast' })).toBe(
      ready === su.districts.length ? null : `These rates are for the ${ready} districts that can be combined, not all ${su.districts.length} in ${su.label}.`,
    );
  });
});
