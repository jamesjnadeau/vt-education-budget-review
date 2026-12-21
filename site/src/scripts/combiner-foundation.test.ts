/**
 * Step 9's model: the foundation card for the pooled district, one build per
 * town the combiner computed, each on that town's own pooled rate tree.
 *
 * The parameters are the real FY2026 file (all signed) joined to the foundation
 * set, as the page will join them (`foundationFor`): the SYNTHETIC example set
 * for the arithmetic, and the real signed fy2030-foundation.yaml once, to show
 * the card then has numbers. Members are small fixtures, so every number can be
 * checked by hand.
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
  walk,
  type CalcNode,
  type CombinerMember,
  type CombinerOptions,
  type CombinerResult,
  type DeflatorRecord,
  type FoundationBoxValues,
  type MembershipInput,
  type ParameterSet,
} from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import type { PrefillSpending } from './adm-prefill.ts';
import {
  COMBINER_CARD_BOXES,
  COMBINER_CARD_LABELS,
  COMBINER_CARD_OPTIONS,
  COMBINER_CARD_STEPS,
  combinerFy2025,
  foundationForTowns,
  foundationTownRows,
  type CombinerFoundation,
} from './combiner-foundation.ts';
import type { CombinerShareState } from './combiner-share.ts';
import { COMBINER_STEP_SET, COMBINER_STEPS } from './combiner-steps.ts';
import { planCombiner, type CombinerData } from './combiner-view.ts';
import { loadLowerLimitFixture } from './fixtures/combiner-lower-limit-fixture.ts';
import { DASH, cardModel, type CardLine, type CardModel } from './foundation-card.ts';
import { trimDeflator } from './foundation-data.ts';
import { sumPredecessorSpending } from './foundation-prefill.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PARAMETER_DIR = join(HERE, '..', '..', '..', 'model', 'parameters');
const FY2026 = loadParameterFile(join(PARAMETER_DIR, 'fy2026.yaml'));
const SIGNED_FOUNDATION = loadParameterFile(join(PARAMETER_DIR, 'fy2030-foundation.yaml'));

/** FY2026 joined to the SYNTHETIC foundation set: what the page passes `runCombiner` in example terms. */
const WITH_EXAMPLE_SET = (): ParameterSet => mergeParameterSets(FY2026, exampleFoundationParameters());

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** Pupils in every band and both years, and the three counts that carry a weight. */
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

function member(
  entity: string,
  membership: MembershipInput,
  spending: number | null,
  towns: ReadonlyArray<readonly [string, number | null]>,
): CombinerMember {
  return {
    entity,
    membership: { ...membership, entity },
    education_spending: spending,
    act84_decrease: 0,
    towns: towns.map(([town, cla]) => ({ town, cla, cla_source: 'test fixture' })),
  };
}

const OPTIONS: CombinerOptions = {
  consolidation_factor: 1,
  pooled_act84_decrease: 0,
  pooled_persons_per_square_mile: 120,
  statewide_average_per_pupil: 10_000,
  town_districts: {},
};

/** Two districts, three towns with three different CLAs. */
const POOL = (): CombinerMember[] => [
  member('ud/a', district('ud/a', 1), 5_000_000, [['town/a', 0.8], ['town/a2', 1.05]]),
  member('ud/b', district('ud/b', 2), 11_000_000, [['town/b', 1.1]]),
];

const BOXES: FoundationBoxValues = { fy2025Spending: 15_000_000, statewideRate: 1.0, supplementalYield: 10_000 };

function run(members: CombinerMember[], parameters: ParameterSet = WITH_EXAMPLE_SET(), opts: CombinerOptions = OPTIONS): CombinerResult {
  return runCombiner(parameters, members, opts);
}

function line(model: CardModel, id: CardLine['id']): CardLine {
  const found = model.lines.find((l) => l.id === id);
  if (found === undefined) throw new Error(`no ${id} line`);
  return found;
}

/** The ids of every node under a root. */
function idsUnder(root: CalcNode): Set<string> {
  const ids = new Set<string>();
  walk(root, (n) => ids.add(n.id));
  return ids;
}

const NOTHING_BLANK: ReadonlySet<string> = new Set();

const spend = (value: number): PrefillSpending => ({ value, pupils: 100, pupil_measure: 'long_term_weighted_adm' });

// ---------------------------------------------------------------------------
// FY2025 spending
// ---------------------------------------------------------------------------

