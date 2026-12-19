/**
 * The card model, on the engine's pinned scenario (model/src/foundation-payment.test.ts):
 * SYNTHETIC parameters and price series, spending 14,000,000, FY2025 spending
 * 12,000,000, yield 10,000, assumed statewide rate 1.00, CLA 0.9.
 *
 *   payment 12,947,000 (2034); extra spending 1,053,000; limit 1,100,000;
 *   statewide part $1.11; strip payments 13,149,400 / 13,098,800 / 13,048,200 /
 *   12,997,600 / 12,947,000.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  type CalcNode,
  type DeflatorRecord,
  type FoundationBoxValues,
  type FoundationResult,
  type FoundationYear,
  type ParameterSet,
} from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import { SLIDER_WORDS, OMISSION_FACTS, cardModel, type CardLine, type CardModel } from './foundation-card.ts';

const FOUNDATION_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'model',
  'parameters',
  'fy2030-foundation.yaml',
);

/** The one page parameter the card's divisor reads; everything else is the example set. */
function pageParameters(): ParameterSet {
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
          citation: {
            statute: 'SYNTHETIC TEST FIXTURE: not a statutory value and not Vermont law',
            session_law: null,
            source_url: null,
            quote: null,
            verified: true,
            verified_date: '2000-01-01',
            verified_by: 'test fixture',
          },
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

interface Scenario {
  spending: number | null;
  /** Long-term membership; null is a blank (unpublished) count. */
  ltm: number | null;
  /** The poverty count; null is a blank box. */
  poverty: number | null;
  boxes: FoundationBoxValues;
  series: DeflatorRecord | null;
  foundationSet: ParameterSet;
}

function build(over: Partial<Scenario> = {}): FoundationResult {
  const s: Scenario = {
    spending: 14_000_000,
    ltm: 1000,
    poverty: 200,
    boxes: { fy2025Spending: 12_000_000, statewideRate: 1.0, supplementalYield: 10_000 },
    series: exampleDeflator(),
    foundationSet: exampleFoundationParameters(),
    ...over,
  };
  const ctx = createContext(mergeParameterSets(pageParameters(), s.foundationSet));
  const ltm = input(ctx, 'Long-term membership', s.ltm, 'pupils');
  const prek = input(ctx, 'Prekindergarten membership', 50, 'pupils');
  const poverty = input(ctx, 'Pupils whose family is at or below 185 percent of FPL', s.poverty, 'pupils');
  const el = input(ctx, 'English learners', 20, 'pupils');
  const spending = input(ctx, 'Education spending', s.spending, 'usd');
  const cla = input(ctx, 'Town common level of appraisal', 0.9, 'ratio');
  const adjustment = parameterNode(ctx, 'tax.statewide_adjustment', 'ratio');
  const divisor = quotient(ctx, 'CLA over the statewide adjustment', cla, adjustment, 'ratio');
  const currentEqualized = input(ctx, 'Equalized homestead rate', 1.2, 'rate_per_100');
  const currentBilled = quotient(ctx, 'Billed homestead rate', currentEqualized, divisor, 'rate_per_100');
  return buildFoundation(ctx, {
    longTermMembership: ltm,
    prekindergartenMembership: prek,
    povertyCount: poverty,
    englishLearnerCount: el,
    spending,
    claDivisor: divisor,
    currentEqualizedRate: currentEqualized,
    currentBilledRate: currentBilled,
    boxes: s.boxes,
    series: s.series,
  });
}

const NOTHING_BLANK: ReadonlySet<string> = new Set();

function line(model: CardModel, id: CardLine['id']): CardLine {
  const found = model.lines.find((l) => l.id === id);
  if (found === undefined) throw new Error(`no ${id} line`);
  return found;
}

/** The real, signed file with ONE key flipped to unverified and unsigned. A copy: the loaded set is not touched. */
function realWithUnverified(key: string): ParameterSet {
  const set = loadParameterFile(FOUNDATION_FILE);
  const params = new Map(set.parameters);
  const p = params.get(key);
  if (!p) throw new Error(`no ${key} in the real file`);
  params.set(key, { ...p, citation: { ...p.citation, verified: false, verified_by: null, verified_date: null } });
  return { ...set, parameters: params };
}

/**
 * The real price series the page ships (site/src/generated/deflator.json), when the
 * build has made it (it is a generated, untracked file); the SYNTHETIC example series otherwise.
 */
function realOrExampleSeries(): { series: DeflatorRecord; real: boolean } {
  const file = join(dirname(FOUNDATION_FILE), '..', '..', 'site', 'src', 'generated', 'deflator.json');
  if (!existsSync(file)) return { series: exampleDeflator(), real: false };
  return { series: JSON.parse(readFileSync(file, 'utf8')) as DeflatorRecord, real: true };
}

/** The set with one key marked unverified. */
function withUnverified(key: string): ParameterSet {
  const set = exampleFoundationParameters();
  const params = new Map(set.parameters);
  const p = params.get(key);
  if (!p) throw new Error(`no ${key} in the example set`);
  params.set(key, { ...p, citation: { ...p.citation, verified: false } });
  return { ...set, parameters: params };
}

/** The set with one numeric parameter's value changed. */
function withShare(key: string, value: number): ParameterSet {
  const set = exampleFoundationParameters();
  const params = new Map(set.parameters);
  const p = params.get(key);
  if (!p) throw new Error(`no ${key} in the example set`);
  params.set(key, { ...p, value });
  return { ...set, parameters: params };
}

/** Every string anywhere in a value (keys are not read). */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value !== null && typeof value === 'object') for (const v of Object.values(value)) strings(v, out);
  return out;
}

