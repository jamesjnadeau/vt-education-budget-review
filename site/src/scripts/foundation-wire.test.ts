/**
 * The seams between the page and the foundation compare card: what the three
 * card boxes give the engine, which parameter set and price series the card is
 * built from in each mode, when the card clears, which boxes the blank set
 * covers, and how the slider's value becomes a year. All pure: the DOM glue in
 * model-tool.ts, model-page.ts and foundation-card-view.ts only calls these.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  buildFoundation,
  createContext,
  exampleDeflator,
  exampleFoundationParameters,
  input,
  parameterNode,
  quotient,
  type DeflatorRecord,
  type FoundationResult,
  type ParameterSet,
} from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import { DASH, DIRECTION_WORDS, cardModel, type CardModel } from './foundation-card.ts';
import { announceText, directionShown, showsCompareMath, showsPhaseInNote, yearFromSlider } from './foundation-card-view.ts';
import {
  exampleParameters,
  foundationBoxValues,
  foundationFor,
  foundationOrNull,
  foundationSetOf,
  homesteadBaseRate,
  shouldClearCard,
  toParameterSet,
  yearBaseRate,
  type RawParameterSet,
} from './model-tool.ts';
import { SHARE_FIELDS } from './share-link.ts';
import { EXTRA_BOXES, blankBoxes } from './wizard/boxes.ts';
import { ALL_BOXES } from './wizard/model-page.ts';
import { WIZARD_STEPS } from './wizard/steps.ts';

const PARAMETERS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'model', 'parameters');

/** A parameter file as the page receives it from parameters.json: a plain list, with its file path. */
function rawFile(name: string): RawParameterSet {
  const set = loadParameterFile(join(PARAMETERS_DIR, name));
  return {
    fiscal_year: set.fiscal_year,
    status: set.status,
    note: set.note,
    parameters: [...set.parameters.values()],
    inputs: [...set.inputs.values()],
    file: `model/parameters/${name}`,
  };
}

/** The real foundation file as the page receives it, with ONE key flipped to unverified and unsigned (a copy). */
function rawFileWithUnverified(name: string, key: string): RawParameterSet {
  const file = rawFile(name);
  if (!file.parameters.some((p) => p.key === key)) throw new Error(`no ${key} in ${name}`);
  return {
    ...file,
    parameters: file.parameters.map((p) =>
      p.key === key ? { ...p, citation: { ...p.citation, verified: false, verified_by: null, verified_date: null } } : p,
    ),
  };
}

