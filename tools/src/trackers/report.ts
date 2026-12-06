import { SECTION_NAMES, type SectionName } from './tracker.ts';

/** What a subagent writes to `.trackers-weekly/reports/<n>.json`. Code never trusts it on its own. */
export interface WeeklyChange {
  section: SectionName;
  kind: 'add' | 'replace' | 'remove';
  description: string;
  quote: string;
  evidence: string[];
}

export interface WeeklyReport {
  run_id: string;
  group: number;
  changes: WeeklyChange[];
  new_links: { url: string; owner: string; districts: string[]; found_on: string }[];
  pages: { url: string; status: 'ok' | 'failed' | 'blocked'; note?: string }[];
  problems: string[];
}

type Parsed = { ok: true; report: WeeklyReport } | { ok: false; reason: string };

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');
const isText = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';

/** Checks the shape of a report, and that it belongs to this run and this group. */
export function parseReport(raw: unknown, runId: string, group: number): Parsed {
  const fail = (reason: string): Parsed => ({ ok: false, reason });
  if (!isObject(raw)) return fail('the report is not a JSON object');
  if (raw.run_id !== runId) return fail(`run_id is "${String(raw.run_id)}", not this run's "${runId}" (a report left from an earlier run?)`);
  if (raw.group !== group) return fail(`group is ${String(raw.group)}, not ${group}`);

  const lists = ['changes', 'new_links', 'pages', 'problems'] as const;
  for (const key of lists) if (!Array.isArray(raw[key])) return fail(`${key} must be a list`);

  for (const [i, c] of (raw.changes as unknown[]).entries()) {
    if (!isObject(c)) return fail(`changes[${i}] is not an object`);
    if (!SECTION_NAMES.includes(c.section as SectionName)) return fail(`changes[${i}].section "${String(c.section)}" is not one of ${SECTION_NAMES.join(', ')}`);
    if (c.kind !== 'add' && c.kind !== 'replace' && c.kind !== 'remove') return fail(`changes[${i}].kind must be add, replace or remove`);
    if (!isText(c.description)) return fail(`changes[${i}].description is empty`);
    if (!isText(c.quote)) return fail(`changes[${i}].quote is empty`);
    if (!isStrings(c.evidence)) return fail(`changes[${i}].evidence must be a list of URLs`);
  }
  for (const [i, l] of (raw.new_links as unknown[]).entries()) {
    if (!isObject(l) || !isText(l.url) || !isText(l.found_on) || !isStrings(l.districts) || typeof l.owner !== 'string') {
      return fail(`new_links[${i}] needs url, owner, districts and found_on`);
    }
  }
  for (const [i, p] of (raw.pages as unknown[]).entries()) {
    if (!isObject(p) || !isText(p.url) || !['ok', 'failed', 'blocked'].includes(p.status as string)) {
      return fail(`pages[${i}] needs a url and a status of ok, failed or blocked`);
    }
  }
  if (!isStrings(raw.problems)) return fail('problems must be a list of text');
  return { ok: true, report: raw as unknown as WeeklyReport };
}
