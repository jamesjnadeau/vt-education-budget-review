/**
 * Merges two parameter sets, refusing to let one overwrite the other.
 *
 * The page may read the main year file and a second file (the foundation
 * formula's keys) together. A key defined in both would silently replace one
 * quantity with another, so a shared key throws and names the key. The merged
 * set keeps the base set's fiscal year, status and note: the extra file adds
 * keys, it does not change what year or kind of set this is.
 */

import type { ParameterSet } from '../types.ts';

function mergeMaps<V>(base: ReadonlyMap<string, V>, extra: ReadonlyMap<string, V>, what: string): Map<string, V> {
  const out = new Map(base);
  for (const [key, value] of extra) {
    if (out.has(key)) {
      throw new Error(
        `Cannot merge parameter sets: ${what} "${key}" is defined in both. ` +
          `A shared key would overwrite one quantity with another; rename one of them.`,
      );
    }
    out.set(key, value);
  }
  return out;
}

export function mergeParameterSets(base: ParameterSet, extra: ParameterSet): ParameterSet {
  return {
    fiscal_year: base.fiscal_year,
    status: base.status,
    note: base.note,
    parameters: mergeMaps(base.parameters, extra.parameters, 'parameter'),
    inputs: mergeMaps(base.inputs, extra.inputs, 'input'),
  };
}
