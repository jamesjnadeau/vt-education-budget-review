import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { mergeParameterSets, runCombiner, type CombinerResult, type DeflatorRecord, type StepKey } from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

import { combinerBoxValues } from './combiner-result.ts';
import { foundationForTowns, type CombinerFoundation } from './combiner-foundation.ts';
import type { CombinerShareState } from './combiner-share.ts';
import { COMBINER_MAPS, COMBINER_STEP_SET, withCardBoxes } from './combiner-steps.ts';
import { pickerTowns, plainRows, STRIP_STEPS, stripRowsFor } from './combiner-strips.ts';
import { planCombiner, type CombinerData } from './combiner-view.ts';
import { trimDeflator } from './foundation-data.ts';
import { stepRows, type FormulaRow } from './wizard/formula.ts';
import { mathMarkup } from './wizard/math-view.ts';

/**
 * The math boxes never show an engine id ("town/winooski", "ud/…"): the "In legal words" folds,
 * Needs lines, row names and chip labels read names, as Result's "Show the work" does (plainText).
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const GENERATED = join(HERE, '..', 'generated');
const COMBINER_JSON = join(GENERATED, 'combiner.json');
const PARAMETER_DIR = join(HERE, '..', '..', '..', 'model', 'parameters');
const PARAMETERS = mergeParameterSets(
  loadParameterFile(join(PARAMETER_DIR, 'fy2026.yaml')),
  loadParameterFile(join(PARAMETER_DIR, 'fy2030-foundation.yaml')),
);

/** An engine id as the page could show it: a district, town or union slug. */
const ID = /\b(?:town|ud|su)\/[a-z0-9]/;

const row = (over: Partial<FormulaRow>): FormulaRow => ({
  nodeId: 'n',
  key: 'k',
  name: 'n',
  operator: '+',
  terms: [],
  resultText: '1',
  resultValue: 1,
  status: 'ok',
  range: null,
  rangeText: null,
  estimated: false,
  estimateNote: null,
  badges: [],
  hint: null,
  needs: null,
  blankBoxes: [],
  boxes: [],
  explanation: '',
  ...over,
});

const DATA = {
  fiscal_year: 2026,
  districts: { 'town/able': { label: 'Able Town School District' }, 'ud/baker': { label: 'Baker Unified Union School District' } },
  towns: { 'town/able': { label: 'Able' } },
  sus: {},
  groupings: [],
} as unknown as CombinerData;

describe('plainRows', () => {
  it('reads every id in a row’s words as its name: name, legal words, Needs, estimate note, term names', () => {
    const [out] = plainRows(
      [
        row({
          name: 'spending of ud/baker',
          explanation: 'Billed rate for town/able: the equalized rate over the CLA divisor.',
          needs: 'ud/baker: the count of English learners was not published.',
          estimateNote: 'An estimate for town/able.',
          terms: [
            { kind: 'carried', nodeId: 'a', value: 1, text: '1', name: 'per pupil of ud/baker', fromStep: 'students' },
            { kind: 'law', nodeId: 'b', value: 1, text: '1', name: 'rate', key: null, citation: '16 V.S.A. § 4001', verified: true },
          ],
        }),
      ],
      DATA,
    );
    expect(out?.name).toBe('spending of Baker Unified Union School District');
    expect(out?.explanation).toBe('Billed rate for Able: the equalized rate over the CLA divisor.');
    expect(out?.needs).toBe('Baker Unified Union School District: the count of English learners was not published.');
    expect(out?.estimateNote).toBe('An estimate for Able.');
    expect(out?.terms.map((t) => t.name)).toEqual(['per pupil of Baker Unified Union School District', 'rate']);
  });

  it('leaves a row with no id as it is, and changes nothing else', () => {
    const plain = row({ explanation: 'Statewide rate.', needs: null });
    expect(plainRows([plain], DATA)).toEqual([plain]);
  });
});

