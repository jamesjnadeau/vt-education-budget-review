/**
 * `CardOptions`' word and box overrides. With none, the card says exactly what
 * /model/ says today (pinned here word for word, and against the /model/ markup
 * for the two rate labels). With overrides, every line that said "today", "your",
 * "the Students step" or named a /model/ box says the page's own words and boxes.
 *
 * SYNTHETIC parameters and price series, the engine's pinned scenario (see
 * foundation-card.test.ts): spending 14,000,000, FY2025 spending 12,000,000,
 * yield 10,000, statewide rate 1.00, CLA 0.9.
 */

import { describe, expect, it } from 'vitest';

import {
  FOUNDATION_YEARS,
  buildFoundation,
  createContext,
  exampleDeflator,
  exampleFoundationParameters,
  input,
  mergeParameterSets,
  parameterNode,
  quotient,
  type DeflatorRecord,
  type FoundationResult,
  type ParameterSet,
} from '@vt-budget/model';

import {
  DASH,
  MODEL_CARD_LABELS,
  RATE_UNIT_NOTE,
  cardModel,
  type CardLabels,
  type CardLine,
  type CardModel,
  type CardOptions,
} from './foundation-card.ts';
import { modelPageText } from './wizard/model-page-text.ts';
import { MODEL_MAPS, type FormulaMaps } from './wizard/steps.ts';

function pageParameters(): ParameterSet {
  const citation = {
    statute: 'SYNTHETIC TEST FIXTURE: not a statutory value and not Vermont law',
    session_law: null,
    source_url: null,
    quote: null,
    verified: true,
    verified_date: '2000-01-01',
    verified_by: 'test fixture',
  };
  return {
    fiscal_year: 2027,
    status: 'draft',
    note: null,
    parameters: new Map([
      [
        'tax.statewide_adjustment',
        {
          key: 'tax.statewide_adjustment',
          value: 1,
          unit: 'ratio',
          description: 'the statewide adjustment',
          citation,
          applies_to: null,
          range: null,
          contingent: false,
          is_law: true,
          structural_note: null,
        },
      ],
    ]),
    inputs: new Map(),
  };
}

function build(
  over: { ltm?: number | null; poverty?: number | null; fy2025?: number | null; series?: DeflatorRecord | null } = {},
): FoundationResult {
  const ctx = createContext(mergeParameterSets(pageParameters(), exampleFoundationParameters()));
  const cla = input(ctx, 'Town common level of appraisal', 0.9, 'ratio');
  const divisor = quotient(ctx, 'CLA over the statewide adjustment', cla, parameterNode(ctx, 'tax.statewide_adjustment', 'ratio'), 'ratio');
  const currentEqualized = input(ctx, 'Equalized homestead rate', 1.2, 'rate_per_100');
  return buildFoundation(ctx, {
    longTermMembership: input(ctx, 'Long-term membership', over.ltm === undefined ? 1000 : over.ltm, 'pupils'),
    prekindergartenMembership: input(ctx, 'Prekindergarten membership', 50, 'pupils'),
    povertyCount: input(ctx, 'Pupils whose family is at or below 185 percent of FPL', over.poverty === undefined ? 200 : over.poverty, 'pupils'),
    englishLearnerCount: input(ctx, 'English learners', 20, 'pupils'),
    spending: input(ctx, 'Education spending', 14_000_000, 'usd'),
    claDivisor: divisor,
    currentEqualizedRate: currentEqualized,
    currentBilledRate: quotient(ctx, 'Billed homestead rate', currentEqualized, divisor, 'rate_per_100'),
    boxes: {
      fy2025Spending: over.fy2025 === undefined ? 12_000_000 : over.fy2025,
      statewideRate: 1.0,
      supplementalYield: 10_000,
    },
    series: over.series === undefined ? exampleDeflator() : over.series,
  });
}

function line(model: CardModel, id: CardLine['id']): CardLine {
  const found = model.lines.find((l) => l.id === id);
  if (found === undefined) throw new Error(`no ${id} line`);
  return found;
}

/** Every string the model holds, for "no word X anywhere" checks. */
function strings(model: CardModel): string[] {
  const out: string[] = [];
  const visit = (v: unknown): void => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(visit);
    else if (v !== null && typeof v === 'object') Object.values(v).forEach(visit);
  };
  visit(model);
  return out;
}