describe('combinerFy2025', () => {
  const SPENDING: Record<string, Record<string, PrefillSpending>> = {
    'ud/a': { '2025': spend(4_000_000), '2026': spend(5_000_000) },
    'ud/b': { '2025': spend(9_500_000) },
    'ud/none': { '2026': spend(7_000_000) },
    'ud/zero': { '2025': spend(0) },
  };

  it('adds the members’ FY2025 figures when every member has one above 0', () => {
    const sum = combinerFy2025(['ud/a', 'ud/b'], SPENDING);
    expect(sum).toEqual({ value: 13_500_000, note: 'from the AOE figures for FY2025, added up for 2 districts' });
    expect(sum?.value).toBe(sumPredecessorSpending(['ud/a', 'ud/b'], SPENDING)?.value);
  });

  it('gives no sum when one member has no FY2025 figure: a sum with a hole would look whole', () => {
    expect(sumPredecessorSpending(['ud/a', 'ud/none'], SPENDING)).toBeNull();
    expect(combinerFy2025(['ud/a', 'ud/none'], SPENDING)).toBeNull();
    expect(combinerFy2025(['ud/a', 'ud/missing'], SPENDING)).toBeNull();
    expect(combinerFy2025(['ud/none', 'ud/a', 'ud/b'], SPENDING)).toBeNull();
  });

  it('gives no sum when one member’s figure is 0, and none for no members', () => {
    expect(combinerFy2025(['ud/a', 'ud/zero'], SPENDING)).toBeNull();
    expect(combinerFy2025([], SPENDING)).toBeNull();
  });

  it('says "1 district" for a group of one', () => {
    expect(combinerFy2025(['ud/b'], SPENDING)).toEqual({ value: 9_500_000, note: 'from the AOE figures for FY2025, added up for 1 district' });
  });
});

// ---------------------------------------------------------------------------
// foundationForTowns
// ---------------------------------------------------------------------------

describe('foundationForTowns: one build per town, on that town’s pooled tree', () => {
  const result = run(POOL());
  const found = foundationForTowns(result, { boxes: BOXES, series: exampleDeflator() });

  it('has one entry per town the combiner computed, in its order; the district lines are the first town’s', () => {
    expect(result.townTrees.map((t) => t.town)).toEqual(['town/a', 'town/a2', 'town/b']);
    expect(found.towns.map((t) => t.town)).toEqual(['town/a', 'town/a2', 'town/b']);
    expect(found.district).toBe(found.towns[0]?.foundation);
  });

  it('builds each town on its own pooled rate tree: its CLA divisor and its pooled billed rate, the same nodes', () => {
    found.towns.forEach(({ foundation }, i) => {
      const tree = result.townTrees[i]!.pooled;
      for (const year of FOUNDATION_YEARS) {
        const y = foundation.years[year];
        // The difference node is (billed rate, the rate it is compared with).
        expect(y.difference.inputs[1], `${tree.town} ${year}`).toBe(tree.billedRate);
        const under = idsUnder(y.billedRate);
        expect(under.has(tree.claDivisor.id), `${tree.town} ${year}`).toBe(true);
        // In the years of the move the rate keeps a share of the gap from the town's pooled equalized rate.
        expect(under.has(tree.equalizedRate.id), `${tree.town} ${year}`).toBe(year !== 2034);
        for (const other of result.townTrees) {
          if (other.town !== tree.town) expect(under.has(other.pooled.claDivisor.id), `${tree.town} uses ${other.town}`).toBe(false);
        }
      }
    });
  });

  it('builds on the pooled district’s own membership and spending nodes, the ones Result shows', () => {
    const m = result.pooled.membership;
    for (const { foundation } of found.towns) {
      expect(foundation.weightedMembership.inputs[0]).toBe(m.longTermMembership);
      const under = idsUnder(foundation.years[2034].supplemental);
      for (const node of [result.pooled.spending, m.longTermMembership, m.prekindergartenMembership, m.povertyCount, m.englishLearnerCount]) {
        expect(under.has(node.id), node.label).toBe(true);
      }
    }
  });

  it('gives every town the same payment, limit and gap; only the rates differ, through each town’s CLA divisor', () => {
    const [first, ...rest] = found.towns;
    for (const year of FOUNDATION_YEARS) {
      const f = first!.foundation.years[year];
      expect(f.payment.value, `${year}`).not.toBeNull();
      for (const { town, foundation } of rest) {
        const y = foundation.years[year];
        expect(y.payment.value, `${town} ${year} payment`).toBe(f.payment.value);
        expect(y.cap.value, `${town} ${year} cap`).toBe(f.cap.value);
        expect(y.supplemental.value, `${town} ${year} extra spending`).toBe(f.supplemental.value);
        expect(y.equalizedRate.value, `${town} ${year} equalized`).toBe(f.equalizedRate.value);
      }
      expect(first!.foundation.gap.value).toBe(rest[0]!.foundation.gap.value);
      const billed = found.towns.map((t) => t.foundation.years[year].billedRate.value as number);
      expect(new Set(billed).size, `${year} billed rates`).toBe(3);
      found.towns.forEach(({ town, foundation }, i) => {
        const divisor = result.townTrees[i]!.pooled.claDivisor.value as number;
        expect(foundation.years[year].billedRate.value as number, `${town} ${year}`).toBeCloseTo(
          (foundation.years[year].equalizedRate.value as number) / divisor,
          10,
        );
      });
    }
  });

  it('works out the hand-checkable figures: base today, payment, FY2025 spending restated, and town/a’s billed rate', () => {
    const f = found.district!;
    const m = result.pooled.membership;
    // Price change 110/100 (the SYNTHETIC series): base 10,000 restated up to 11,000; FY2025 spending 15,000,000 to 16,500,000.
    expect(f.priceRatio.value).toBeCloseTo(1.1, 12);
    expect(f.baseToday.value).toBe(11_000);
    expect(f.fy2025SpendingToday.value).toBe(16_500_000);
    // SYNTHETIC weights: pre-K -0.5, poverty 1, English learners 0.1.
    const weighted =
      (m.longTermMembership.value as number) -
      0.5 * (m.prekindergartenMembership.value as number) +
      (m.povertyCount.value as number) +
      0.1 * (m.englishLearnerCount.value as number);
    expect(f.weightedMembership.value as number).toBeCloseTo(weighted, 9);
    expect(f.formulaPayment.value as number).toBeCloseTo(11_000 * weighted, 6);
    expect(f.gap.value as number).toBeCloseTo(16_500_000 - 11_000 * weighted, 6);
    // 2030 adds 80% of the gap; 2034 is the formula payment alone.
    expect(f.years[2030].payment.value as number).toBeCloseTo(11_000 * weighted + 0.8 * (f.gap.value as number), 6);
    expect(f.years[2034].payment.value).toBe(f.formulaPayment.value);
    const a = found.towns[0]!.foundation.years[2034];
    // Billed = equalized over (CLA 0.8 over the FY2026 statewide adjustment, rounded to 4 places as the State does).
    const adjustment = FY2026.parameters.get('tax.statewide_adjustment')!.value as number;
    expect(a.billedRate.value as number).toBeCloseTo((a.equalizedRate.value as number) / (Math.round((0.8 / adjustment) * 1e4) / 1e4), 12);
  });
});

