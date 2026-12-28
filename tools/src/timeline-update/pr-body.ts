import { mergeBody, plain } from '../trackers/pr-body.ts';
import type { Outcome } from '../timeline/timeline.ts';
import type { Evidence, PageRead } from './report.ts';

export { mergeBody };

export interface CardState {
  outcome: Outcome;
  done_on: string | null;
  what_happened: string | null;
}

export interface RunSummary {
  runDate: string;
  rows: { id: string; title: string; result: 'proposed' | 'checked' | 'refused' | 'failed'; note?: string }[];
  proposals: { id: string; title: string; before: CardState; after: CardState; evidence: (Evidence & { check: true | 'blocked' })[] }[];
  failedPages: { id: string; page: PageRead }[];
  strays: string[];
  checks: string[];
}

const RESULT: Record<RunSummary['rows'][number]['result'], string> = {
  proposed: 'change proposed',
  checked: 'checked, nothing new',
  refused: 'change refused, check recorded',
  failed: 'not checked',
};

const link = (u: string): string => `<${plain(u, 300).replace(/&amp;/g, '&')}>`;
const state = (s: CardState): string => `\`${s.outcome}\`${s.done_on ? ` (done ${plain(s.done_on, 12)})` : ''}`;

/** One run's section of the PR body. Proposed changes come first: they are what the reviewer must check. */
export function renderRun(r: RunSummary): string {
  const out: string[] = [`<!-- week ${r.runDate} -->`, `## Run of ${r.runDate}`, ''];
  out.push(
    'Each card below was checked against public sources by a subagent. Before merging, open every evidence link and',
    'confirm the quote says what the new text says. Finding nothing is never proof that a deadline was missed.',
    '',
  );
  if (r.proposals.length > 0) {
    out.push('### Proposed changes (check these first)', '');
    for (const p of r.proposals) {
      out.push(`#### ${plain(p.title, 160)} (\`${plain(p.id, 60)}\`): ${p.before.outcome} → ${p.after.outcome}`, '');
      out.push(`- **Before:** ${state(p.before)} ${plain(p.before.what_happened ?? '(no text)', 900)}`);
      out.push(`- **After:** ${state(p.after)} ${plain(p.after.what_happened ?? '(no text)', 900)}`);
      for (const e of p.evidence) {
        const flag = e.check === 'blocked' ? ' **Could not check: the site refuses automated requests. Open it yourself.**' : '';
        out.push(`- Evidence: ${link(e.url)}, ${plain(e.title, 160)} (${plain(e.publisher, 100)}${e.date ? `, ${plain(e.date, 12)}` : ''}), ${plain(e.where, 120)}.${flag}`);
        out.push(`  > ${plain(e.quote, 400)}`);
      }
      out.push('');
    }
  }
  out.push('| Card | Result | Note |', '|---|---|---|');
  for (const row of r.rows) out.push(`| ${plain(row.title, 120)} (\`${plain(row.id, 60)}\`) | ${RESULT[row.result]} | ${plain(row.note ?? '', 300)} |`);
  out.push('');
  if (r.failedPages.length > 0) {
    out.push('### Pages that could not be read', '');
    for (const f of r.failedPages) out.push(`- \`${plain(f.id, 60)}\`: ${link(f.page.url)} (${f.page.status}${f.page.note ? `: ${plain(f.page.note, 200)}` : ''})`);
    out.push('');
  }
  if (r.strays.length > 0) out.push(`Files a subagent left in the clone were deleted: ${r.strays.map((s) => `\`${plain(s, 100)}\``).join(', ')}.`, '');
  out.push('### Checks run', '', ...r.checks.map((c) => `- ${plain(c, 200)}`), '', '<!-- /week -->');
  return out.join('\n');
}