const NOTHING_BLANK: ReadonlySet<string> = new Set();

describe('cardModel with no options: /model/’s words, unchanged', () => {
  const model = cardModel(build(), 2030, NOTHING_BLANK, { example: true });

  it('labels the lines as /model/ does', () => {
    expect(model.lines.map((l) => [l.id, l.label])).toEqual([
      ['payment', 'The State would pay your district at least'],
      ['extra_spending', 'Spending above that, at most'],
      ['limit', 'The new formula’s limit on that spending, at least'],
      ['statewide_part', 'The statewide part of your rate, an assumption'],
      ['extra_part', 'Your district’s extra part of the rate, an assumption'],
      ['compare', 'Change from today’s rate, an assumption'],
    ]);
  });

  it('says the notes as /model/ does', () => {
    expect(model.phaseInNote).toBe(
      'In the first years your rate is mostly today’s rate. The gap between today’s rate and the new formula’s rate ' +
        'closes a step at a time. In 2030 your rate keeps 80% of that gap. Then 60%, 40% and 20%.',
    );
    expect(model.capNote).toBe(
      'The limit keeps falling: it is 9% of the base amount times your students in 2035, and 5% from 2039 on.',
    );
    expect(model.rateUnitNote).toBe('Rates are in dollars for each $100 of your home’s value.');
    expect(model.rateUnitNote).toBe(RATE_UNIT_NOTE);
    expect(model.dollarsNote).toBe(
      'All dollars are FY2026 dollars. The figures here are made-up examples, not a forecast. They are built from a ' +
        'stand-in price series and stand-in numbers. We assume your budget is in those dollars too.',
    );
  });

  it('gives the two rate labels the /model/ markup shows beside its rate boxes', () => {
    expect(model.todayLabel).toBe('Your rate as billed today');
    expect(model.foundationLabel).toBe('Your rate under the new formula, an assumption');
    const markup = modelPageText();
    expect(markup).toContain(`<dt>${model.todayLabel}</dt><dd data-card-today>`);
    expect(markup).toContain(`<dt>${model.foundationLabel}</dt><dd data-card-foundation>`);
  });

  it('asks for /model/’s Students step, and names /model/’s boxes', () => {
    expect(line(cardModel(build({ ltm: null }), 2034, NOTHING_BLANK), 'payment').needs).toBe(
      'We need your student counts. Fill in the boxes on the Students step.',
    );
    expect(line(cardModel(build({ poverty: null }), 2034, new Set(['econ'])), 'payment').needs).toBe(
      'Students in low-income homes is blank',
    );
    expect(line(cardModel(build({ fy2025: null }), 2030, new Set(['fy2025-spending'])), 'payment').needs).toBe(
      "Your district's education spending in FY2025 is blank",
    );
  });

  it('is the same model as passing /model/’s labels, box names and maps by hand', () => {
    const byHand: CardOptions = {
      example: true,
      labels: { ...MODEL_CARD_LABELS },
      boxNames: Object.fromEntries(
        ['prek-1', 'k5-1', 'g68-1', 'g912-1', 'prek-2', 'k5-2', 'g68-2', 'g912-2', 'econ', 'econ-prior', 'el', 'el-prior']
          .concat(['fy2025-spending', 'spending', 'foundation-rate', 'cla'])
          .map((id) => [id, id]),
      ),
      maps: MODEL_MAPS,
    };
    for (const year of FOUNDATION_YEARS) {
      for (const [result, blank] of [
        [build(), NOTHING_BLANK],
        [build({ poverty: null, fy2025: null }), new Set(['econ', 'el-prior', 'fy2025-spending'])],
        [build({ ltm: null }), NOTHING_BLANK],
      ] as const) {
        expect(cardModel(result, year, blank, byHand)).toEqual(cardModel(result, year, blank, { example: true }));
      }
    }
  });
});