describe('cardModel: the pinned scenario', () => {
  const result = build();
  const model = cardModel(result, 2034, NOTHING_BLANK);

  it('is not blocked and reads the selected year', () => {
    expect(model.blocked).toBe('none');
    expect(model.year).toBe(2034);
    expect(model.yearWords).toBe(SLIDER_WORDS[2034]);
  });

  it('shows the payment as "at least"', () => {
    const payment = line(model, 'payment');
    expect(payment.text).toBe('$12,947,000');
    expect(payment.direction).toBe('at_least');
    expect(payment.needs).toBeNull();
  });

  it('shows extra spending as "at most" below the limit, and the limit as "at least"', () => {
    const extra = line(model, 'extra_spending');
    expect(extra.text).toBe('$1,053,000');
    expect(extra.direction).toBe('at_most');
    const limit = line(model, 'limit');
    expect(limit.text).toBe('$1,100,000');
    expect(limit.direction).toBe('at_least');
  });

  it('shows the statewide part as an assumption, per $100', () => {
    const part = line(model, 'statewide_part');
    expect(part.text).toBe('$1.1111');
    expect(part.direction).toBe('assumption');
    const extra = line(model, 'extra_part');
    expect(extra.text).toBe('$0.1170');
    expect(extra.direction).toBe('assumption');
  });

  it('compares the rates', () => {
    expect(model.todayText).toBe('$1.3333');
    expect(model.foundationText).toBe('$1.2281');
    expect(model.differenceText).toBe('$0.1052 less');
    const compare = line(model, 'compare');
    expect(compare.text).toBe(model.differenceText);
    expect(compare.direction).toBe('assumption');
  });

  it('lists every line once, in card order', () => {
    expect(model.lines.map((l) => l.id)).toEqual([
      'payment',
      'extra_spending',
      'limit',
      'statewide_part',
      'extra_part',
      'compare',
    ]);
  });

  it('has a strip with all five years, whatever year is selected', () => {
    expect(model.strip.map((s) => s.year)).toEqual([2030, 2031, 2032, 2033, 2034]);
    expect(model.strip.map((s) => s.paymentText)).toEqual([
      '$13,149,400',
      '$13,098,800',
      '$13,048,200',
      '$12,997,600',
      '$12,947,000',
    ]);
    expect(model.strip.map((s) => s.rateText)).toEqual(['$1.3834', '$1.3446', '$1.3058', '$1.2669', '$1.2281']);
    const early = cardModel(result, 2030, NOTHING_BLANK);
    expect(early.strip).toEqual(model.strip);
  });

  it('reads each year from its own nodes', () => {
    const early = cardModel(result, 2030, NOTHING_BLANK);
    expect(early.year).toBe(2030);
    expect(early.yearWords).toBe(SLIDER_WORDS[2030]);
    expect(line(early, 'payment').text).toBe('$13,149,400');
    expect(line(early, 'extra_spending').text).toBe('$850,600');
    expect(early.foundationText).toBe('$1.3834');
    expect(early.differenceText).toBe('$0.0501 more');
  });

  it('has plain words for the five slider stops', () => {
    expect(SLIDER_WORDS).toEqual({
      2030: 'Year 1 of 4 of the move to the new formula',
      2031: 'Year 2 of 4 of the move to the new formula',
      2032: 'Year 3 of 4 of the move to the new formula',
      2033: 'Year 4 of 4 of the move to the new formula',
      2034: 'The move is done',
    });
  });

  it('says every foundation figure is not law yet, and that the limit keeps falling', () => {
    expect(model.notLawNote).toBe('This is not law yet. It follows Act 73 as Act 170 changed it.');
    expect(model.capNote).toBe(
      'The limit keeps falling: it is 9% of the base amount times your students in 2035, and 5% from 2039 on.',
    );
  });

  it('names the dollars and credits the price series', () => {
    expect(model.dollarsNote).toMatch(/FY2026 dollars/);
    expect(model.dollarsNote).toMatch(/2026/);
  });

  it('says in one sentence that the early years are mostly today’s rate', () => {
    expect(model.phaseInNote).toBe(
      'In the first years your rate is mostly today’s rate. The gap between today’s rate and the new formula’s rate closes a step at a time. In 2030 your rate keeps 80% of that gap. Then 60%, 40% and 20%.',
    );
  });

  it('says the rate lines are dollars for each $100 of home value', () => {
    expect(model.rateUnitNote).toBe('Rates are in dollars for each $100 of your home’s value.');
    // The rate line texts themselves are unchanged.
    expect(line(model, 'statewide_part').text).toBe('$1.1111');
  });

  it('says "new formula", not "law", in the limit line', () => {
    expect(line(model, 'limit').label).toBe('The new formula’s limit on that spending, at least');
    expect(model.phaseInNote).not.toMatch(/\blaw\b/);
  });

  it('reads each year’s own limit, not the 2034 one', () => {
    const result = build({ foundationSet: withShare('foundation_formula.supplemental_cap_share.fy2030', 0.12) });
    const early = line(cardModel(result, 2030, NOTHING_BLANK), 'limit');
    const late = line(cardModel(result, 2034, NOTHING_BLANK), 'limit');
    expect(early.text).toBe('$1,320,000'); // 0.12 x 11,000 x 1,000
    expect(late.text).toBe('$1,100,000'); // 0.10 x 11,000 x 1,000
    expect(early.text).not.toBe(late.text);
    // The in-between years keep the shared 0.10.
    expect(line(cardModel(result, 2032, NOTHING_BLANK), 'limit').text).toBe('$1,100,000');
  });
});

