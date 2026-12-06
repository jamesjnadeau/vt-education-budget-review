import type { WeeklyChange } from './report.ts';

export interface WeekSummary {
  runDate: string;
  rows: { group: number; status: 'changed' | 'unchanged' | 'restored' | 'failed'; note?: string }[];
  changes: { group: number; change: WeeklyChange }[];
  failedPages: { group: number; url: string; status: string; note?: string }[];
  proposed: { group: number; url: string; owner: string }[];
  alreadyListed: number;
  notAdded: { url: string; reason: string }[];
  checks: string[];
}

const WEEK = /<!-- week (\d{4}-\d{2}-\d{2}) -->[\s\S]*?<!-- \/week -->/g;

function changeLine({ group, change }: { group: number; change: WeeklyChange }): string {
  const evidence = change.evidence.map((u) => `<${u}>`).join(', ') || 'none';
  return `- **Group ${group} · ${change.section}** (${change.kind}): ${change.description}\n  > ${change.quote}\n  Evidence: ${evidence}`;
}

/** One week's section of the PR body. */
export function renderWeek(w: WeekSummary): string {
  const out: string[] = [`<!-- week ${w.runDate} -->`, `## Week of ${w.runDate}`, ''];
  out.push('| Group | Result | Note |', '|---|---|---|');
  for (const r of w.rows) out.push(`| ${r.group} | ${r.status} | ${r.note ?? ''} |`);
  out.push('');

  const replacing = w.changes.filter((c) => c.change.kind !== 'add');
  const adding = w.changes.filter((c) => c.change.kind === 'add');
  if (replacing.length > 0) {
    out.push('### Replaces or removes existing text (check these first)', '', ...replacing.map(changeLine), '');
  }
  if (adding.length > 0) out.push('### Adds', '', ...adding.map(changeLine), '');
  if (w.failedPages.length > 0) {
    out.push('### Pages that could not be read', '');
    for (const p of w.failedPages) out.push(`- Group ${p.group}: <${p.url}> (${p.status}${p.note ? `: ${p.note}` : ''})`);
    out.push('');
  }
  if (w.proposed.length > 0 || w.alreadyListed > 0) {
    out.push('### Links proposed (unchecked)', '');
    for (const p of w.proposed) out.push(`- Group ${p.group}: <${p.url}> (${p.owner})`);
    if (w.alreadyListed > 0) out.push(`- ${w.alreadyListed} proposed link(s) were already listed and were skipped.`);
    out.push('');
  }
  if (w.notAdded.length > 0) {
    out.push('### Links not added', '');
    for (const n of w.notAdded) out.push(`- ${n.url}: ${n.reason}`);
    out.push('');
  }
  out.push('### Checks run', '', ...w.checks.map((c) => `- ${c}`), '', '<!-- /week -->');
  return out.join('\n');
}

/**
 * Puts `section` into the PR body. A section for the same date is replaced; a new date goes above
 * the older ones, below any text before the first week.
 */
export function mergeBody(existing: string | null, runDate: string, section: string): string {
  if (!existing || existing.trim() === '') return section;
  const same = [...existing.matchAll(WEEK)].find((m) => m[1] === runDate);
  if (same) return existing.slice(0, same.index) + section + existing.slice(same.index + same[0].length);
  const first = existing.search(/<!-- week \d{4}-\d{2}-\d{2} -->/);
  if (first === -1) return `${existing.trimEnd()}\n\n${section}`;
  return `${existing.slice(0, first)}${section}\n\n${existing.slice(first)}`;
}
