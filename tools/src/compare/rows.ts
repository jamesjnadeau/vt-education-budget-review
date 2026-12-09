/**
 * `registry/compare-rows.yaml`: the rows of the group comparison page (heading, label,
 * source, timing). The labels are public text; see AGENT.md on reading level.
 */
import { readFileSync } from 'node:fs';

import { parse as parseYaml } from 'yaml';

import type { CompareRowDef, Heading, HeadingId, RowSource, Timing } from './types.ts';

const HEADING_IDS: readonly HeadingId[] = ['who', 'chances', 'doing', 'help', 'staff', 'money'];
const SOURCES: readonly RowSource[] = [
  'pupils_live_here',
  'enrollment_latest',
  'enrollment_earlier',
  'education_spending',
  'homestead_rate',
  'not_loaded',
  'state_does_not_publish',
];
const TIMINGS: readonly Timing[] = ['fall', 'full_year'];
const UNITS = ['count', 'dollars', 'rate'] as const;
const ROW_KEYS = new Set(['id', 'heading', 'label', 'source', 'dataset', 'timing', 'unit']);
const HEADING_KEYS = new Set(['id', 'label', 'state_term']);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown, what: string): string {
  if (typeof v !== 'string' || v.trim() === '') throw new Error(`compare-rows: ${what} must be a non-empty string`);
  return v;
}

function checkKeys(o: Record<string, unknown>, allowed: ReadonlySet<string>, what: string): void {
  for (const k of Object.keys(o)) {
    if (o[k] !== undefined && !allowed.has(k)) throw new Error(`compare-rows: unknown key "${k}" on ${what}`);
  }
}

export function parseCompareRows(doc: unknown): { headings: Heading[]; rows: CompareRowDef[] } {
  if (!isRecord(doc) || !Array.isArray(doc.headings) || !Array.isArray(doc.rows)) {
    throw new Error('compare-rows: the file needs a "headings" list and a "rows" list');
  }

  const headings: Heading[] = [];
  const headingIds = new Set<string>();
  for (const [i, h] of (doc.headings as unknown[]).entries()) {
    if (!isRecord(h)) throw new Error(`compare-rows: heading ${i} must be a mapping`);
    checkKeys(h, HEADING_KEYS, `heading ${i}`);
    const id = str(h.id, `heading ${i} id`);
    if (!(HEADING_IDS as readonly string[]).includes(id)) throw new Error(`compare-rows: unknown heading id "${id}"`);
    if (headingIds.has(id)) throw new Error(`compare-rows: duplicate heading id "${id}"`);
    headingIds.add(id);
    const term = h.state_term ?? null;
    if (term !== null && typeof term !== 'string') throw new Error(`compare-rows: heading "${id}" state_term must be text or null`);
    headings.push({ id: id as HeadingId, label: str(h.label, `heading "${id}" label`), state_term: term });
  }

  const rows: CompareRowDef[] = [];
  const rowIds = new Set<string>();
  for (const [i, r] of (doc.rows as unknown[]).entries()) {
    if (!isRecord(r)) throw new Error(`compare-rows: row ${i} must be a mapping`);
    const id = str(r.id, `row ${i} id`);
    checkKeys(r, ROW_KEYS, `row "${id}"`);
    if (rowIds.has(id)) throw new Error(`compare-rows: duplicate row id "${id}"`);
    rowIds.add(id);

    const heading = str(r.heading, `row "${id}" heading`);
    if (!headingIds.has(heading)) throw new Error(`compare-rows: row "${id}" has an unknown heading "${heading}"`);

    const source = str(r.source, `row "${id}" source`);
    if (!(SOURCES as readonly string[]).includes(source)) throw new Error(`compare-rows: row "${id}" has an unknown source "${source}"`);

    const unit = str(r.unit, `row "${id}" unit`);
    if (!(UNITS as readonly string[]).includes(unit)) throw new Error(`compare-rows: row "${id}" has an unknown unit "${unit}"`);

    const timing = r.timing ?? null;
    if (timing !== null && !(TIMINGS as readonly unknown[]).includes(timing)) {
      throw new Error(`compare-rows: row "${id}" has an unknown timing "${String(timing)}"`);
    }
    if (source.startsWith('enrollment_') && timing === null) {
      throw new Error(`compare-rows: enrollment row "${id}" needs a timing (fall or full_year)`);
    }

    const dataset = r.dataset ?? null;
    if (dataset !== null && (typeof dataset !== 'string' || dataset.trim() === '')) {
      throw new Error(`compare-rows: row "${id}" dataset must be text`);
    }
    if (source === 'not_loaded' && dataset === null) {
      throw new Error(`compare-rows: not_loaded row "${id}" needs a dataset name`);
    }

    rows.push({
      id,
      heading: heading as HeadingId,
      label: str(r.label, `row "${id}" label`),
      source: source as RowSource,
      dataset,
      timing: timing as Timing | null,
      unit: unit as CompareRowDef['unit'],
    });
  }

  return { headings, rows };
}

export function readCompareRows(path: string): { headings: Heading[]; rows: CompareRowDef[] } {
  return parseCompareRows(parseYaml(readFileSync(path, 'utf8')));
}
