/**
 * The foundation formula's parameter set: finding it among the build's sets and
 * joining it to a page's set. Pure, no DOM, and nothing page-specific, so any
 * page that shows the foundation card (/model/, /combiner/) merges the same way.
 * `model-tool.ts` re-exports all of it, so /model/ runs the same code as before.
 */

import {
  exampleDeflator,
  exampleFoundationParameters,
  mergeParameterSets,
  type DeflatorRecord,
  type Parameter,
  type ParameterSet,
  type PublishedInput,
} from '@vt-budget/model';

export interface RawParameterSet {
  fiscal_year: number;
  status: 'draft' | 'verified' | 'superseded';
  note: string | null;
  parameters: Parameter[];
  // Published inputs (e.g. the statewide average) the formula consumes,
  // distinct from statutory parameters. Absent on the empty fallbacks
  // constructed in code.
  inputs?: PublishedInput[];
  // Present on the sets read from parameters.json; absent on the empty
  // fallbacks constructed in code. `file` is the source path, used to keep
  // this tool to the main-formula year files; `unverified_count` drives the
  // honest per-year label in the picker.
  file?: string;
  unverified_count?: number;
}

export function toParameterSet(raw: RawParameterSet): ParameterSet {
  return {
    fiscal_year: raw.fiscal_year,
    status: raw.status,
    note: raw.note,
    parameters: new Map(raw.parameters.map((p) => [p.key, p])),
    inputs: new Map((raw.inputs ?? []).map((i) => [i.key, i])),
  };
}

/** The foundation formula's parameter file, kept out of the year picker by `liveSets`. */
export const FOUNDATION_FILE = /(?:^|\/)fy2030-foundation\.yaml$/;

/** The foundation set among the build's parameter sets, or null when the build has none. */
export function foundationSetOf(sets: readonly RawParameterSet[]): RawParameterSet | null {
  return sets.find((s) => s.file !== undefined && FOUNDATION_FILE.test(s.file)) ?? null;
}

/**
 * The parameter set the page computes with when the card is shown (the page's
 * set joined to the foundation set) and the price series the card restates
 * dollars with. Example mode uses the SYNTHETIC set and series; a live mode
 * uses the foundation file and the generated BEA series. Null in a live mode
 * with no foundation file, which hides the card. A key in both sets throws
 * (`mergeParameterSets`): one quantity must never silently replace another.
 */
export function foundationFor(
  parameters: ParameterSet,
  foundationSet: RawParameterSet | null,
  example: boolean,
  series: DeflatorRecord | null = null,
): { parameters: ParameterSet; series: DeflatorRecord | null } | null {
  if (example) return { parameters: mergeParameterSets(parameters, exampleFoundationParameters()), series: exampleDeflator() };
  if (foundationSet === null) return null;
  return { parameters: mergeParameterSets(parameters, toParameterSet(foundationSet)), series };
}

/**
 * `foundationFor`, but a clash between the two sets (a future key in both)
 * never stops the page: it warns, naming the key, and gives null, so the card
 * hides and every current-law number still renders.
 */
export function foundationOrNull(
  parameters: ParameterSet,
  foundationSet: RawParameterSet | null,
  example: boolean,
  series: DeflatorRecord | null,
  warn: (message: string) => void = (m) => console.warn(m),
): { parameters: ParameterSet; series: DeflatorRecord | null } | null {
  try {
    return foundationFor(parameters, foundationSet, example, series);
  } catch (e) {
    warn(`Foundation compare card left out: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}