describe('cardModel: the example mode', () => {
  it('says the figures are made-up examples instead of crediting BEA', () => {
    const real = cardModel(build(), 2034, NOTHING_BLANK);
    expect(real.dollarsNote).toMatch(/Source: U\.S\. Bureau of Economic Analysis/);
    const example = cardModel(build(), 2034, NOTHING_BLANK, { example: true });
    expect(example.dollarsNote).toMatch(/made-up examples/);
    expect(example.dollarsNote).toBe(
      'All dollars are FY2026 dollars. The figures here are made-up examples, not a forecast. They are built from a stand-in price series and stand-in numbers. We assume your budget is in those dollars too.',
    );
    expect(example.dollarsNote).not.toMatch(/law figures|real data/);
    expect(example.dollarsNote).not.toMatch(/Bureau of Economic Analysis/);
  });
});

describe('cardModel: over the limit', () => {
  const model = cardModel(build({ spending: 15_000_000 }), 2034, NOTHING_BLANK);

  it('says the amount is capped and reads "at least"', () => {
    const extra = line(model, 'extra_spending');
    expect(extra.direction).toBe('at_least');
    expect(extra.text).toBe('$1,100,000');
    expect(`${extra.label} ${extra.text}`).toMatch(/capped/i);
    expect(extra.label).toBe('Spending above that, capped at the new formula’s limit, at least');
  });

  it('does not say "capped" when spending is under the limit', () => {
    const under = line(cardModel(build(), 2034, NOTHING_BLANK), 'extra_spending');
    expect(under.label).not.toMatch(/capped/i);
    expect(under.note).toBeNull();
  });

  it('says the amount is more than the new formula would let voters approve, and what the limit leaves out', () => {
    const extra = line(model, 'extra_spending');
    expect(extra.note).toBe(
      'This is more than the new formula would let voters approve. Construction costs and old building debt are not counted in the limit.',
    );
    expect(extra.note).not.toMatch(/the law/);
    // No other line carries it.
    for (const l of model.lines) if (l.id !== 'extra_spending') expect(l.note, l.id).toBeNull();
  });
});

/**
 * The floor (16 V.S.A. § 4010(e), 96.5% of last year's actual weighted membership) is left
 * out of the math. Owner decision F3(a), docs/foundation-transition-review-worksheet.md §3:
 * in 2030 it could only raise the payment; Act 170 Sec. 80 measures the move from the 2030
 * payment, so a higher 2030 payment makes the 2031 to 2033 payments LOWER. Those three years
 * must not say "at least" (and spending above them must not say "at most"). 2034 has no
 * move left and, with the same counts every year, the floor never binds, so it keeps "at least".
 */