describe('foundationForTowns: towns with no step-9 row, a blank pool, no foundation set', () => {
  // Q30: a town both members list, with no other district, now gets a pooled tree (the next test).
  // A third district outside the pool (ud/c) keeps the refusal these two tests are about.
  const OUTSIDE: CombinerOptions = { ...OPTIONS, town_districts: { 'town/shared': ['ud/a', 'ud/b', 'ud/c'] } };

  it('has no entry for a town served by more than one district', () => {
    const members = [
      member('ud/a', district('ud/a', 1), 5_000_000, [['town/a', 0.8], ['town/shared', 0.9]]),
      member('ud/b', district('ud/b', 2), 11_000_000, [['town/b', 1.1], ['town/shared', 0.9]]),
    ];
    const result = run(members, WITH_EXAMPLE_SET(), OUTSIDE);
    expect(result.towns.map((t) => t.town)).toContain('town/shared');
    const found = foundationForTowns(result, { boxes: BOXES, series: exampleDeflator() });
    expect(found.towns.map((t) => t.town)).toEqual(['town/a', 'town/b']);
    expect(foundationTownRows(result, found, 2034).map((r) => r.town)).toEqual(['town/a', 'town/b']);
  });

  it('has an entry for a town every serving district joins, built on its pooled tree (Q30)', () => {
    const members = [
      member('ud/a', district('ud/a', 1), 5_000_000, [['town/a', 0.8], ['town/shared', 0.9]]),
      member('ud/b', district('ud/b', 2), 11_000_000, [['town/b', 1.1], ['town/shared', 0.9]]),
    ];
    const result = run(members);
    const found = foundationForTowns(result, { boxes: BOXES, series: exampleDeflator() });
    expect(found.towns.map((t) => t.town)).toEqual(['town/a', 'town/shared', 'town/b']);
    const rows = foundationTownRows(result, found, 2034);
    expect(rows.map((r) => r.town)).toEqual(['town/a', 'town/shared', 'town/b']);
    const shared = rows.find((r) => r.town === 'town/shared')!;
    expect([shared.combinedTodayText, shared.combinedFoundationText, shared.differenceText]).not.toContain(DASH);
  });

  it('builds the district lines once on a blank divisor when no town has a tree, and never throws', () => {
    const members = [
      member('ud/a', district('ud/a', 1), 5_000_000, [['town/shared', 0.9]]),
      member('ud/b', district('ud/b', 2), 11_000_000, [['town/shared', 0.9]]),
    ];
    const result = run(members, WITH_EXAMPLE_SET(), OUTSIDE);
    expect(result.townTrees).toEqual([]);
    const found = foundationForTowns(result, { boxes: BOXES, series: exampleDeflator() });
    expect(found.towns).toEqual([]);
    expect(found.district).not.toBeNull();
    const model = cardModel(found.district!, 2034, NOTHING_BLANK, COMBINER_CARD_OPTIONS);
    expect(model.blocked).toBe('none');
    // Payment and limit do not rest on a town; every rate does.
    expect(line(model, 'payment').text).not.toBe(DASH);
    expect(line(model, 'limit').text).not.toBe(DASH);
    for (const id of ['statewide_part', 'extra_part', 'compare'] as const) {
      expect(line(model, id).text, id).toBe(DASH);
      expect(line(model, id).needs, id).toBe('We need a number from an earlier step. Fill in the blank boxes there.');
    }
    expect(model.todayText).toBe(DASH);
    expect(model.foundationText).toBe(DASH);
    expect(foundationTownRows(result, found, 2034)).toEqual([]);
  });

  it('shows dashes and a needs line, never a throw, when the pool itself is blank (a member’s count unpublished)', () => {
    const members = [
      member('ud/a', district('ud/a', 1), 5_000_000, [['town/a', 0.8]]),
      member('ud/b', { ...district('ud/b', 2), adm_years: district('ud/b', 2).adm_years.map((y) => ({ ...y, kindergarten_through_5: null })) }, 11_000_000, [['town/b', 1.1]]),
    ];
    const result = run(members);
    expect(result.pooled.perPupil.value).toBeNull();
    const found = foundationForTowns(result, { boxes: BOXES, series: exampleDeflator() });
    expect(found.towns.map((t) => t.town)).toEqual(['town/a', 'town/b']);
    for (const year of FOUNDATION_YEARS) {
      const model = cardModel(found.district!, year, NOTHING_BLANK, COMBINER_CARD_OPTIONS);
      expect(model.blocked).toBe('none');
      // Only the statewide part (the assumed rate over the town's CLA) does not rest on the pool.
      for (const l of model.lines.filter((x) => x.id !== 'statewide_part')) {
        expect(l.text, `${year} ${l.id}`).toBe(DASH);
        expect(l.needs, `${year} ${l.id}`).not.toBeNull();
      }
    }
    for (const row of foundationTownRows(result, found, 2034)) {
      expect(row.combinedTodayText).toBe(DASH);
      expect(row.combinedFoundationText).toBe(DASH);
      expect(row.differenceText).toBe(DASH);
    }
  });

  it('gives nothing, and does not throw, when the parameters have no foundation set', () => {
    const result = run(POOL(), FY2026);
    expect(foundationForTowns(result, { boxes: BOXES, series: exampleDeflator() })).toEqual({ district: null, towns: [] });
  });

  it('leaves the combiner’s own output as it was: the foundation builds only add nodes', () => {
    const before = run(POOL());
    const towns = JSON.stringify(before.towns.map((t) => [t.town, t.today?.billedRate.value, t.pooled?.billedRate.value, t.delta]));
    foundationForTowns(before, { boxes: BOXES, series: exampleDeflator() });
    expect(JSON.stringify(before.towns.map((t) => [t.town, t.today?.billedRate.value, t.pooled?.billedRate.value, t.delta]))).toBe(towns);
    const plain = run(POOL(), FY2026);
    expect(before.towns.map((t) => t.pooled?.billedRate.value)).toEqual(plain.towns.map((t) => t.pooled?.billedRate.value));
  });
});