/** Words that are plainly not /model/'s, so a test can see each one land. */
const OTHER: CardLabels = {
  todayRate: 'T-RATE',
  foundationRate: 'F-RATE',
  changeFromToday: 'CHANGE',
  payment: 'PAY',
  paymentFloorYears: 'PAY-2031-2033',
  statewidePart: 'STATEWIDE, an assumption',
  extraPart: 'EXTRA, an assumption',
  studentsNeeds: 'STUDENTS-NEEDS',
  phaseInLead: 'LEAD.',
  phaseInBlend: 'BLEND.',
  phaseInGap: 'GAP.',
  phaseInKeeps: 'In 2030 KEEPS',
  capNote: 'CAP.',
  budgetNote: 'BUDGET.',
  rateUnitNote: 'UNIT.',
};

const OTHER_MAPS: FormulaMaps = { ...MODEL_MAPS, boxLabel: { 'p-poverty': 'Poverty box', 'p-fy2025': 'FY2025 box' } };

describe('cardModel with options: the page’s own words and boxes', () => {
  const options: CardOptions = {
    example: true,
    labels: OTHER,
    boxNames: { econ: 'p-poverty', 'econ-prior': 'p-poverty', 'fy2025-spending': 'p-fy2025' },
    maps: OTHER_MAPS,
  };

  it('uses every label it is given', () => {
    const model = cardModel(build(), 2030, NOTHING_BLANK, options);
    expect(model.todayLabel).toBe('T-RATE');
    expect(model.foundationLabel).toBe('F-RATE');
    expect(line(model, 'payment').label).toBe('PAY');
    // 2031 to 2033 have their own payment words: the floor could make those payments lower (owner decision F3(a)).
    for (const year of [2031, 2032, 2033] as const) {
      expect(line(cardModel(build(), year, NOTHING_BLANK, options), 'payment').label, String(year)).toBe('PAY-2031-2033');
    }
    expect(line(cardModel(build(), 2034, NOTHING_BLANK, options), 'payment').label).toBe('PAY');
    expect(line(model, 'statewide_part').label).toBe('STATEWIDE, an assumption');
    expect(line(model, 'extra_part').label).toBe('EXTRA, an assumption');
    expect(line(model, 'compare').label).toBe('CHANGE, an assumption');
    expect(model.phaseInNote).toBe('LEAD. GAP. In 2030 KEEPS 80% of that gap. Then 60%, 40% and 20%.');
    expect(model.capNote).toBe('CAP.');
    expect(model.rateUnitNote).toBe('UNIT.');
    expect(model.dollarsNote).toMatch(/ BUDGET\.$/);
    // The blended sentence, when the card shows no shares (no price series).
    const blocked = cardModel(build({ series: null }), 2030, NOTHING_BLANK, options);
    expect(blocked.blocked).toBe('no_series');
    expect(blocked.phaseInNote).toBe('LEAD. BLEND.');
    expect(line(cardModel(build({ ltm: null }), 2034, NOTHING_BLANK, options), 'payment').needs).toBe('STUDENTS-NEEDS');
  });

  it('keeps /model/’s words for any label it is not given', () => {
    const model = cardModel(build(), 2030, NOTHING_BLANK, { labels: { changeFromToday: 'CHANGE' } });
    expect(line(model, 'compare').label).toBe('CHANGE, an assumption');
    expect(line(model, 'payment').label).toBe('The State would pay your district at least');
    expect(line(cardModel(build(), 2032, NOTHING_BLANK, { labels: { changeFromToday: 'CHANGE' } }), 'payment').label).toBe(
      'The State would pay your district',
    );
    expect(model.todayLabel).toBe('Your rate as billed today');
  });

  it('names the page’s box for a blank /model/ box it maps, with the page’s label', () => {
    const model = cardModel(build({ poverty: null, fy2025: null }), 2030, new Set(['p-poverty', 'p-fy2025']), options);
    expect(line(model, 'payment').needs).toBe('FY2025 box and poverty box are blank');
  });

  it('never names a /model/ box id the page does not map, even when the blank set holds one', () => {
    const model = cardModel(build({ poverty: null }), 2034, new Set(['econ', 'el', 'prek-1', 'spending', 'cla']), options);
    for (const l of model.lines) {
      expect(l.needs ?? '', l.id).not.toMatch(/low-income|learning English|Pre-K|Education spending|appraisal/);
    }
    // With nothing of its own blank, the card falls back to the engine's reason in plain words.
    expect(line(model, 'payment').needs).toBe('We need a number from an earlier step. Fill in the blank boxes there.');
  });

  it('says no /model/ word anywhere once every word is overridden', () => {
    const model = cardModel(build({ poverty: null, ltm: null }), 2030, new Set(['p-poverty']), options);
    for (const text of strings(model)) {
      expect(text).not.toMatch(/\byour\b|today’s rate|Students step/i);
    }
  });
});