describe('cardModel: the floor, year by year (owner decision F3(a))', () => {
  const result = build();
  const over = build({ spending: 15_000_000 });
  const PAYMENT_NOTE = 'This could be lower if the floor for a district whose students fell by a lot applies in 2030.';
  const EXTRA_NOTE = 'This could be higher if the floor for a district whose students fell by a lot applies in 2030.';

  it.each([2030, 2034] as const)('%s: the payment is "at least", with no floor note', (year) => {
    const payment = line(cardModel(result, year, NOTHING_BLANK), 'payment');
    expect(payment.label).toBe('The State would pay your district at least');
    expect(payment.direction).toBe('at_least');
    expect(payment.note).toBeNull();
  });

  it.each([2031, 2032, 2033] as const)('%s: the payment does not say "at least", and says the floor could make it lower', (year) => {
    const payment = line(cardModel(result, year, NOTHING_BLANK), 'payment');
    expect(payment.label).toBe('The State would pay your district');
    expect(payment.label).not.toMatch(/at least/);
    expect(payment.direction).toBeNull();
    expect(payment.note).toBe(PAYMENT_NOTE);
    expect(payment.text).toMatch(/\d/);
  });

  it.each([2030, 2034] as const)('%s: spending above the payment, under the limit, is "at most"', (year) => {
    const extra = line(cardModel(result, year, NOTHING_BLANK), 'extra_spending');
    expect([extra.label, extra.direction, extra.note]).toEqual(['Spending above that, at most', 'at_most', null]);
  });

  it.each([2031, 2032, 2033] as const)('%s: spending above the payment, under the limit, does not say "at most"', (year) => {
    const extra = line(cardModel(result, year, NOTHING_BLANK), 'extra_spending');
    expect([extra.label, extra.direction, extra.note]).toEqual(['Spending above that', null, EXTRA_NOTE]);
  });

  it.each(FOUNDATION_YEARS)('%s: over the limit, the capped spending keeps its words (the limit does not rest on the payment)', (year) => {
    const extra = line(cardModel(over, year, NOTHING_BLANK), 'extra_spending');
    expect(extra.label).toBe('Spending above that, capped at the new formula’s limit, at least');
    expect(extra.direction).toBe('at_least');
    expect(extra.note).toMatch(/^This is more than the new formula would let voters approve\./);
  });

  it.each(FOUNDATION_YEARS)('%s: the limit line keeps "at least"', (year) => {
    const limit = line(cardModel(result, year, NOTHING_BLANK), 'limit');
    expect([limit.label, limit.direction]).toEqual(['The new formula’s limit on that spending, at least', 'at_least']);
  });

  it('shows no floor note on a line with no number, or on a blocked card', () => {
    const noStudents = cardModel(build({ ltm: null }), 2031, NOTHING_BLANK);
    expect(line(noStudents, 'payment').note).toBeNull();
    expect(line(noStudents, 'payment').label).toBe('The State would pay your district');
    const blocked = cardModel(build({ series: null }), 2032, NOTHING_BLANK);
    expect(blocked.blocked).toBe('no_series');
    for (const l of blocked.lines) expect(l.note, l.id).toBeNull();
    expect(line(blocked, 'payment').direction).toBeNull();
  });
});

describe('cardModel: two blank boxes together', () => {
  it('does not name the FY2025 box in 2034 when it is blank along with the yield', () => {
    const result = build({ boxes: { fy2025Spending: null, statewideRate: 1.0, supplementalYield: null } });
    const model = cardModel(result, 2034, new Set(['fy2025-spending', 'foundation-yield']));
    const compare = line(model, 'compare');
    expect(compare.text).toBe('—');
    expect(compare.needs).not.toMatch(/FY2025/);
    expect(compare.needs).toMatch(/yield above 0/i);
    // The payment stands alone in 2034, so no line names the FY2025 box.
    for (const l of model.lines) expect(l.needs ?? '', l.id).not.toMatch(/FY2025/);
    // In 2030 the same two blanks do name it.
    const early = cardModel(result, 2030, new Set(['fy2025-spending', 'foundation-yield']));
    expect(line(early, 'payment').needs).toMatch(/FY2025/);
  });
});

