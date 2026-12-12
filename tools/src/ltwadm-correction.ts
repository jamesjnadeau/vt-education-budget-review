/**
 * LTWADM two-method correction. This file starts with the reproduction gate:
 * before any corrected figure is trusted for a district, the as-administered
 * (single-year) rebuild must land on the number AOE published for it.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  createContext,
  parseParameterSet,
  weightedMembershipFromComponents,
  type EngineContext,
  type PublishedComponents,
} from '@vt-budget/model';
import { parse as parseYaml } from 'yaml';

import { PATHS } from './paths.ts';

/** Largest gap, in weighted pupils, still counted as the same figure (AOE rounds to hundredths). */
export const GATE_TOLERANCE = 0.01;

const contexts = new Map<number, EngineContext>();

function contextFor(fiscalYear: number): EngineContext {
  let ctx = contexts.get(fiscalYear);
  if (!ctx) {
    const file = join(PATHS.parameters, `fy${fiscalYear}.yaml`);
    ctx = createContext(parseParameterSet(parseYaml(readFileSync(file, 'utf8'))));
    contexts.set(fiscalYear, ctx);
  }
  return ctx;
}

export interface GateResult {
  readonly gate: 'match' | 'mismatch';
  /** Rebuilt minus published, in weighted pupils; NaN when the rebuild has no value. */
  readonly gap: number;
}

/** Rebuilds the district's as-administered LTWADM and compares it with AOE's published figure. */
export function gateDistrict(c: PublishedComponents, published: number): GateResult {
  const rebuilt = weightedMembershipFromComponents(contextFor(c.fiscal_year), c, 'single_year').total.value;
  if (rebuilt === null) return { gate: 'mismatch', gap: Number.NaN };
  const gap = Math.round((rebuilt - published) * 100) / 100;
  return { gate: Math.abs(gap) <= GATE_TOLERANCE + 1e-9 ? 'match' : 'mismatch', gap };
}