/** The price series the page ships (generated, untracked), when the build has made it; the stand-in otherwise. */
function realOrStandInSeries(): DeflatorRecord {
  const file = join(PARAMETERS_DIR, '..', '..', 'site', 'src', 'generated', 'deflator.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as DeflatorRecord) : GENERATED;
}

/** A reader over a fixed map of box texts; an id it does not hold is not on the page. */
function reader(boxes: Record<string, string>): (id: string) => string | null {
  return (id) => boxes[id] ?? null;
}

const EMPTY: ParameterSet = { fiscal_year: 2027, status: 'draft', note: null, parameters: new Map(), inputs: new Map() };

/** A stand-in for the generated series: the page passes it through untouched in a live mode. */
const GENERATED: DeflatorRecord = { ...exampleDeflator(), credit: 'Source: U.S. Bureau of Economic Analysis' };

/** The foundation tree on a fixed district (1000 students, $14M spending, FY2025 $12M, yield 10,000, CLA 0.9). */
function resultOn(parameters: ParameterSet, series: DeflatorRecord | null): FoundationResult {
  const ctx = createContext(parameters);
  const cla = input(ctx, 'Town common level of appraisal', 0.9, 'ratio');
  const divisor = quotient(ctx, 'CLA over the statewide adjustment', cla, parameterNode(ctx, 'tax.statewide_adjustment', 'ratio'), 'ratio');
  const equalized = input(ctx, 'Equalized homestead rate', 1.2, 'rate_per_100');
  return buildFoundation(ctx, {
    longTermMembership: input(ctx, 'Long-term membership', 1000, 'pupils'),
    prekindergartenMembership: input(ctx, 'Prekindergarten membership', 50, 'pupils'),
    povertyCount: input(ctx, 'Poverty count', 200, 'pupils'),
    englishLearnerCount: input(ctx, 'English learners', 20, 'pupils'),
    spending: input(ctx, 'Education spending', 14_000_000, 'usd'),
    claDivisor: divisor,
    currentEqualizedRate: equalized,
    currentBilledRate: quotient(ctx, 'Billed homestead rate', equalized, divisor, 'rate_per_100'),
    boxes: foundationBoxValues(reader({ 'fy2025-spending': '12000000', 'foundation-yield': '10000' }), 1.0),
    series,
  });
}

describe('foundationBoxValues', () => {
  it('reads the three card boxes as numbers', () => {
    const values = foundationBoxValues(
      reader({ 'fy2025-spending': '12000000', 'foundation-rate': '1.05', 'foundation-yield': '10000' }),
      1.0,
    );
    expect(values).toEqual({ fy2025Spending: 12_000_000, statewideRate: 1.05, supplementalYield: 10_000 });
  });

  it('gives null for a blank box, a box of spaces, a box that is not a number and a box not on the page', () => {
    expect(foundationBoxValues(reader({ 'fy2025-spending': '', 'foundation-yield': '  ' }), null)).toEqual({
      fy2025Spending: null,
      statewideRate: null,
      supplementalYield: null,
    });
    expect(foundationBoxValues(reader({ 'fy2025-spending': 'abc', 'foundation-yield': 'Infinity' }), null)).toEqual({
      fy2025Spending: null,
      statewideRate: null,
      supplementalYield: null,
    });
  });

  it("uses the year's base rate for the statewide rate while its box is blank, and the typed rate otherwise", () => {
    expect(foundationBoxValues(reader({ 'foundation-rate': '' }), 1.0).statewideRate).toBe(1.0);
    expect(foundationBoxValues(reader({}), 0.95).statewideRate).toBe(0.95);
    expect(foundationBoxValues(reader({ 'foundation-rate': '1.2' }), 1.0).statewideRate).toBe(1.2);
    // A typed 0 is the reader's number, not a blank.
    expect(foundationBoxValues(reader({ 'foundation-rate': '0' }), 1.0).statewideRate).toBe(0);
  });

  it('keeps a yield of 0 or less as typed, so the engine can say "type a yield above 0"', () => {
    expect(foundationBoxValues(reader({ 'foundation-yield': '0' }), 1).supplementalYield).toBe(0);
    expect(foundationBoxValues(reader({ 'foundation-yield': '-5' }), 1).supplementalYield).toBe(-5);
  });
});

describe('foundationFor', () => {
  it('in example mode joins the SYNTHETIC foundation set to the page set and uses the SYNTHETIC series', () => {
    const page = exampleParameters();
    const found = foundationFor(page, null, true, GENERATED);
    expect(found).not.toBeNull();
    const merged = found!.parameters;
    for (const key of exampleFoundationParameters().parameters.keys()) {
      expect(merged.parameters.get(key), key).toEqual(exampleFoundationParameters().parameters.get(key));
    }
    for (const [key, p] of page.parameters) expect(merged.parameters.get(key), key).toEqual(p);
    expect(merged.parameters.size).toBe(page.parameters.size + exampleFoundationParameters().parameters.size);
    expect(merged.fiscal_year).toBe(page.fiscal_year);
    expect(found!.series).toEqual(exampleDeflator());
  });

  it('in example mode ignores the real foundation file', () => {
    const found = foundationFor(exampleParameters(), rawFile('fy2030-foundation.yaml'), true, GENERATED);
    const base = found!.parameters.parameters.get('foundation_formula.base_amount');
    expect(base).toEqual(exampleFoundationParameters().parameters.get('foundation_formula.base_amount'));
  });

  it("in a live mode joins the file's set to the page set and uses the generated series", () => {
    const fy2027 = toParameterSet(rawFile('fy2027.yaml'));
    const file = rawFile('fy2030-foundation.yaml');
    const found = foundationFor(fy2027, file, false, GENERATED);
    expect(found).not.toBeNull();
    for (const p of file.parameters) expect(found!.parameters.parameters.get(p.key), p.key).toEqual(p);
    for (const [key, p] of fy2027.parameters) expect(found!.parameters.parameters.get(key), key).toEqual(p);
    expect(found!.parameters.fiscal_year).toBe(2027);
    expect(found!.series).toBe(GENERATED);
  });

  it('in a live mode passes a missing series on as null (the card then says the series is missing)', () => {
    const found = foundationFor(toParameterSet(rawFile('fy2027.yaml')), rawFile('fy2030-foundation.yaml'), false, null);
    expect(found?.series).toBeNull();
  });

  it('gives null in a live mode with no foundation file, so the card stays hidden', () => {
    expect(foundationFor(toParameterSet(rawFile('fy2027.yaml')), null, false, GENERATED)).toBeNull();
    expect(foundationFor(toParameterSet(rawFile('fy2027.yaml')), null, false)).toBeNull();
  });

  it('throws, naming the key, when the foundation set shares a key with the page set', () => {
    const page = exampleParameters();
    const clash: RawParameterSet = {
      fiscal_year: 2030,
      status: 'draft',
      note: null,
      parameters: [page.parameters.get('tax.homestead_base_rate')!],
    };
    expect(() => foundationFor(page, clash, false, GENERATED)).toThrow(/tax\.homestead_base_rate/);
  });

  it('in a live mode, with the real file while one parameter in it is unchecked, gives a card with no digit in any figure', () => {
    const page = exampleParameters();
    const unchecked = rawFileWithUnverified('fy2030-foundation.yaml', 'foundation_formula.weights.poverty_185_fpl');
    const found = foundationFor(page, unchecked, false, exampleDeflator());
    const ctx = createContext(found!.parameters);
    const cla = input(ctx, 'Town common level of appraisal', 0.9, 'ratio');
    const divisor = quotient(ctx, 'CLA over the statewide adjustment', cla, parameterNode(ctx, 'tax.statewide_adjustment', 'ratio'), 'ratio');
    const equalized = input(ctx, 'Equalized homestead rate', 1.2, 'rate_per_100');
    const result = buildFoundation(ctx, {
      longTermMembership: input(ctx, 'Long-term membership', 1000, 'pupils'),
      prekindergartenMembership: input(ctx, 'Prekindergarten membership', 50, 'pupils'),
      povertyCount: input(ctx, 'Poverty count', 200, 'pupils'),
      englishLearnerCount: input(ctx, 'English learners', 20, 'pupils'),
      spending: input(ctx, 'Education spending', 14_000_000, 'usd'),
      claDivisor: divisor,
      currentEqualizedRate: equalized,
      currentBilledRate: quotient(ctx, 'Billed homestead rate', equalized, divisor, 'rate_per_100'),
      boxes: foundationBoxValues(reader({ 'fy2025-spending': '12000000', 'foundation-yield': '10000' }), 1.0),
      series: found!.series,
    });
    for (const year of [2030, 2034] as const) {
      const model = cardModel(result, year, new Set(), { example: false });
      expect(model.blocked).toBe('unverified');
      expect(model.topLine).toBe('These numbers are not checked yet.');
      for (const l of model.lines) {
        expect(l.text, l.id).toBe(DASH);
        expect(`${l.text} ${l.needs ?? ''} ${l.note ?? ''}`, l.id).not.toMatch(/\d/);
      }
      for (const text of [model.todayText, model.foundationText, model.differenceText, model.dollarsNote]) {
        expect(text).not.toMatch(/\d/);
      }
      for (const s of model.strip) expect(`${s.paymentText} ${s.rateText}`).not.toMatch(/\d/);
    }
  });
});

describe('foundationFor with the real, signed file', () => {
  it('in a live mode, with a real series, gives a card that is not blocked', () => {
    const series = realOrStandInSeries();
    const signed = rawFile('fy2030-foundation.yaml');
    for (const p of signed.parameters) expect(p.citation.verified, p.key).toBe(true);
    const found = foundationFor(exampleParameters(), signed, false, series);
    expect(found).not.toBeNull();
    expect(found!.series).toBe(series);
    for (const year of [2030, 2034] as const) {
      const model = cardModel(resultOn(found!.parameters, found!.series), year, new Set(), { example: false });
      expect(model.blocked, String(year)).toBe('none');
      expect(model.topLine).toBeNull();
      expect(showsCompareMath(model)).toBe(true);
      expect(model.lines.find((l) => l.id === 'payment')?.text).toMatch(/\d/);
    }
  });
});

describe('shouldClearCard', () => {
  it('is true for a set with no parameters (the "no parameter file" early return)', () => {
    expect(shouldClearCard(EMPTY)).toBe(true);
  });

  it('is false for a set the page can compute with', () => {
    expect(shouldClearCard(exampleParameters())).toBe(false);
    expect(shouldClearCard(toParameterSet(rawFile('fy2027.yaml')))).toBe(false);
  });
});

describe('the blank set the math boxes and the card are drawn with', () => {
  it('covers every wizard box and the three card boxes, each once', () => {
    expect(ALL_BOXES).toEqual([...WIZARD_STEPS.flatMap((s) => s.boxes), ...EXTRA_BOXES]);
    expect(new Set(ALL_BOXES).size).toBe(ALL_BOXES.length);
    for (const id of ['fy2025-spending', 'foundation-rate', 'foundation-yield']) expect(ALL_BOXES).toContain(id);
  });

  it('names a blank card box, so the card and the compare rows can say which box they need', () => {
    const values: Record<string, string> = Object.fromEntries(ALL_BOXES.map((id) => [id, '1']));
    values['fy2025-spending'] = '';
    values['foundation-yield'] = ' ';
    const blank = blankBoxes(ALL_BOXES, reader(values), () => true);
    expect([...blank].sort()).toEqual(['foundation-yield', 'fy2025-spending']);
  });
});

describe('foundationOrNull', () => {
  it('gives null and warns, naming the key, when the foundation set clashes with the page set, so current law still runs', () => {
    const page = exampleParameters();
    const clash: RawParameterSet = { fiscal_year: 2030, status: 'draft', note: null, parameters: [page.parameters.get('tax.homestead_base_rate')!] };
    const warnings: string[] = [];
    expect(foundationOrNull(page, clash, false, GENERATED, (m) => warnings.push(m))).toBeNull();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/tax\.homestead_base_rate/);
  });

  it('passes a clean join straight through, with no warning', () => {
    const warnings: string[] = [];
    const found = foundationOrNull(exampleParameters(), null, true, GENERATED, (m) => warnings.push(m));
    expect(found?.series).toEqual(exampleDeflator());
    expect(warnings).toEqual([]);
  });
});