describe('cardModel: blank education spending', () => {
  const result = build({ spending: null });
  const model = cardModel(result, 2034, new Set(['spending']));

  it('gives a dash and says the spending box is blank, on the lines that rest on it', () => {
    const extra = line(model, 'extra_spending');
    expect(extra.text).toBe('—');
    expect(extra.needs).toBe('Education spending is blank');
    expect(line(model, 'extra_part').needs).toBe('Education spending is blank');
    expect(line(model, 'compare').text).toBe('—');
    expect(line(model, 'compare').needs).toBe('Education spending is blank');
  });

  it('keeps the lines that do not rest on it', () => {
    expect(line(model, 'payment').text).toBe('$12,947,000');
    expect(line(model, 'limit').text).toBe('$1,100,000');
    expect(line(model, 'statewide_part').text).toBe('$1.1111');
    expect(line(model, 'payment').needs).toBeNull();
  });
});

describe('cardModel: the engine’s texts in plain words', () => {
  it('names a blank student-count box in plain words, never the engine sentence', () => {
    for (const year of [2030, 2034] as const) {
      const model = cardModel(build({ poverty: null }), year, new Set(['econ']));
      const dashed = model.lines.filter((l) => l.text === '—');
      expect(dashed.map((l) => l.id).sort()).toEqual(['compare', 'extra_part', 'extra_spending', 'payment']);
      for (const l of dashed) {
        expect(l.needs, l.id).toBe('Students in low-income homes is blank');
        expect(l.needs, l.id).not.toMatch(/source document|published|FPL/i);
      }
    }
  });

  it('names the older-year and English learner boxes too, when they are the blank ones', () => {
    const model = cardModel(build({ poverty: null }), 2034, new Set(['econ-prior', 'el']));
    expect(line(model, 'payment').needs).toBe('Students in low-income homes for the older year and students learning English are blank');
  });

  it('falls back to a plain line when the engine says a figure was not published and no blank box explains it', () => {
    const model = cardModel(build({ poverty: null }), 2034, NOTHING_BLANK);
    for (const id of ['payment', 'extra_spending', 'extra_part', 'compare'] as const) {
      expect(line(model, id).needs, id).toBe('We need a number from an earlier step. Fill in the blank boxes there.');
    }
    for (const text of strings(model)) expect(text).not.toMatch(/source document|was not published/i);
  });

  it('asks for the student counts when long-term membership is blank', () => {
    const model = cardModel(build({ ltm: null }), 2034, NOTHING_BLANK);
    const asked = model.lines.filter((l) => l.text === '—');
    expect(asked.length).toBeGreaterThan(0);
    for (const l of asked) {
      expect(l.needs, l.id).not.toMatch(/source document|published|non-finite|division/i);
    }
    expect(line(model, 'payment').needs).toBe('We need your student counts. Fill in the boxes on the Students step.');
  });

  it('says one student is needed when the counts are all 0', () => {
    const result = build({ ltm: 0 });
    const model = cardModel(result, 2034, NOTHING_BLANK);
    const extra = line(model, 'extra_part');
    expect(extra.text).toBe('—');
    expect(extra.needs).toBe('This needs at least one student.');
    for (const l of model.lines) expect(l.needs ?? '', l.id).not.toMatch(/non-finite|division by zero/i);
  });

  it('explains the yield in the yield line', () => {
    const noYield = build({ boxes: { fy2025Spending: 12_000_000, statewideRate: 1.0, supplementalYield: null } });
    const extra = line(cardModel(noYield, 2034, new Set(['foundation-yield'])), 'extra_part');
    expect(extra.needs).toBe(
      'Type a yield above 0 (the dollars a $1.00 tax rate raises for each student) to see this.',
    );
  });
});

describe('cardModel: blank boxes', () => {
  const result = build({ boxes: { fy2025Spending: null, statewideRate: 1.0, supplementalYield: 10_000 } });
  const blank = new Set(['fy2025-spending']);

  it('gives a dash and names the FY2025 box in the years that need it', () => {
    const model = cardModel(result, 2030, blank);
    const payment = line(model, 'payment');
    expect(payment.text).toBe('—');
    expect(payment.needs).toMatch(/FY2025/);
    expect(payment.needs).toMatch(/blank/);
    expect(model.strip[0]?.paymentText).toBe('—');
    expect(model.strip[4]?.paymentText).toBe('$12,947,000');
  });

  it('leaves 2034 alone, since the payment stands alone then', () => {
    const model = cardModel(result, 2034, blank);
    expect(line(model, 'payment').text).toBe('$12,947,000');
    expect(line(model, 'payment').needs).toBeNull();
    expect(line(model, 'compare').text).not.toBe('—');
  });

  it('names a blank rate box under the statewide part', () => {
    const noRate = build({ boxes: { fy2025Spending: 12_000_000, statewideRate: null, supplementalYield: 10_000 } });
    const model = cardModel(noRate, 2034, new Set(['foundation-rate']));
    const part = line(model, 'statewide_part');
    expect(part.text).toBe('—');
    expect(part.needs).toMatch(/Statewide tax rate to assume/);
  });

  it('asks for a yield above 0 under the extra part, blank or not', () => {
    for (const supplementalYield of [null, 0, -5]) {
      const noYield = build({ boxes: { fy2025Spending: 12_000_000, statewideRate: 1.0, supplementalYield } });
      for (const blankSet of [new Set(['foundation-yield']), NOTHING_BLANK]) {
        const model = cardModel(noYield, 2034, blankSet);
        const extra = line(model, 'extra_part');
        expect(extra.text, `yield ${supplementalYield}`).toBe('—');
        expect(extra.needs, `yield ${supplementalYield}`).toMatch(/type a yield above 0/i);
        // The parts that do not rest on the yield still show.
        expect(line(model, 'payment').text).toBe('$12,947,000');
        expect(line(model, 'statewide_part').text).toBe('$1.1111');
        expect(model.foundationText).toBe('—');
        expect(model.differenceText).toBe('—');
        expect(line(model, 'compare').text).toBe('—');
      }
    }
  });
});

