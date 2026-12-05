import { basename } from 'node:path';

import type { SchemaName } from './schemas.ts';

/**
 * Which schema judges a committed derived product (not its provenance.yaml).
 *
 * Routed by directory. Everything under `derived/` used to be held to the
 * school-to-municipality schema, which was right while that was the only derived
 * product and is wrong for the Economics section's outputs. A file under
 * `derived/economics/` is checked by the schema named for it below; one with no
 * entry is an error, not a fall-through to a schema that would report every field
 * as missing.
 */
const ECONOMICS: Readonly<Record<string, SchemaName>> = {
  'comparisons.yaml': 'econ-comparisons',
  'series.yaml': 'econ-series',
};

export type DerivedRoute = { schema: SchemaName } | { error: string };

/** `relativePath` is repo-relative with forward slashes, e.g. `derived/economics/comparisons.yaml`. */
export function derivedSchemaFor(relativePath: string): DerivedRoute {
  if (relativePath.startsWith('derived/economics/')) {
    const schema = ECONOMICS[basename(relativePath)];
    return schema
      ? { schema }
      : {
          error:
            `no schema for ${relativePath}. Add one under schemas/ and list it in ` +
            `tools/src/validate/derived-routing.ts.`,
        };
  }
  return { schema: 'derived-municipality' };
}