describe('FY2025 spending: a member with no figure gives dashes and the needs line, never a sum with a hole', () => {
  const result = run(POOL());
  const spending = { 'ud/a': { '2025': spend(4_000_000) }, 'ud/b': { '2026': spend(11_000_000) } };

  it('leaves the box blank, so the years of the move show a dash and name the box; 2034 does not need it', () => {
    const fy2025 = combinerFy2025(['ud/a', 'ud/b'], spending);
    expect(fy2025).toBeNull();
    const boxes: FoundationBoxValues = { ...BOXES, fy2025Spending: fy2025?.value ?? null };
    const found = foundationForTowns(result, { boxes, series: exampleDeflator() });
    const district = found.district!;
    expect(district.fy2025SpendingToday.value).toBeNull();
    expect(district.gap.value).toBeNull();
    const blank = new Set(['combiner-fy2025']);
    for (const year of [2030, 2031, 2032, 2033] as const) {
      const model = cardModel(district, year, blank, COMBINER_CARD_OPTIONS);
      expect(line(model, 'payment').text, `${year}`).toBe(DASH);
      expect(line(model, 'payment').needs, `${year}`).toBe('Combined education spending in FY2025 is blank');
    }
    expect(line(cardModel(district, 2034, blank, COMBINER_CARD_OPTIONS), 'payment').text).not.toBe(DASH);
  });

  it('fills the box when every member has a figure, and the years of the move then have numbers', () => {
    const fy2025 = combinerFy2025(['ud/a', 'ud/b'], { ...spending, 'ud/b': { '2025': spend(10_000_000) } });
    expect(fy2025?.value).toBe(14_000_000);
    const found = foundationForTowns(result, { boxes: { ...BOXES, fy2025Spending: fy2025!.value }, series: exampleDeflator() });
    expect(found.district!.fy2025SpendingToday.value).toBe(15_400_000);
    for (const year of FOUNDATION_YEARS) {
      expect(line(cardModel(found.district!, year, NOTHING_BLANK, COMBINER_CARD_OPTIONS), 'payment').text, `${year}`).not.toBe(DASH);
    }
  });
});