describe('cardModel: nothing to show without a student count', () => {
  it('gives dashes, never NaN or Infinity', () => {
    const ctxResult = (() => {
      // Zero long-term membership: the cap is 0 and the per-pupil figures have no divisor.
      const ctx = createContext(mergeParameterSets(pageParameters(), exampleFoundationParameters()));
      const zero = (label: string): CalcNode => input(ctx, label, 0, 'pupils');
      const cla = input(ctx, 'CLA', 0.9, 'ratio');
      const divisor = quotient(ctx, 'divisor', cla, parameterNode(ctx, 'tax.statewide_adjustment', 'ratio'), 'ratio');
      const eq = input(ctx, 'Equalized', 1.2, 'rate_per_100');
      return buildFoundation(ctx, {
        longTermMembership: zero('ltm'),
        prekindergartenMembership: zero('prek'),
        povertyCount: zero('poverty'),
        englishLearnerCount: zero('el'),
        spending: input(ctx, 'Education spending', 14_000_000, 'usd'),
        claDivisor: divisor,
        currentEqualizedRate: eq,
        currentBilledRate: quotient(ctx, 'Billed', eq, divisor, 'rate_per_100'),
        boxes: { fy2025Spending: 12_000_000, statewideRate: 1, supplementalYield: 10_000 },
        series: exampleDeflator(),
      });
    })();
    const model = cardModel(ctxResult, 2034, NOTHING_BLANK);
    for (const text of strings(model)) {
      expect(text).not.toMatch(/NaN|Infinity|undefined|null/);
    }
    expect(line(model, 'extra_part').text).toBe('—');
  });
});

describe('cardModel: the unverified rule', () => {
  function expectNoNumbers(model: CardModel): void {
    expect(model.blocked).toBe('unverified');
    expect(model.lines.length).toBeGreaterThan(0);
    for (const l of model.lines) {
      expect(l.text, l.id).toBe('—');
      expect(l.needs, l.id).toBeNull();
      expect(`${l.label} ${l.text}`, l.id).not.toMatch(/\d/);
    }
    for (const s of model.strip) {
      expect(s.paymentText).toBe('—');
      expect(s.rateText).toBe('—');
    }
    expect(model.todayText).toBe('—');
    expect(model.foundationText).toBe('—');
    expect(model.differenceText).toBe('—');
    expect(model.topLine).toBe('These numbers are not checked yet.');
  }

  it('shows no digit in any line with the real file while its base amount is unverified', () => {
    const flipped = realWithUnverified('foundation_formula.base_amount');
    const model = cardModel(build({ foundationSet: flipped }), 2034, NOTHING_BLANK);
    expectNoNumbers(model);
    for (const year of FOUNDATION_YEARS) expectNoNumbers(cardModel(build({ foundationSet: flipped }), year, NOTHING_BLANK));
  });

  it('shows no number while only one year’s cap share is unverified, whatever year is selected', () => {
    // 2031's cap share is not under 2034's nodes, but the strip draws every year.
    const result = build({ foundationSet: withUnverified('foundation_formula.supplemental_cap_share.fy2031') });
    expect(result.years[2034].payment.value).not.toBeNull();
    expectNoNumbers(cardModel(result, 2034, NOTHING_BLANK));
    expectNoNumbers(cardModel(result, 2031, NOTHING_BLANK));
  });

  it('shows no number while one weight is unverified', () => {
    const result = build({ foundationSet: withUnverified('foundation_formula.weights.poverty_185_fpl') });
    expectNoNumbers(cardModel(result, 2034, NOTHING_BLANK));
  });

  it('puts the unverified rule ahead of a missing series', () => {
    const flipped = realWithUnverified('foundation_formula.weights.prekindergarten');
    expect(cardModel(build({ foundationSet: flipped, series: null }), 2034, NOTHING_BLANK).blocked).toBe('unverified');
  });

  it('hides the math and every figure: no foundation number in any line, strip entry, note or dollars note', () => {
    const flipped = realWithUnverified('foundation_formula.phase_in.share.fy2032');
    for (const year of FOUNDATION_YEARS) {
      const model = cardModel(build({ foundationSet: flipped }), year, NOTHING_BLANK);
      expect(model.mathNote).toBe('The math shows up here once these numbers are checked.');
      expect(model.capNote).toBe('');
      expect(model.dollarsNote).toBe('');
      // Allowed digits: the slider's year words ("Year 1 of 4"), the strip's year labels and "Act 73 … Act 170",
      // and the years 2030 to 2033 that the floor's left-out line names (a year, never a figure).
      const { yearWords: _w, notLawNote: _n, year: _y, strip, omissions, ...rest } = model;
      for (const text of strings(rest)) expect(text).not.toMatch(/\d/);
      for (const text of omissions) expect(text.replace(/\b203[0-3]\b/g, ''), text).not.toMatch(/\d/);
      for (const s of strip) expect(`${s.paymentText} ${s.rateText}`).not.toMatch(/\d/);
    }
  });
});

