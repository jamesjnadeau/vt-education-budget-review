/** The exact bytes written to warehouse/ed-idea-618/, shared by the import and its tests. */

import { Document, isMap, isPair, isScalar, isSeq, visit } from 'yaml';

import type { IdeaRecord } from './record.ts';

export function renderRecord(record: IdeaRecord): string {
  const header =
    `# IDEA Part B child count, ages 5 to 21, Vermont, school year ${record.school_year_as_published} (FY${record.fiscal_year}).\n` +
    `#\n` +
    `# Transcribed from ${record.source.lea_file}` +
    (record.source.state_file ? `\n# and ${record.source.state_file}` : '') +
    `\n# by npm run idea618:import. Do not hand-edit: re-run the import instead.\n` +
    `#\n` +
    `# One row per local education agency. A cell is a count, or: suppressed (AOE's report to\n` +
    `# the U.S. Department of Education hid a small cell, which is a count of 1 or more),\n` +
    `# flagged (hidden for data quality), or not_reported (the agency left it empty). The\n` +
    `# statewide counts are not hidden. Sorting the 13 types into AIR's four groups is done in\n` +
    `# model/src/special-ed-groups.ts, not here.`;
  const doc = new Document(record);
  visit(doc, {
    Map(_key, node, path) {
      const parent = path[path.length - 1];
      const pair = path[path.length - 2];
      if (isSeq(parent) && isPair(pair) && isScalar(pair.key) && pair.key.value === 'leas' && isMap(node)) {
        node.flow = true;
      }
    },
  });
  return `${header}\n${doc.toString({ lineWidth: 0 })}`;
}
