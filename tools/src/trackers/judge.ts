import type { WeeklyChange, WeeklyReport } from './report.ts';
import { SECTION_NAMES, checkTrackerFile, splitFrontmatter, type SectionName } from './tracker.ts';
import { normalizeUrl, urlsAddedBy } from './urls.ts';

export type Verdict =
  | { group: number; status: 'unchanged' }
  | { group: number; status: 'changed'; text: string; changes: WeeklyChange[] }
  | { group: number; status: 'restored'; reasons: string[] };

const collapse = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** The file with its `last_updated` line set to `date`. */
function withLastUpdated(text: string, date: string): string {
  return text.replace(/^last_updated:.*$/m, `last_updated: ${date}`);
}

/**
 * Decides, from the files and not from the report's say-so, whether a group's file changed and
 * whether the change is backed. A change only in `last_updated` or whitespace is "unchanged". A
 * changed file is accepted only if it passes every tracker check, each changed section has a report
 * entry, and every http(s) link it adds is in that report's evidence and answers `fetchOk`.
 */
export async function judgeGroup(input: {
  group: number;
  before: string;
  after: string;
  report: WeeklyReport | null;
  runDate: string;
  fetchOk: (url: string) => Promise<boolean>;
}): Promise<Verdict> {
  const { group, before, after, report, runDate, fetchOk } = input;
  const restored = (...reasons: string[]): Verdict => ({ group, status: 'restored', reasons });
  if (before === after) return { group, status: 'unchanged' };

  const id = String(group);
  const a = checkTrackerFile(id, after);
  if (!a.ok) return restored(`The edited file fails the tracker checks: ${a.error}`);
  const b = checkTrackerFile(id, before);
  if (!b.ok) return restored(`The starting file fails the tracker checks: ${b.error}`);

  const changed = SECTION_NAMES.filter((s) => collapse(a.parsed.sections[s]) !== collapse(b.parsed.sections[s]));
  if (changed.length === 0) return { group, status: 'unchanged' };
  if (!report) return restored(`${changed.join(', ')} changed but there is no report.`);

  const reasons: string[] = [];
  const reported = new Set<SectionName>(report.changes.map((c) => c.section));
  for (const s of changed) if (!reported.has(s)) reasons.push(`${s} changed but the report has no entry for it.`);

  const evidence = new Set(report.changes.flatMap((c) => c.evidence.map(normalizeUrl)));
  const added = urlsAddedBy(splitFrontmatter(before).body, splitFrontmatter(after).body);
  for (const url of added) {
    if (!evidence.has(url)) reasons.push(`The file adds ${url}, which is not in the report's evidence.`);
    else if (!(await fetchOk(url))) reasons.push(`The file adds ${url}, which did not answer.`);
  }
  if (reasons.length > 0) return restored(...reasons);

  return {
    group,
    status: 'changed',
    text: withLastUpdated(after, runDate),
    changes: report.changes.filter((c) => changed.includes(c.section)),
  };
}