describe('cardModel: the real, signed file', () => {
  it('is not blocked, and shows a payment with digits that reads "at least", with the not-law-yet note', () => {
    // The pinned scenario's inputs, but the REAL signed parameter file and the real price series.
    const { series } = realOrExampleSeries();
    const real = loadParameterFile(FOUNDATION_FILE);
    for (const p of real.parameters.values()) expect(p.citation.verified, p.key).toBe(true);
    const model = cardModel(build({ foundationSet: real, series }), 2034, NOTHING_BLANK);
    expect(model.blocked).toBe('none');
    expect(model.topLine).toBeNull();
    const payment = line(model, 'payment');
    expect(payment.text).toMatch(/\d/);
    expect(payment.text).not.toBe('—');
    expect(payment.direction).toBe('at_least');
    expect(model.notLawNote).toBe('This is not law yet. It follows Act 73 as Act 170 changed it.');
    for (const year of FOUNDATION_YEARS) {
      expect(cardModel(build({ foundationSet: real, series }), year, NOTHING_BLANK).blocked, String(year)).toBe('none');
    }
  });

  it('says what is missing in plain words when the student counts are blank, never the contingency text', () => {
    const { series } = realOrExampleSeries();
    const real = loadParameterFile(FOUNDATION_FILE);
    const gradeBoxes = ['prek-1', 'prek-2', 'k5-1', 'k5-2', 'g68-1', 'g68-2', 'g912-1', 'g912-2'];
    for (const blank of [NOTHING_BLANK, new Set(gradeBoxes)]) {
      for (const year of FOUNDATION_YEARS) {
        const model = cardModel(build({ foundationSet: real, series, ltm: null }), year, blank);
        for (const l of model.lines) {
          expect(l.needs ?? '', `${l.id} ${year}`).not.toMatch(/legislation|enacted|contingent|source document|published/i);
        }
        const limit = line(model, 'limit');
        expect(limit.text, String(year)).toBe('—');
        expect(limit.needs, String(year)).not.toBeNull();
      }
    }
  });
});

describe('cardModel: the math box note', () => {
  it('shows the math (no note) and the falling limit when nothing is blocked', () => {
    const model = cardModel(build(), 2034, NOTHING_BLANK);
    expect(model.mathNote).toBeNull();
    expect(model.capNote).toMatch(/9%.*2035.*5% from 2039/);
  });

  it('says the math waits for the price series when the series is missing, with no cap figure', () => {
    const model = cardModel(build({ series: null }), 2034, NOTHING_BLANK);
    expect(model.mathNote).toBe('The math shows up here once the price series is back.');
    expect(model.capNote).toBe('');
    // As above: the floor's left-out line may name the years 2030 to 2033, never a figure.
    const { yearWords: _w, notLawNote: _n, year: _y, strip, omissions, ...rest } = model;
    for (const text of strings(rest)) expect(text).not.toMatch(/\d/);
    for (const text of omissions) expect(text.replace(/\b203[0-3]\b/g, ''), text).not.toMatch(/\d/);
    for (const s of strip) expect(`${s.paymentText} ${s.rateText}`).not.toMatch(/\d/);
  });
});

