import { readFileSync } from 'node:fs';

import { parse as parseYaml } from 'yaml';

import type { TimelineDoc } from './timeline.ts';

export const EMPTY_TIMELINE: TimelineDoc = { schema_version: '1.0', sources: [], promises: [] };

/** The parsed timeline, or an empty document for a missing or wrongly shaped file. */
export function readTimeline(path: string): TimelineDoc {
  let parsed: unknown;
  try {
    parsed = parseYaml(readFileSync(path, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const doc = parsed as Partial<TimelineDoc> | null | undefined;
  if (!doc || !Array.isArray(doc.sources) || !Array.isArray(doc.promises)) {
    return { ...EMPTY_TIMELINE, sources: [], promises: [] };
  }
  return doc as TimelineDoc;
}