describe('cardModel: the State-placed box and the step that holds a blank box', () => {
  const PAGE_MAPS: FormulaMaps = {
    ...MODEL_MAPS,
    boxLabel: { 'p-state': 'State-placed students', 'p-poverty': 'Students from lower-income homes', 'p-fy2025': 'FY2025 box' },
  };
  const page: CardOptions = {
    boxNames: { 'state-placed': 'p-state', econ: 'p-poverty', 'fy2025-spending': 'p-fy2025' },
    maps: PAGE_MAPS,
  };

  it('with no options, never checks the State-placed box: /model/’s lines are the same with it blank or not', () => {
    for (const year of FOUNDATION_YEARS) {
      for (const result of [build({ ltm: null }), build({ ltm: null, poverty: null }), build()]) {
        const plain = cardModel(result, year, NOTHING_BLANK, { example: true });
        expect(cardModel(result, year, new Set(['state-placed']), { example: true })).toEqual(plain);
        expect(cardModel(result, year, new Set(['state-placed', 'p-state']), { example: true })).toEqual(plain);
      }
    }
    expect(line(cardModel(build({ ltm: null }), 2034, new Set(['state-placed'])), 'payment').needs).toBe(
      'We need your student counts. Fill in the boxes on the Students step.',
    );
  });

  it('with boxNames, names a blank State-placed box under every line that rests on the student count', () => {
    const model = cardModel(build({ ltm: null }), 2034, new Set(['p-state']), page);
    const dashed = model.lines.filter((l) => l.text === DASH);
    expect(dashed.map((l) => l.id).sort()).toEqual(['compare', 'extra_part', 'extra_spending', 'limit', 'payment']);
    for (const l of dashed) expect(l.needs, l.id).toBe('State-placed students is blank');
  });

  it('names it after the other blank student boxes, in the card’s order', () => {
    const model = cardModel(build({ ltm: null, poverty: null }), 2030, new Set(['p-state', 'p-poverty', 'p-fy2025']), page);
    expect(line(model, 'payment').needs).toBe('FY2025 box, students from lower-income homes and State-placed students are blank');
  });

  it('adds the step that holds each blank box, when the page names its steps', () => {
    const withSteps: CardOptions = { ...page, stepNames: { 'p-state': 'Check your group', 'p-poverty': 'Counting some students extra' } };
    const one = cardModel(build({ ltm: null }), 2034, new Set(['p-state']), withSteps);
    expect(line(one, 'payment').needs).toBe('State-placed students is blank. Fill it in on the “Check your group” step.');
    const two = cardModel(build({ ltm: null, poverty: null }), 2034, new Set(['p-state', 'p-poverty']), withSteps);
    expect(line(two, 'payment').needs).toBe(
      'Students from lower-income homes and State-placed students are blank. ' +
        'Fill them in on the “Counting some students extra” and “Check your group” steps.',
    );
    // A box with no step (one on the card's own step) gets no step sentence.
    const own = cardModel(build({ fy2025: null }), 2030, new Set(['p-fy2025']), withSteps);
    expect(line(own, 'payment').needs).toBe('FY2025 box is blank');
    // Two boxes on one step: the step is named once.
    const same: CardOptions = { ...page, stepNames: { 'p-state': 'Check your group', 'p-poverty': 'Check your group' } };
    const both = cardModel(build({ ltm: null, poverty: null }), 2034, new Set(['p-state', 'p-poverty']), same);
    expect(line(both, 'payment').needs).toBe(
      'Students from lower-income homes and State-placed students are blank. Fill them in on the “Check your group” step.',
    );
  });

  it('adds no step sentence with no stepNames, as /model/ has none', () => {
    const model = cardModel(build({ poverty: null }), 2034, new Set(['econ']));
    expect(line(model, 'payment').needs).toBe('Students in low-income homes is blank');
  });
});