describe('the page draws every math box through plainRows', () => {
  const source = readFileSync(join(HERE, 'combiner-tool.ts'), 'utf8');
  it('both renderMath calls (the strips, step 9’s card) hand it plain rows', () => {
    const calls = [...source.matchAll(/renderMath\(([^;]*?)\)[;,\n]/g)].map((m) => m[1] ?? '');
    expect(calls).toHaveLength(2);
    for (const call of calls) expect(call).toMatch(/plainRows\(/);
  });
});

describe.skipIf(!existsSync(COMBINER_JSON))('no engine id in a math box, on the real files', () => {
  const REAL = JSON.parse(readFileSync(COMBINER_JSON, 'utf8')) as CombinerData;
  const avg = PARAMETERS.inputs.get('statewide_average_per_pupil')?.value ?? null;
  const resolved = JSON.parse(readFileSync(join(GENERATED, 'resolved-adm.json'), 'utf8')) as {
    spending: Record<string, Record<string, { value: number | null }>>;
  };
  const SERIES = trimDeflator(JSON.parse(readFileSync(join(GENERATED, 'deflator.json'), 'utf8')) as DeflatorRecord, 2025);
  const CARD_MAPS = withCardBoxes(COMBINER_MAPS);
  /** The card's boxes as the page reads them: FY2025 (blank or the members' sum), the base rate 1.00, a yield of 12,000. */
  const boxesFor = (fy2025: string) =>
    combinerBoxValues((id) => ({ 'combiner-fy2025': fy2025, 'combiner-frate': '1', 'combiner-fyield': '12000' })[id] ?? null, 1);

  function run(districts: readonly string[], statePlaced: string): CombinerResult {
    const state: CombinerShareState = {
      year: 2026, districts: [...districts], factor: '1', act84: '0', density: '80', statePlaced, poverty: '2000', el: '150',
      school: '', enrollment: '', schoolIn: '', avg: avg === null ? '' : String(avg), povertyEstimate: false, elEstimate: false,
    };
    const plan = planCombiner(state, REAL);
    if (plan.kind !== 'ready') throw new Error(`not ready: ${plan.kind}`);
    return runCombiner(PARAMETERS, plan.members, plan.options);
  }

  /** Every math box the page could draw for this result: each strip for each town that can be shown, and step 9 for every build and year. */
  function everyBox(result: CombinerResult, found: CombinerFoundation, blank: ReadonlySet<string>): Array<[string, FormulaRow[], StepKey]> {
    const out: Array<[string, FormulaRow[], StepKey]> = [];
    const towns = pickerTowns(result, REAL).filter((t) => t.reason === null).map((t) => t.slug);
    for (const town of [null, ...towns]) {
      for (const step of STRIP_STEPS) out.push([`${step} ${town}`, stripRowsFor(result, town, step, blank, COMBINER_MAPS), step]);
    }
    for (const build of [found.district, ...found.towns.map((t) => t.foundation)]) {
      if (build === null) continue;
      for (const year of [2030, 2031, 2032, 2033, 2034] as const) {
        out.push([`compare ${year}`, stepRows(result.ctx, build.rootsFor(year), 'compare', blank, COMBINER_STEP_SET, CARD_MAPS), 'compare']);
      }
    }
    return out;
  }

  const POOLS: Array<[string, readonly string[]]> = [
    ['Group 17', REAL.groupings.find((g) => g.number === 17)!.members],
    // Group 2: three districts that can be combined, each with its own towns.
    ['Group 2', REAL.groupings.find((g) => g.number === 2)!.members.filter((s) => REAL.districts[s]?.blockers.length === 0)],
  ];

  for (const [label, members] of POOLS) {
    it(`${label}: every fold, Needs line, name and chip reads names (filled boxes, then State-placed and FY2025 blank)`, () => {
      expect(members.length).toBeGreaterThan(1);
      let boxes = 0;
      let leaked = 0;
      for (const [statePlaced, blank] of [
        ['10', new Set<string>()],
        ['', new Set(['combiner-state-placed', 'combiner-fy2025'])],
      ] as const) {
        const result = run(members, statePlaced);
        const fy2025 = members.reduce((t, s) => t + (resolved.spending[s]?.['2025']?.value ?? 0), 0);
        const found = foundationForTowns(result, { boxes: boxesFor(statePlaced === '' ? '' : String(fy2025)), series: SERIES });
        expect(found.towns.length, 'step 9 builds').toBeGreaterThan(0);
        for (const [where, rows, step] of everyBox(result, found, blank)) {
          // As drawn, with every "In legal words" fold open.
          const open = new Set(rows.map((r) => r.key));
          const raw = mathMarkup(rows, step, null, open, COMBINER_STEP_SET, step === 'compare' ? CARD_MAPS : COMBINER_MAPS);
          if (ID.test(raw)) leaked += 1;
          const drawn = mathMarkup(plainRows(rows, REAL), step, null, open, COMBINER_STEP_SET, step === 'compare' ? CARD_MAPS : COMBINER_MAPS);
          expect(drawn.match(ID)?.[0] ?? null, `${label} ${where}`).toBeNull();
          boxes += 1;
        }
      }
      expect(boxes).toBeGreaterThan(20);
      // The engine does put ids in these rows: the check above is not vacuous.
      expect(leaked).toBeGreaterThan(0);
    });
  }
});
