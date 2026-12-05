/**
 * Where the economics numbers come from, keyed by the `source_keys` the series
 * file carries (warehouse paths). Each entry is a `Source` for `SourceLine`;
 * the publisher, title, date and link come from the intake provenance files,
 * never typed by hand (see sources.ts for the pattern).
 *
 * The registry starts empty: Task 15 fills it when the pages are built. A key
 * with no entry is written out as its file path, so a number is never shown
 * without saying where it came from.
 */
import type { Source } from './sources.ts';

export const ECON_SOURCES: Record<string, Source> = {};

export interface ResolvedSources {
  /** Keys with a full source entry, each shown with `SourceLine`. */
  known: { key: string; source: Source }[];
  /** Keys with no entry yet, shown as a plain file path. */
  unknown: string[];
}

export function resolveSources(keys: string[], registry: Record<string, Source> = ECON_SOURCES): ResolvedSources {
  const known: ResolvedSources['known'] = [];
  const unknown: string[] = [];
  for (const key of [...new Set(keys)]) {
    const source = registry[key];
    if (source) known.push({ key, source });
    else unknown.push(key);
  }
  return { known, unknown };
}