describe('with the real, signed foundation file', () => {
  /** The real price series the page ships, when the build has made it; the SYNTHETIC one otherwise. */
  function series(): DeflatorRecord {
    const file = join(HERE, '..', 'generated', 'deflator.json');
    return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as DeflatorRecord) : exampleDeflator();
  }

  it('has all 21 entries signed', () => {
    expect(SIGNED_FOUNDATION.parameters.size).toBe(21);
    for (const p of SIGNED_FOUNDATION.parameters.values()) expect(p.citation.verified, p.key).toBe(true);
  });

  it('shows numbers, not dashes, for a ready pool, and the trimmed series gives the same card', () => {
    const result = run(POOL(), mergeParameterSets(FY2026, SIGNED_FOUNDATION));
    const full = series();
    const found = foundationForTowns(result, { boxes: BOXES, series: full });
    expect(found.towns).toHaveLength(3);
    for (const year of FOUNDATION_YEARS) {
      const model = cardModel(found.district!, year, NOTHING_BLANK, COMBINER_CARD_OPTIONS);
      expect(model.blocked, `${year}`).toBe('none');
      expect(model.topLine).toBeNull();
      for (const l of model.lines) expect(l.text, `${year} ${l.id}`).not.toBe(DASH);
      for (const row of foundationTownRows(result, found, year)) {
        expect(row.combinedTodayText, `${row.town} ${year}`).not.toBe(DASH);
        expect(row.combinedFoundationText, `${row.town} ${year}`).not.toBe(DASH);
        expect(row.differenceText, `${row.town} ${year}`).not.toBe(DASH);
      }
    }
    const again = run(POOL(), mergeParameterSets(FY2026, SIGNED_FOUNDATION));
    const trimmed = foundationForTowns(again, { boxes: BOXES, series: trimDeflator(full, 2025) });
    for (const year of FOUNDATION_YEARS) {
      expect(cardModel(trimmed.district!, year, NOTHING_BLANK, COMBINER_CARD_OPTIONS)).toEqual(
        cardModel(found.district!, year, NOTHING_BLANK, COMBINER_CARD_OPTIONS),
      );
      expect(foundationTownRows(again, trimmed, year)).toEqual(foundationTownRows(result, found, year));
    }
  });

  it('shows dashes in every row while one foundation number is not checked, even in a year that does not use it', () => {
    // The 2031 limit share is not under the 2034 rate, so the 2034 rate has a value: the card's rule hides it.
    const params = new Map(SIGNED_FOUNDATION.parameters);
    const p = params.get('foundation_formula.supplemental_cap_share.fy2031')!;
    params.set(p.key, { ...p, citation: { ...p.citation, verified: false } });
    const result = run(POOL(), mergeParameterSets(FY2026, { ...SIGNED_FOUNDATION, parameters: params }));
    const found = foundationForTowns(result, { boxes: BOXES, series: series() });
    expect(cardModel(found.district!, 2034, NOTHING_BLANK, COMBINER_CARD_OPTIONS).blocked).toBe('unverified');
    for (const { foundation } of found.towns) expect(foundation.years[2034].billedRate.value).not.toBeNull();
    for (const row of foundationTownRows(result, found, 2034)) {
      expect([row.combinedTodayText, row.combinedFoundationText, row.differenceText], row.town).toEqual([DASH, DASH, DASH]);
    }
  });

  /** The real signed set with one key flipped to unverified and unsigned: a scratch copy, the loaded set is not touched. */
  function unverified(key: string): ParameterSet {
    const params = new Map(SIGNED_FOUNDATION.parameters);
    const p = params.get(key)!;
    params.set(key, { ...p, citation: { ...p.citation, verified: false, verified_by: null, verified_date: null } });
    return { ...SIGNED_FOUNDATION, parameters: params };
  }

  /** Every parameter key under any year's roots of a build: the keys the card's numbers rest on. */
  function keysRead(found: CombinerFoundation): Set<string> {
    const keys = new Set<string>();
    for (const { foundation } of found.towns) {
      for (const year of FOUNDATION_YEARS) {
        for (const root of foundation.rootsFor(year)) walk(root, (n) => n.parameters.forEach((p) => keys.add(p.key)));
      }
    }
    return keys;
  }

  /**
   * The foundation file's keys the engine does not read yet (the card leaves these figures out; see its
   * omissions). Their status cannot reach the card, here or on /model/: the card's rule is "any node under any
   * year's roots" (spec), so flipping one leaves the numbers as they are.
   */
  const UNREAD = [
    'foundation_formula.categorical_base_amount',
    'foundation_formula.weights.english_learner.level_1',
    'foundation_formula.weights.english_learner.level_2_3',
    'foundation_formula.weights.english_learner.level_4',
    'foundation_formula.weights.english_learner.newcomer_slife',
    'foundation_formula.weights.special_education.category_a',
    'foundation_formula.weights.special_education.category_b',
    'foundation_formula.weights.special_education.category_c',
  ];

  it('turns the card and every row to dashes, in every year, for each of the 13 keys it reads flipped to unverified', () => {
    const signed = foundationForTowns(run(POOL(), mergeParameterSets(FY2026, SIGNED_FOUNDATION)), { boxes: BOXES, series: series() });
    const read = keysRead(signed);
    const keys = [...SIGNED_FOUNDATION.parameters.keys()];
    expect(keys).toHaveLength(21);
    expect(keys.filter((k) => !read.has(k))).toEqual(UNREAD);
    expect(keys.filter((k) => read.has(k))).toHaveLength(13);
    const before = JSON.stringify([...SIGNED_FOUNDATION.parameters.values()].map((p) => p.citation));
    for (const key of keys) {
      const result = run(POOL(), mergeParameterSets(FY2026, unverified(key)));
      const found = foundationForTowns(result, { boxes: BOXES, series: series() });
      expect(found.towns, key).toHaveLength(3);
      for (const year of FOUNDATION_YEARS) {
        const model = cardModel(found.district!, year, NOTHING_BLANK, COMBINER_CARD_OPTIONS);
        const rows = foundationTownRows(result, found, year);
        if (!read.has(key)) {
          // Not read: the card is the all-signed card, numbers and all.
          expect(model, `${key} ${year}`).toEqual(cardModel(signed.district!, year, NOTHING_BLANK, COMBINER_CARD_OPTIONS));
          continue;
        }
        expect(model.blocked, `${key} ${year}`).toBe('unverified');
        for (const l of model.lines) expect(l.text, `${key} ${year} ${l.id}`).toBe(DASH);
        for (const s of model.strip) expect([s.paymentText, s.rateText], `${key} ${year} strip ${s.year}`).toEqual([DASH, DASH]);
        expect([model.todayText, model.foundationText, model.differenceText], `${key} ${year}`).toEqual([DASH, DASH, DASH]);
        expect(rows, `${key} ${year}`).toHaveLength(3);
        for (const row of rows) {
          expect([row.combinedTodayText, row.combinedFoundationText, row.differenceText], `${key} ${year} ${row.town}`).toEqual([DASH, DASH, DASH]);
        }
      }
    }
    expect(JSON.stringify([...SIGNED_FOUNDATION.parameters.values()].map((p) => p.citation))).toBe(before);
  });

  it('gives no card, and does not throw, when any one of the 21 keys is missing from the merged set', () => {
    for (const key of SIGNED_FOUNDATION.parameters.keys()) {
      const params = new Map(SIGNED_FOUNDATION.parameters);
      params.delete(key);
      const result = run(POOL(), mergeParameterSets(FY2026, { ...SIGNED_FOUNDATION, parameters: params }));
      expect(foundationForTowns(result, { boxes: BOXES, series: series() }), key).toEqual({ district: null, towns: [] });
    }
  });
});

