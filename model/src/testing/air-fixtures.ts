import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadParameterFile } from '../parameters/index.ts';
import type { ParameterSet } from '../types.ts';

export const AIR_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'parameters', 'fy2030-air-recommended.yaml');

/** The real AIR file with every citation marked unsigned. TEST ONLY: the real file is signed, and the unsigned state still has to be tested. */
export function unsignedAirCopy(): ParameterSet {
  const real = loadParameterFile(AIR_FILE);
  const params = new Map(real.parameters);
  for (const [k, p] of params) {
    params.set(k, { ...p, citation: { ...p.citation, verified: false, verified_by: null, verified_date: null } });
  }
  return { ...real, parameters: params };
}

/**
 * The real AIR file with every citation marked signed, and optional value overrides.
 * TEST ONLY: only the owner signs the real file (docs/air-signoff-worksheet.md).
 */
export function signedAirCopy(over: Readonly<Record<string, number>> = {}): ParameterSet {
  const real = loadParameterFile(AIR_FILE);
  const params = new Map(real.parameters);
  for (const [k, p] of params) {
    params.set(k, {
      ...p,
      value: over[k] ?? p.value,
      citation: { ...p.citation, verified: true, verified_by: 'test', verified_date: '2026-12-21' },
    });
  }
  return { ...real, parameters: params };
}
