import type { WeeklyChange } from './report.ts';

export interface WeekSummary {
  runDate: string;
  rows: { group: number; status: 'changed' | 'unchanged' | 'restored' | 'failed'; note?: string }[];
  changes: { group: number; change: WeeklyChange }[];
  failedPages: { group: number; url: string; status: string; note?: string }[];
  proposed: { group: number; url: string; owner: string }[];
  alreadyListed: number;
  notAdded: { url: string; reason: string }[];
  /** Links in the new text whose sites refuse automated requests: open them by hand. */
  unchecked?: { group: number; url: string }[];
  checks: string[];
}

const WEEK = /^<!-- week (\d{4}-\d{2}-\d{2}) -->[\s\S]*?^<!-- \/week -->/gm;
/** GitHub rejects a pull request body over 65,536 characters; stay well under. */
const BODY_LIMIT = 60_000;

/**
 * Text from a page or a subagent, made safe to put in the body: one line, cut to `max`, with nothing
 * in it that markdown or GitHub would act on (HTML and comments, mentions, issue references, tables, code).
 */
export function plain(text: string, max = 300): string {
  const one = text.replace(/\s+/g, ' ').trim();
  const cut = one.length > max ? `${one.slice(0, max)}…` : one;
  const entities: Record<string, string> = {
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '|': '&#124;', '`': '&#96;', '@': '&#64;', '#': '&#35;', '[': '&#91;',
  };
  entities['!'] = '&#33;';
  return cut.replace(/!(?=\[)|[&<>|`@#[]/g, (c) => entities[c]!);
}

function changeLine({ group, change }: { group: number; change: WeeklyChange }): string {
  const evidence = change.evidence.slice(0, 4).map((u) => `<${plain(u, 200).replace(/&amp;/g, '&')}>`).join(', ') || 'none';
  return `- **Group ${group} · ${change.section}** (${change.kind}): ${plain(change.description)}\n  > ${plain(change.quote)}\n  Evidence: ${evidence}`;
}

/** One week's section of the PR body. */
export function renderWeek(w: WeekSummary): string {
  const out: string[] = [`<!-- week ${w.runDate} -->`, `## Week of ${w.runDate}`, ''];
  out.push('| Group | Result | Note |', '|---|---|---|');
  for (const r of w.rows) out.push(`| ${r.group} | ${r.status} | ${plain(r.note ?? '', 400)} |`);
  out.push('');

  // Replacements and removals are listed first and are never the ones dropped when the list is cut.
  const MAX_LISTED = 40;
  const ordered = [...w.changes.filter((c) => c.change.kind !== 'add'), ...w.changes.filter((c) => c.change.kind === 'add')];
  const listed = ordered.slice(0, MAX_LISTED);
  const replacing = listed.filter((c) => c.change.kind !== 'add');
  const adding = listed.filter((c) => c.change.kind === 'add');
  if (replacing.length > 0) {
    out.push('### Replaces or removes existing text (check these first)', '', ...replacing.map(changeLine), '');
  }
  if (adding.length > 0) out.push('### Adds', '', ...adding.map(changeLine), '');
  if (ordered.length > listed.length) out.push(`${ordered.length - listed.length} more change(s) are not listed here. Read the diff.`, '');
  if (w.failedPages.length > 0) {
    out.push('### Pages that could not be read', '');
    for (const p of w.failedPages) out.push(`- Group ${p.group}: <${p.url}> (${plain(p.status, 20)}${p.note ? `: ${plain(p.note)}` : ''})`);
    out.push('');
  }
  if (w.proposed.length > 0 || w.alreadyListed > 0) {
    out.push('### Links proposed (unchecked)', '');
    for (const p of w.proposed) out.push(`- Group ${p.group}: <${plain(p.url, 200)}> (${plain(p.owner, 120)})`);
    if (w.alreadyListed > 0) out.push(`- ${w.alreadyListed} proposed link(s) were already listed and were skipped.`);
    out.push('');
  }
  if (w.unchecked && w.unchecked.length > 0) {
    out.push('### Links the job could not check (the site refuses automated requests, so open them yourself)', '');
    for (const u of w.unchecked) out.push(`- Group ${u.group}: <${plain(u.url, 300).replace(/&amp;/g, '&')}>`);
    out.push('');
  }
  if (w.notAdded.length > 0) {
    out.push('### Links not added', '');
    for (const n of w.notAdded) out.push(`- ${plain(n.url, 200)}: ${plain(n.reason)}`);
    out.push('');
  }
  out.push('### Checks run', '', ...w.checks.map((c) => `- ${plain(c, 200)}`), '', '<!-- /week -->');
  return out.join('\n');
}

/**
 * Puts `section` into the PR body. A section for the same date is replaced; a new date goes above
 * the older ones, below any text before the first week. When the body would be too long for GitHub,
 * the oldest weeks are dropped (they stay in the branch's history).
 */
export function mergeBody(existing: string | null, runDate: string, section: string): string {
  if (!existing || existing.trim() === '') return section;
  const same = [...existing.matchAll(WEEK)].find((m) => m[1] === runDate);
  let body: string;
  if (same) body = existing.slice(0, same.index) + section + existing.slice(same.index + same[0].length);
  else {
    const first = existing.search(/^<!-- week \d{4}-\d{2}-\d{2} -->/m);
    body = first === -1 ? `${existing.trimEnd()}\n\n${section}` : `${existing.slice(0, first)}${section}\n\n${existing.slice(first)}`;
  }
  for (;;) {
    if (body.length <= BODY_LIMIT) return body;
    const weeks = [...body.matchAll(WEEK)];
    const oldest = weeks[weeks.length - 1];
    if (!oldest || weeks.length <= 1) return body.slice(0, BODY_LIMIT);
    body = `${body.slice(0, oldest.index).trimEnd()}\n${body.slice(oldest.index + oldest[0].length)}`.trimEnd();
  }
}
