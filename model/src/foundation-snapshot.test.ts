import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import type { DeflatorRecord } from './deflator.ts';
import { exampleDeflator, exampleFoundationParameters } from './foundation-example.ts';
import { buildFoundation, FOUNDATION_YEARS } from './foundation-payment.ts';
import { createContext, input, parameterNode, quotient, walk } from './node.ts';
import { loadParameterFile } from './parameters/index.ts';
import { mergeParameterSets } from './parameters/merge.ts';
import { tag } from './tags.ts';
import { syntheticParameters } from './testing/synthetic.ts';
import type { ParameterSet } from './types.ts';

/**
 * Pins what buildFoundation returns today, written before the AIR work (plan Task 1).
 * Later tasks that touch shared engine code keep this green; a change here is a change
 * to Act 73's foundation numbers and must be explained.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const SIGNED_FILE = join(HERE, '..', 'parameters', 'fy2030-foundation.yaml');
const REAL_SERIES = join(HERE, '..', '..', 'warehouse', 'bea-deflator', 'state-local-deflator.yaml');

function run(foundationSet: ParameterSet, series: DeflatorRecord) {
  const ctx = createContext(mergeParameterSets(syntheticParameters(), foundationSet));
  const ltm = tag(ctx, input(ctx, 'Long-term membership', 1000, 'pupils'), { step: 'students', key: 'students.total' });
  const prek = tag(ctx, input(ctx, 'Prekindergarten membership', 50, 'pupils'), { step: 'students', key: 'students.prek' });
  const poverty = tag(ctx, input(ctx, 'Poverty count', 200, 'pupils'), { step: 'extra_weight', key: 'weights.poverty_185.later', slot: 'poverty_185.later' });
  const el = tag(ctx, input(ctx, 'English learners', 20, 'pupils'), { step: 'extra_weight', key: 'weights.english_learners.later', slot: 'english_learners.later' });
  const spending = tag(ctx, input(ctx, 'Education spending', 14_000_000, 'usd'), { step: 'spending_town', key: 'spend.spending', slot: 'spending' });
  const cla = tag(ctx, input(ctx, 'Town common level of appraisal', 0.9, 'ratio'), { step: 'spending_town', key: 'spend.cla', slot: 'cla' });
  const adjustment = parameterNode(ctx, 'tax.statewide_adjustment', 'ratio');
  const divisor = tag(ctx, quotient(ctx, 'CLA over the statewide adjustment', cla, adjustment, 'ratio'), { step: 'spending_town', key: 'spend.cla_ratio' });
  const equalized = tag(ctx, input(ctx, 'Equalized homestead rate', 1.2, 'rate_per_100'), { step: 'state_figure', key: 'state.equalized' });
  const billed = tag(ctx, quotient(ctx, 'Billed homestead rate', equalized, divisor, 'rate_per_100'), { step: 'result', key: 'result.billed' });
  const r = buildFoundation(ctx, {
    longTermMembership: ltm,
    prekindergartenMembership: prek,
    povertyCount: poverty,
    englishLearnerCount: el,
    spending,
    claDivisor: divisor,
    currentEqualizedRate: equalized,
    currentBilledRate: billed,
    boxes: { fy2025Spending: 12_000_000, statewideRate: 1.0, supplementalYield: 10_000 },
    series,
  });
  const ids = new Set<string>();
  for (const y of FOUNDATION_YEARS) for (const root of r.rootsFor(y)) walk(root, (n) => ids.add(n.id));
  return {
    nodeCount: ids.size,
    priceRatio: r.priceRatio.value,
    baseToday: r.baseToday.value,
    weightedMembership: r.weightedMembership.value,
    formulaPayment: r.formulaPayment.value,
    gap: r.gap.value,
    cap: r.cap.value,
    payment: FOUNDATION_YEARS.map((y) => r.years[y].payment.value),
    supplemental: FOUNDATION_YEARS.map((y) => r.years[y].supplemental.value),
    overCap: FOUNDATION_YEARS.map((y) => r.years[y].overCap),
  };
}

describe('buildFoundation snapshot (before the AIR work)', () => {
  it('the synthetic example set and example series', () => {
    expect(run(exampleFoundationParameters(), exampleDeflator())).toMatchInlineSnapshot(`
      {
        "baseToday": 11000,
        "cap": 1100000,
        "formulaPayment": 12947000,
        "gap": 253000,
        "nodeCount": 100,
        "overCap": [
          false,
          false,
          false,
          false,
          false,
        ],
        "payment": [
          13149400,
          13098800,
          13048200,
          12997600,
          12947000,
        ],
        "priceRatio": 1.1,
        "supplemental": [
          850600,
          901200,
          951800,
          1002400,
          1053000,
        ],
        "weightedMembership": 1177,
      }
    `);
  });

  it('the signed FY2030 file and the real BEA series', () => {
    const series = parseYaml(readFileSync(REAL_SERIES, 'utf8')) as DeflatorRecord;
    expect(run(loadParameterFile(SIGNED_FILE), series)).toMatchInlineSnapshot(`
      {
        "baseToday": 15536,
        "cap": 1553600.0000000002,
        "formulaPayment": 18323158.400000002,
        "gap": -5921773.400000002,
        "nodeCount": 100,
        "overCap": [
          false,
          false,
          false,
          false,
          false,
        ],
        "payment": [
          13585739.68,
          14770094.360000001,
          15954449.040000001,
          17138803.720000003,
          18323158.400000002,
        ],
        "priceRatio": 1.033448673587082,
        "supplemental": [
          414260.3200000003,
          0,
          0,
          0,
          0,
        ],
        "weightedMembership": 1179.4,
      }
    `);
  });
});