describe('the card view decisions', () => {
  const blockedModel = (): CardModel => {
    // The real file with one parameter flipped to unchecked (a copy): the card is blocked.
    const unchecked = rawFileWithUnverified('fy2030-foundation.yaml', 'foundation_formula.base_amount');
    const found = foundationFor(exampleParameters(), unchecked, false, exampleDeflator())!;
    return cardModel(resultOn(found.parameters, found.series), 2034, new Set(), { example: false });
  };
  const openModel = (year: 2030 | 2034 = 2034): CardModel => {
    const found = foundationFor(exampleParameters(), null, true)!;
    return cardModel(resultOn(found.parameters, found.series), year, new Set(), { example: true });
  };

  it('hides the compare math box while the card is blocked, and shows it otherwise', () => {
    expect(blockedModel().blocked).toBe('unverified');
    expect(showsCompareMath(blockedModel())).toBe(false);
    expect(showsCompareMath(openModel())).toBe(true);
  });

  it('announces only the year words and the change line', () => {
    const open = openModel(2030);
    const change = open.lines.find((l) => l.id === 'compare')!;
    expect(announceText(open)).toBe(`${open.yearWords}. ${change.label}: ${change.text}.`);
    const blocked = blockedModel();
    expect(announceText(blocked)).toBe(`${blocked.yearWords}. Change from today’s rate, an assumption: —.`);
    // Nothing else on the card is read out.
    const payment = open.lines.find((l) => l.id === 'payment')!;
    expect(announceText(open)).not.toContain(payment.text);
  });
});

