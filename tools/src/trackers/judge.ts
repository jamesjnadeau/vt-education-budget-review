import type { WeeklyChange, WeeklyReport } from './report.ts';
import { PLACEHOLDER, SECTION_NAMES, checkTrackerFile, splitFrontmatter, type SectionName } from './tracker.ts';
import { normalizeUrl, urlsAddedBy } from './urls.ts';

export type Verdict =
  | { group: number; status: 'unchanged' }
  | { group: number; status: 'changed'; text: string; changes: WeeklyChange[]; unchecked: string[] }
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
  /** `'blocked'`: the site refused an automated request, so the link could not be checked. */
  fetchOk: (url: string) => Promise<boolean | 'blocked'>;
}): Promise<Verdict> {
  const { group, before, after, report, runDate, fetchOk } = input;
  const restored = (...reasons: string[]): Verdict => ({ group, status: 'restored', reasons });
  if (before === after) return { group, status: 'unchanged' };

  const id = String(group);
  const a = checkTrackerFile(id, after);
  if (!a.ok) return restored(`The edited file fails the tracker checks: ${a.error}`);
  const b = checkTrackerFile(id, before);
  if (!b.ok) return restored(`The starting file fails the tracker checks: ${b.error}`);

  // Nothing but last_updated may change in the frontmatter (no comments, no extra lines).
  const frontmatterOf = (text: string): string =>
    splitFrontmatter(text).frontmatter.split('\n').filter((l) => !/^last_updated:\s*\d{4}-\d{2}-\d{2}\s*$/.test(l)).join('\n').trim();
  if (frontmatterOf(before) !== frontmatterOf(after)) return restored('The frontmatter changed. Only last_updated may change, and the job sets it.');

  const changed = SECTION_NAMES.filter((s) => collapse(a.parsed.sections[s]) !== collapse(b.parsed.sections[s]));
  if (changed.length === 0) return { group, status: 'unchanged' };
  if (!report) return restored(`${changed.join(', ')} changed but there is no report.`);

  // Each changed section needs its own report entry, with evidence, and every address it adds must be
  // in that entry's evidence and answer. Evidence given for another section does not back this one.
  const reasons: string[] = [];
  const kept: WeeklyChange[] = [];
  const unchecked: string[] = [];
  for (const s of changed) {
    const entries = report.changes.filter((c) => c.section === s);
    if (entries.length === 0) {
      reasons.push(`${s} changed but the report has no entry for it.`);
      continue;
    }
    const evidence = new Set(entries.flatMap((c) => c.evidence.filter((u) => /^https?:\/\//i.test(u)).map(normalizeUrl)));
    if (evidence.size === 0) {
      reasons.push(`${s} changed but its report entry names no evidence page.`);
      continue;
    }
    for (const url of urlsAddedBy(b.parsed.sections[s], a.parsed.sections[s])) {
      if (!evidence.has(url)) reasons.push(`${s} adds ${url}, which is not in that entry's evidence.`);
      else {
        const answer = await fetchOk(url);
        if (answer === 'blocked') unchecked.push(url);
        else if (!answer) reasons.push(`${s} adds ${url}, which did not answer.`);
      }
    }
    // The kind comes from the text, not from the report: it decides what the reviewer is told to check first.
    kept.push({ ...entries[0]!, kind: kindOf(b.parsed.sections[s], a.parsed.sections[s]), evidence: [...new Set(entries.flatMap((c) => c.evidence))] });
  }
  if (reasons.length > 0) return restored(...reasons);

  return { group, status: 'changed', text: withLastUpdated(after, runDate), changes: kept, unchecked };
}

/** add: it was empty and now has text, or the old text is still all there. remove: now empty. Anything else replaces. */
export function kindOf(before: string, after: string): WeeklyChange['kind'] {
  const was = collapse(before);
  const now = collapse(after);
  if (now === '' || now === PLACEHOLDER) return 'remove';
  if (was === '' || was === PLACEHOLDER || now.includes(was)) return 'add';
  return 'replace';
}