// ---------------------------------------------------------------------------
// The per-town rows
// ---------------------------------------------------------------------------

describe('foundationTownRows', () => {
  it('gives each town its CLA, its rate if combined under today’s rules and under the new formula, and the change', () => {
    const members = [...POOL(), member('ud/c', district('ud/c', 1), 5_000_000, [['town/no-cla', null]])];
    const result = run(members);
    const found = foundationForTowns(result, { boxes: BOXES, series: exampleDeflator() });
    for (const year of FOUNDATION_YEARS) {
      const rows = foundationTownRows(result, found, year);
      expect(rows.map((r) => r.town)).toEqual(['town/a', 'town/a2', 'town/b', 'town/no-cla']);
      expect(rows.map((r) => r.cla)).toEqual([formatValue(0.8, 'ratio'), formatValue(1.05, 'ratio'), formatValue(1.1, 'ratio'), DASH]);
      rows.forEach((row, i) => {
        const tree = result.townTrees[i]!.pooled;
        const y = found.towns[i]!.foundation.years[year];
        expect(row.combinedTodayText, row.town).toBe(formatValue(tree.billedRate.value, 'rate_per_100'));
        expect(row.combinedFoundationText, row.town).toBe(formatValue(y.billedRate.value, 'rate_per_100'));
        const change = y.difference.value;
        const size = formatValue(Math.abs(change ?? 0), 'rate_per_100');
        expect(row.differenceText, row.town).toBe(change === null ? DASH : change > 0 ? `${size} more` : change < 0 ? `${size} less` : 'no change');
      });
      expect(rows[0]!.combinedTodayText).not.toBe(DASH);
      expect(rows[3]!.combinedTodayText).toBe(DASH);
      expect(rows[3]!.combinedFoundationText).toBe(DASH);
    }
  });

  it('is empty when there is no foundation set', () => {
    const result = run(POOL(), FY2026);
    expect(foundationTownRows(result, foundationForTowns(result, { boxes: BOXES, series: null }), 2034)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// The combiner's words and boxes on the card
// ---------------------------------------------------------------------------

describe('the combiner’s card options', () => {
  const result = run(POOL());
  const found = foundationForTowns(result, { boxes: BOXES, series: exampleDeflator() });

  it('says "if combined" and "under today’s rules", never "your" or "today’s rate"', () => {
    const model = cardModel(found.district!, 2030, NOTHING_BLANK, COMBINER_CARD_OPTIONS);
    expect(model.todayLabel).toBe('Rate if combined, under today’s rules');
    expect(model.foundationLabel).toBe('Rate if combined, under the new formula, an assumption');
    expect(line(model, 'compare').label).toBe('Change from the rate under today’s rules, an assumption');
    expect(line(model, 'payment').label).toBe('The State would pay the combined district at least');
    // In 2031 to 2033 the floor could make the payment lower, so no "at least" (owner decision F3(a)).
    for (const year of [2031, 2032, 2033] as const) {
      const later = line(cardModel(found.district!, year, NOTHING_BLANK, COMBINER_CARD_OPTIONS), 'payment');
      expect([later.label, later.direction], String(year)).toEqual(['The State would pay the combined district', null]);
    }
    const texts = [
      model.todayLabel,
      model.foundationLabel,
      ...model.lines.flatMap((l) => [l.label, l.needs ?? '', l.note ?? '']),
      model.phaseInNote,
      model.capNote,
      model.dollarsNote,
      model.rateUnitNote,
      ...Object.values(COMBINER_CARD_LABELS),
    ];
    // The step's own title ("Check your group") is the page's name for it, not a "your" of the card.
    const title = `“${COMBINER_STEP_SET.titleOf('students')}”`;
    for (const text of texts) expect(text.replace(title, '“…”')).not.toMatch(/\byour\b|today’s rate|Students step/i);
  });

  it('asks for the student counts on the combiner’s own step, by its title', () => {
    expect(COMBINER_STEP_SET.titleOf('students')).toBe('Check your group');
    expect(COMBINER_CARD_LABELS.studentsNeeds).toBe(
      'We need the student counts of the whole group. Fill in the box on the “Check your group” step.',
    );
  });

  it('maps only the /model/ boxes the combiner has, to boxes on its own steps or step 9', () => {
    expect(COMBINER_CARD_BOXES).toEqual({
      'fy2025-spending': 'combiner-fy2025',
      'foundation-rate': 'combiner-frate',
      econ: 'combiner-poverty',
      'econ-prior': 'combiner-poverty',
      el: 'combiner-el',
      'el-prior': 'combiner-el',
      spending: 'combiner-factor',
      'state-placed': 'combiner-state-placed',
    });
    const onPage = new Set([...COMBINER_STEP_SET.steps.flatMap((s) => s.boxes), 'combiner-fy2025', 'combiner-frate', 'combiner-fyield']);
    for (const box of Object.values(COMBINER_CARD_BOXES)) expect(onPage.has(box), box).toBe(true);
  });

  it('names, for each box on an earlier step, that step’s title; the card’s own boxes have none', () => {
    const expected: Record<string, string> = {};
    for (const s of COMBINER_STEPS) for (const box of s.boxes) expected[box] = s.title;
    expect(COMBINER_CARD_STEPS).toEqual(expected);
    expect(COMBINER_CARD_STEPS['combiner-state-placed']).toBe('Check your group');
    expect(COMBINER_CARD_STEPS['combiner-poverty']).toBe('Counting some students extra');
    for (const box of ['combiner-fy2025', 'combiner-frate', 'combiner-fyield']) expect(COMBINER_CARD_STEPS[box], box).toBeUndefined();
    expect(COMBINER_CARD_OPTIONS.stepNames).toBe(COMBINER_CARD_STEPS);
  });

  it('names a blank pooled count by the combiner’s box and its step, and never a /model/ box', () => {
    const members = [
      member('ud/a', district('ud/a', 1), 5_000_000, [['town/a', 0.8]]),
      member('ud/b', { ...district('ud/b', 2), poverty_185_fpl: null }, 11_000_000, [['town/b', 1.1]]),
    ];
    const blankPoverty = run(members);
    const f = foundationForTowns(blankPoverty, { boxes: BOXES, series: exampleDeflator() });
    const named = cardModel(f.district!, 2034, new Set(['combiner-poverty']), COMBINER_CARD_OPTIONS);
    expect(line(named, 'payment').text).toBe(DASH);
    expect(line(named, 'payment').needs).toBe(
      'Students from lower-income homes is blank. Fill it in on the “Counting some students extra” step.',
    );
    const modelIds = cardModel(f.district!, 2034, new Set(['econ', 'el', 'prek-1', 'spending', 'cla']), COMBINER_CARD_OPTIONS);
    for (const l of modelIds.lines) {
      expect(l.needs ?? '', l.id).not.toMatch(/low-income|learning English|Pre-K|Education spending|appraisal|lower-income/);
    }
  });
});

// ---------------------------------------------------------------------------
// Real data: group 17, where no member publishes a State-placed count
// ---------------------------------------------------------------------------

const GENERATED = join(HERE, '..', 'generated');
const REAL_FILES = ['combiner.json', 'resolved-adm.json', 'deflator.json'].map((f) => join(GENERATED, f));

describe.skipIf(!REAL_FILES.every((f) => existsSync(f)))('group 17 on the real files: the State-placed box', () => {
  const read = <T,>(file: string): T => JSON.parse(readFileSync(join(GENERATED, file), 'utf8')) as T;
  // AOE's long-term counts already hold State-placed students, so on the real combiner data the box is
  // not needed (P1, Q39). These tests are about the yearly-count path a year without AOE counts falls
  // back to, so group 17 comes from the frozen FY2026 inputs (fixtures/combiner-lower-limit-fixture.ts),
  // where it has no AOE counts. Spending and the deflator are still the real files.
  const DATA = loadLowerLimitFixture();
  const SPENDING = read<{ spending: Record<string, Record<string, PrefillSpending>> }>('resolved-adm.json').spending;
  const SERIES = trimDeflator(read<DeflatorRecord>('deflator.json'), 2025);
  const PARAMETERS = mergeParameterSets(FY2026, SIGNED_FOUNDATION);
  const group = DATA.groupings.find((g) => g.number === 17)!;

  /** The share state the page reads: the group's districts, the counts no member publishes typed in, State-placed as given. */
  function state(statePlaced: string): CombinerShareState {
    const avg = FY2026.inputs.get('statewide_average_per_pupil')?.value ?? null;
    return {
      year: 2026,
      districts: [...group.members],
      factor: '1',
      act84: '0',
      density: '80',
      statePlaced,
      poverty: '2000',
      el: '150',
      school: '',
      enrollment: '',
      schoolIn: '',
      avg: avg === null ? '' : String(avg),
      povertyEstimate: false,
      elEstimate: false,
    };
  }

  function step9(statePlaced: string) {
    const plan = planCombiner(state(statePlaced), DATA);
    if (plan.kind !== 'ready') throw new Error(`group 17 is not ready: ${plan.kind}`);
    const result = runCombiner(PARAMETERS, plan.members, plan.options);
    const fy2025 = combinerFy2025(plan.members.map((m) => m.entity), SPENDING);
    const boxes: FoundationBoxValues = { fy2025Spending: fy2025?.value ?? null, statewideRate: 1, supplementalYield: 12_000 };
    return { plan, result, fy2025, found: foundationForTowns(result, { boxes, series: SERIES }) };
  }

  it('is a group where no member publishes a State-placed count, and the FY2025 sum is whole', () => {
    expect(group.members.length).toBeGreaterThan(1);
    const { plan, fy2025 } = step9('');
    expect(plan.members).toHaveLength(group.members.length);
    for (const slug of group.members) expect(DATA.districts[slug]?.state_placed_fte ?? null, slug).toBeNull();
    expect(fy2025).not.toBeNull();
  });

  it('with State-placed blank: every dashed line names the State-placed box and its step, in every year', () => {
    const { result, found } = step9('');
    expect(result.pooled.membership.longTermMembership.value).toBeNull();
    expect(found.towns.length).toBeGreaterThan(0);
    const blank = new Set(['combiner-state-placed']);
    const needs = 'State-placed students is blank. Fill it in on the “Check your group” step.';
    for (const year of FOUNDATION_YEARS) {
      const model = cardModel(found.district!, year, blank, COMBINER_CARD_OPTIONS);
      expect(model.blocked, `${year}`).toBe('none');
      const dashed = model.lines.filter((l) => l.text === DASH);
      expect(dashed.map((l) => l.id).sort(), `${year}`).toEqual(['compare', 'extra_part', 'extra_spending', 'limit', 'payment']);
      for (const l of dashed) expect(l.needs, `${year} ${l.id}`).toBe(needs);
      for (const row of foundationTownRows(result, found, year)) {
        expect([row.combinedTodayText, row.combinedFoundationText, row.differenceText], `${year} ${row.town}`).toEqual([DASH, DASH, DASH]);
      }
    }
  });

  it('with State-placed typed: numbers in every line and every town row, in every year', () => {
    const { result, found } = step9('10');
    expect(result.pooled.membership.longTermMembership.value).not.toBeNull();
    expect(found.towns.length).toBeGreaterThan(0);
    for (const year of FOUNDATION_YEARS) {
      const model = cardModel(found.district!, year, NOTHING_BLANK, COMBINER_CARD_OPTIONS);
      for (const l of model.lines) {
        expect(l.text, `${year} ${l.id}`).not.toBe(DASH);
        expect(l.needs, `${year} ${l.id}`).toBeNull();
      }
      for (const row of foundationTownRows(result, found, year)) {
        expect([row.combinedTodayText, row.combinedFoundationText, row.differenceText], `${year} ${row.town}`).not.toContain(DASH);
      }
    }
  });
});