describe('yearFromSlider', () => {
  it('reads each of the five stops', () => {
    for (const y of [2030, 2031, 2032, 2033, 2034] as const) expect(yearFromSlider(String(y))).toBe(y);
  });

  it('opens on 2034 for anything that is not one of the five stops', () => {
    for (const v of ['', 'abc', '2029', '2035', '2031.5', ' ']) expect(yearFromSlider(v), JSON.stringify(v)).toBe(2034);
  });
});

describe('the card view helpers', () => {
  it('prints a direction once: not beside a label that already says it', () => {
    expect(directionShown({ label: 'The State would pay your district at least', direction: 'at_least' })).toBeNull();
    expect(directionShown({ label: 'Payment', direction: 'at_least' })).toBe('at least');
    expect(directionShown({ label: 'Extra spending', direction: 'at_most' })).toBe('at most');
    expect(directionShown({ label: 'Rate', direction: 'assumption' })).toBe('an assumption');
    expect(directionShown({ label: 'Rate', direction: null })).toBeNull();
    expect(directionShown({ label: 'Rate', direction: 'exact' })).toBeNull();
  });

  it("every line the card model draws says its direction in words a reader sees", () => {
    const page = exampleParameters();
    const found = foundationFor(page, null, true)!;
    const ctx = createContext(found.parameters);
    const cla = input(ctx, 'Town common level of appraisal', 0.9, 'ratio');
    const divisor = quotient(ctx, 'CLA', cla, parameterNode(ctx, 'tax.statewide_adjustment', 'ratio'), 'ratio');
    const equalized = input(ctx, 'Equalized homestead rate', 1.2, 'rate_per_100');
    const result = buildFoundation(ctx, {
      longTermMembership: input(ctx, 'LTM', 1000, 'pupils'),
      prekindergartenMembership: input(ctx, 'prek', 50, 'pupils'),
      povertyCount: input(ctx, 'poverty', 200, 'pupils'),
      englishLearnerCount: input(ctx, 'EL', 20, 'pupils'),
      spending: input(ctx, 'Education spending', 15_000_000, 'usd'),
      claDivisor: divisor,
      currentEqualizedRate: equalized,
      currentBilledRate: quotient(ctx, 'Billed', equalized, divisor, 'rate_per_100'),
      boxes: { fy2025Spending: 12_000_000, statewideRate: 1, supplementalYield: 10_000 },
      series: found.series,
    });
    for (const year of [2030, 2034] as const) {
      const model = cardModel(result, year, new Set(), { example: true });
      expect(model.blocked).toBe('none');
      for (const l of model.lines) {
        if (l.direction === null || l.direction === 'exact') continue;
        const shown = `${l.label} ${directionShown(l) ?? ''}`;
        expect(shown, l.id).toContain(DIRECTION_WORDS[l.direction]);
      }
      // Example mode says the figures are made up.
      expect(model.dollarsNote).toMatch(/made-up examples/);
    }
  });

  it('shows the phase-in sentence in the four years of the move, not in 2034', () => {
    expect([2030, 2031, 2032, 2033, 2034].map((y) => showsPhaseInNote(y as 2030))).toEqual([true, true, true, true, false]);
  });
});