describe('cardModel: no price series', () => {
  const model = cardModel(build({ series: null }), 2034, NOTHING_BLANK);

  it('shows dashes and says the series is missing', () => {
    expect(model.blocked).toBe('no_series');
    for (const l of model.lines) expect(l.text, l.id).toBe('—');
    for (const s of model.strip) {
      expect(s.paymentText).toBe('—');
      expect(s.rateText).toBe('—');
    }
    expect(model.topLine).toMatch(/price series is missing/i);
  });

  it('is blocked when the series has no full year after FY2024 either', () => {
    const base = exampleDeflator();
    const early = { ...base, quarters: { '2024Q3': 100, '2024Q4': 100, '2025Q1': 100 } };
    expect(cardModel(build({ series: early }), 2034, NOTHING_BLANK).blocked).toBe('no_series');
  });
});

describe('cardModel: a point range is not a range', () => {
  function withRange(result: FoundationResult, range: { low: number; high: number } | null): FoundationResult {
    const y = result.years[2034];
    const payment: CalcNode = { ...y.payment, range };
    return { ...result, years: { ...result.years, 2034: { ...y, payment } } };
  }

  it('shows no "(range …)" text when low equals high', () => {
    const model = cardModel(withRange(build(), { low: 12_947_000, high: 12_947_000 }), 2034, NOTHING_BLANK);
    expect(line(model, 'payment').text).toBe('$12,947,000');
    expect(strings(model).some((s) => /range/i.test(s))).toBe(false);
  });

  it('shows the band when low and high differ', () => {
    const model = cardModel(withRange(build(), { low: 12_000_000, high: 13_000_000 }), 2034, NOTHING_BLANK);
    expect(line(model, 'payment').text).toBe('$12,947,000 (range $12,000,000–$13,000,000)');
  });
});

describe('cardModel: what is left out', () => {
  const model = cardModel(build(), 2034, NOTHING_BLANK);

  it('lists six omissions, in order, each with its direction pinned', () => {
    expect(model.omissions).toHaveLength(6);
    expect(model.omissions).toEqual(OMISSION_FACTS.map((o) => o.text));
    expect(OMISSION_FACTS.map((o) => o.direction)).toEqual([
      'at_least',
      // The floor moves the payment both ways: up in 2030, down in 2031 to 2033 (owner decision F3(a)).
      'assumption',
      'at_least',
      'at_least',
      'at_most',
      'assumption',
    ]);
  });

  it('names each left-out thing and the figure it moves, in plain words', () => {
    expect(model.omissions).toEqual([
      'special education and newcomer counts: the State payment would be higher',
      'the floor that protects a district whose students fell by a lot: the 2030 payment could be higher, and the 2031 to 2033 payments lower, because the move to the new formula is measured from the 2030 payment',
      'small and sparse school grants: the payment would be higher',
      'old building debt and building costs (they are outside the limit): extra spending above the payment could be higher',
      'the income-based homestead exemption: some households’ bills would be lower',
      'tuition rules for the first four years: the payment could be higher or lower',
    ]);
  });

  it('never leaves a bare "this" in a tail', () => {
    for (const o of model.omissions) expect(o, o).not.toMatch(/\bthis\b/i);
  });
});

describe('cardModel: reading level', () => {
  const BANNED = ['utilize', 'approximately', 'thereby', 'pursuant', 'aggregate', 'savings'];

  function everyModel(): CardModel[] {
    const models: CardModel[] = [];
    const real = loadParameterFile(FOUNDATION_FILE);
    const results: Array<[FoundationResult, ReadonlySet<string>, boolean]> = [
      [build(), NOTHING_BLANK, false],
      [build(), NOTHING_BLANK, true],
      [build({ spending: 15_000_000 }), NOTHING_BLANK, false],
      [build({ boxes: { fy2025Spending: null, statewideRate: null, supplementalYield: null } }), new Set(['fy2025-spending', 'foundation-rate', 'foundation-yield']), false],
      [build({ series: null }), NOTHING_BLANK, false],
      [build({ foundationSet: real }), NOTHING_BLANK, false],
    ];
    for (const [result, blank, example] of results) {
      for (const year of FOUNDATION_YEARS) models.push(cardModel(result, year as FoundationYear, blank, { example }));
    }
    return models;
  }

  it('uses none of the words the site avoids, in any string of any card', () => {
    for (const model of everyModel()) {
      for (const text of strings(model)) {
        for (const word of BANNED) expect(text.toLowerCase(), `"${word}" in: ${text}`).not.toContain(word);
      }
    }
  });
});
