/** Test helpers for air-card.test.ts: the real AIR file, signed or not, and the SYNTHETIC example price series. */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ParameterSet } from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';

export { exampleDeflator } from '@vt-budget/model';

const AIR_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'model', 'parameters', 'fy2030-air-recommended.yaml');

/** `signed` true: every entry marked signed (TEST ONLY: only the owner signs the real file). False: the real, unsigned file. */
export function loadAirSetForTest(signed: boolean): ParameterSet {
  const real = loadParameterFile(AIR_FILE);
  if (!signed) return real;
  const params = new Map(real.parameters);
  for (const [k, p] of params) {
    params.set(k, { ...p, citation: { ...p.citation, verified: true, verified_by: 'test', verified_date: '2026-12-21' } });
  }
  return { ...real, parameters: params };
}