describe('the page data the card reads', () => {
  it('is not fooled by file order: small-sparse listed first is still not the foundation file', () => {
    const sets = [rawFile('fy2030-small-sparse.yaml'), rawFile('fy2027.yaml'), rawFile('fy2030-foundation.yaml')];
    expect(foundationSetOf(sets)?.file).toBe('model/parameters/fy2030-foundation.yaml');
    expect(foundationSetOf([rawFile('fy2030-small-sparse.yaml'), rawFile('fy2027.yaml')])).toBeNull();
  });

  it('reads the base rate as it is (not a stand-in 1), and gives null while the rate is unverified', () => {
    const base = exampleParameters().parameters.get('tax.homestead_base_rate')!;
    const withRate = (p: typeof base): ParameterSet => {
      const parameters = new Map(exampleParameters().parameters);
      parameters.set('tax.homestead_base_rate', p);
      return { ...exampleParameters(), parameters };
    };
    expect(homesteadBaseRate(withRate({ ...base, value: 0.95 }))).toBe(0.95);
    expect(homesteadBaseRate(withRate({ ...base, value: 1.37 }))).toBe(1.37);
    expect(homesteadBaseRate(withRate({ ...base, value: 0.95, citation: { ...base.citation, verified: false } }))).toBeNull();
    const raw: RawParameterSet = { fiscal_year: 2027, status: 'draft', note: null, parameters: [{ ...base, value: 1.21 }], file: 'model/parameters/fy2027.yaml' };
    expect(yearBaseRate({ kind: 'live', year: 2027, adjusted: false }, [raw])).toBe(1.21);
    const unchecked: RawParameterSet = { ...raw, parameters: [{ ...base, value: 1.21, citation: { ...base.citation, verified: false } }] };
    expect(yearBaseRate({ kind: 'live', year: 2027, adjusted: false }, [unchecked])).toBeNull();
  });

  it('never carries the year slider in a shared link; it does carry the three card boxes', () => {
    const ids = SHARE_FIELDS.map((f) => f.id);
    expect(ids).not.toContain('foundation-year');
    for (const id of EXTRA_BOXES) expect(ids).toContain(id);
  });

  it('finds the foundation file among the build sets, and nothing when it is not there', () => {
    const sets = [rawFile('fy2027.yaml'), rawFile('fy2030-foundation.yaml'), rawFile('fy2030-small-sparse.yaml')];
    expect(foundationSetOf(sets)?.file).toBe('model/parameters/fy2030-foundation.yaml');
    expect(foundationSetOf([rawFile('fy2027.yaml')])).toBeNull();
    const { file: _file, ...noFile } = rawFile('fy2027.yaml');
    expect(foundationSetOf([noFile])).toBeNull();
  });

  it("gives the year's base homestead rate for the statewide rate box: the example set's, or the year file's", () => {
    expect(yearBaseRate({ kind: 'example' }, [])).toBe(homesteadBaseRate(exampleParameters()));
    expect(homesteadBaseRate(exampleParameters())).toBe(1);
    const fy2027 = rawFile('fy2027.yaml');
    const expected = fy2027.parameters.find((p) => p.key === 'tax.homestead_base_rate')?.value;
    const rate = yearBaseRate({ kind: 'live', year: 2027, adjusted: false }, [fy2027, rawFile('fy2030-foundation.yaml')]);
    expect(rate).toBe(typeof expected === 'number' ? expected : null);
    // A year with no file, or a set whose rate has no number, gives null (the box stays blank).
    expect(yearBaseRate({ kind: 'live', year: 2031, adjusted: false }, [fy2027])).toBeNull();
    expect(homesteadBaseRate(EMPTY)).toBeNull();
  });

  it('never reads the base rate from a suffixed file of the same year', () => {
    const decoy: RawParameterSet = {
      ...rawFile('fy2030-foundation.yaml'),
      parameters: [{ ...exampleParameters().parameters.get('tax.homestead_base_rate')!, value: 9 }],
    };
    expect(yearBaseRate({ kind: 'live', year: 2030, adjusted: false }, [decoy])).toBeNull();
  });
});
