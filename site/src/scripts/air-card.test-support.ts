/** Test helpers for air-card.test.ts: the real AIR file, signed or not, and the SYNTHETIC example price series. */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ParameterSet } from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

export { exampleDeflator } from '@vt-budget/model';

const AIR_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'model', 'parameters', 'fy2030-air-recommended.yaml');

/** `signed` true: the real file (the owner signed it 2026-12-21). False: a copy with every entry marked unsigned, to test that state. */
export function loadAirSetForTest(signed: boolean): ParameterSet {
  const real = loadParameterFile(AIR_FILE);
  if (signed) return real;
  const params = new Map(real.parameters);
  for (const [k, p] of params) {
    params.set(k, { ...p, citation: { ...p.citation, verified: false, verified_by: null, verified_date: null } });
  }
  return { ...real, parameters: params };
}
