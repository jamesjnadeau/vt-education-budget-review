/**
 * 2026 Acts No. 169 changes two of the excess spending inputs from fiscal year
 * 2028 (Sec. 16(c),(d); snapshot model/statute/2026-11-28/
 * act-2026-169-secs-1-2-6-7-16.txt):
 *
 *   - Sec. 2: the bond exclusion covers bonds approved before July 1, 2026
 *     (16 V.S.A. § 4001(6)(B), "2024" struck, "2026" inserted).
 *   - Secs. 6-7: the threshold is a percent of the "excess spending base", the
 *     FY2025 statewide average adjusted for inflation (32 V.S.A. § 5401(18)).
 *
 * FY2027 and earlier keep the old wording, byte for byte. There is no
 * fy2028.yaml yet, so the FY2028 set here is the real FY2027 file relabelled
 * as fiscal year 2028: only the year matters to the labels.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  ACT_169_FIRST_FISCAL_YEAR,
  act169ExcessSpendingApplies,
  createContext,
  excessSpending,
  excessSpendingInputLabels,
  input,
  runCombiner,
  tagOf,
  type CalcNode,
  type EngineContext,
  type ParameterSet,
} from './index.ts';
import { A, B, OPTIONS } from './combine.fixtures.ts';
import { loadParameterFile } from './parameters/load-node.ts';
import { syntheticParameters } from './testing/synthetic.ts';

const FY2027_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'parameters', 'fy2027.yaml');

const OLD_BOND = 'Principal and interest on bonds approved before July 1, 2024';
const OLD_AVERAGE = 'Statewide average district per pupil education spending, increased by inflation';
const NEW_BOND = 'Principal and interest on bonds approved before July 1, 2026';
const NEW_AVERAGE =
  'Excess spending base: FY2025 statewide average district per pupil education spending, adjusted for inflation';

function fy2027(): ParameterSet {
  return loadParameterFile(FY2027_FILE);
}

function asYear(set: ParameterSet, fiscal_year: number): ParameterSet {
  return { ...set, fiscal_year };
}

function walk(node: CalcNode, out: CalcNode[] = []): CalcNode[] {
  out.push(node);
  for (const child of node.inputs) walk(child, out);
  return out;
}

function labelOf(ctx: EngineContext, root: CalcNode, key: string): string {
  const found = walk(root).find((n) => tagOf(ctx, n)?.key === key);
  if (!found) throw new Error(`no node tagged ${key}`);
  return found.label;
}

function excessTree(set: ParameterSet) {
  const ctx = createContext(set);
  const perPupil = input(ctx, 'Per pupil education spending', 20_000, 'usd_per_pupil', { source: 'test' });
  const membership = input(ctx, 'Weighted long-term membership', 100, 'pupils', { source: 'test' });
  const root = excessSpending(ctx, perPupil, 14_000, {
    bondExclusionPreJuly2024: 50_000,
    weightedMembership: membership,
  });
  return { ctx, root };
}

describe('the Act 169 cut-over year', () => {
  it('is fiscal year 2028, and FY2027 and earlier are not under it', () => {
    expect(ACT_169_FIRST_FISCAL_YEAR).toBe(2028);
    expect(act169ExcessSpendingApplies(2025)).toBe(false);
    expect(act169ExcessSpendingApplies(2027)).toBe(false);
    expect(act169ExcessSpendingApplies(2028)).toBe(true);
    expect(act169ExcessSpendingApplies(2032)).toBe(true);
    // A page with no year picked (NaN) keeps the old rule.
    expect(act169ExcessSpendingApplies(Number.NaN)).toBe(false);
  });

  it('names the labels for each side of the cut-over', () => {
    expect(excessSpendingInputLabels(2027)).toEqual({
      bondCutoffDate: 'July 1, 2024',
      bondExclusion: OLD_BOND,
      statewideAverage: OLD_AVERAGE,
    });
    expect(excessSpendingInputLabels(2028)).toEqual({
      bondCutoffDate: 'July 1, 2026',
      bondExclusion: NEW_BOND,
      statewideAverage: NEW_AVERAGE,
    });
  });
});

describe('excessSpending input labels by fiscal year', () => {
  it('FY2027 keeps the old bond date and the statewide average wording', () => {
    const { ctx, root } = excessTree(fy2027());
    expect(labelOf(ctx, root, 'state.bond')).toBe(OLD_BOND);
    expect(labelOf(ctx, root, 'state.average')).toBe(OLD_AVERAGE);
  });

  it('FY2028 (Act 169) names bonds approved before July 1, 2026 and the excess spending base', () => {
    const { ctx, root } = excessTree(asYear(fy2027(), 2028));
    expect(labelOf(ctx, root, 'state.bond')).toBe(NEW_BOND);
    expect(labelOf(ctx, root, 'state.average')).toBe(NEW_AVERAGE);
  });

  it('only the labels change: the FY2028 relabelled set gives the same figure', () => {
    const old = excessTree(fy2027()).root;
    const relabelled = excessTree(asYear(fy2027(), 2028)).root;
    expect(relabelled.value).toBe(old.value);
    expect(relabelled.status).toBe(old.status);
  });
});

describe('the combiner bond note by fiscal year', () => {
  const adjustments = { bondExclusionPreJuly2024: 10_000 };
  const bondNote = (set: ParameterSet) =>
    runCombiner(set, [A(), B()], { ...OPTIONS, adjustments }).caveats.find((c) => c.includes('bonds approved before'));

  it('FY2027 names July 1, 2024, unchanged', () => {
    expect(bondNote(syntheticParameters())).toBe(
      'The excess spending adjustments you entered (capital reserve draws, bonds approved before ' +
        'July 1, 2024) are applied to the pooled district only. Each member’s rate today is ' +
        'worked out without them.',
    );
  });

  it('FY2028 names July 1, 2026', () => {
    expect(bondNote(asYear(syntheticParameters(), 2028))).toBe(
      'The excess spending adjustments you entered (capital reserve draws, bonds approved before ' +
        'July 1, 2026) are applied to the pooled district only. Each member’s rate today is ' +
        'worked out without them.',
    );
  });
});
