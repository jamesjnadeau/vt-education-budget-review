import { mergeBody, plain } from '../trackers/pr-body.ts';
import type { Outcome } from '../timeline/timeline.ts';
import type { Evidence, PageRead } from './report.ts';

export interface CardState {
  outcome: Outcome;
  done_on: string | null;
  what_happened: string | null;
}

export interface RunSummary {
  runDate: string;
  rows: { id: string; title: string; result: 'proposed' | 'checked' | 'refused' | 'failed'; note?: string }[];
  proposals: { id: string; title: string; before: CardState; after: CardState; evidence: (Evidence & { check: true | 'blocked' | 'unchecked' })[] }[];
  failedPages: { id: string; page: PageRead }[];
  strays: string[];
  checks: string[];
}

/**
 * Most characters one run's section may use. GitHub rejects a body over 65,536 characters, and
 * `mergeBody` keeps the whole body under 60,000 by dropping the oldest runs, so one run stays below that.
 */
export const BODY_BUDGET = 55_000;

const RESULT: Record<RunSummary['rows'][number]['result'], string> = {
  proposed: 'change proposed',
  checked: 'checked, nothing new',
  refused: 'change refused, check recorded',
  failed: 'not checked',
};

// Report addresses are parsed URLs of at most 600 characters, already percent-encoded; render the exact
// destination as an autolink (never cut, never entity-escaped).
const link = (u: string): string => `<${u.replace(/[<>\s]/g, (c) => encodeURIComponent(c))}>`;
const state = (s: CardState): string => `\`${s.outcome}\`${s.done_on ? ` (done ${plain(s.done_on, 12)})` : ''}`;

/** How much detail to keep. Each level is shorter; no level drops a proposed change or its first link. */
interface Detail { before: number; after: number; quote: number; links: number; note: number }
const LEVELS: Detail[] = [
  { before: 900, after: 900, quote: 400, links: 4, note: 300 },
  { before: 0, after: 900, quote: 200, links: 4, note: 200 },
  { before: 0, after: 300, quote: 120, links: 4, note: 100 },
  { before: 0, after: 200, quote: 0, links: 2, note: 60 },
  { before: 0, after: 120, quote: 0, links: 1, note: 0 },
];

function render(r: RunSummary, d: Detail, shortened: boolean): string {
  const out: string[] = [`<!-- week ${r.runDate} -->`, `## Run of ${r.runDate}`, ''];
  out.push(
    'Each card below was checked against public sources by a subagent. Before merging, open every evidence link and',
    'confirm the quote says what the new text says. Finding nothing is never proof that a deadline was missed.',
    '',
  );
  if (shortened) out.push('_This section was shortened to fit GitHub\'s limit. The full text and every citation are in the diff of `registry/act170-timeline.yaml`._', '');
  if (r.proposals.length > 0) {
    out.push('### Proposed changes (check these first)', '');
    for (const p of r.proposals) {
      out.push(`#### ${plain(p.title, 160)} (\`${plain(p.id, 60)}\`): ${p.before.outcome} → ${p.after.outcome}`, '');
      out.push(`- **Before:** ${state(p.before)}${d.before > 0 ? ` ${plain(p.before.what_happened ?? '(no text)', d.before)}` : ''}`);
      out.push(`- **After:** ${state(p.after)} ${plain(p.after.what_happened ?? '(no text)', d.after)}`);
      for (const e of p.evidence.slice(0, d.links)) {
        const flag =
          e.check === 'blocked' ? ' **Could not check: the site refuses automated requests. Open it yourself.**'
            : e.check === 'unchecked' ? ' **Not checked: the run reached its page limit. Open it yourself.**'
              : '';
        out.push(`- Evidence: ${link(e.url)}, ${plain(e.title, 160)} (${plain(e.publisher, 100)}${e.date ? `, ${plain(e.date, 12)}` : ''}), ${plain(e.where, 120)}.${flag}`);
        if (d.quote > 0) out.push(`  > ${plain(e.quote, d.quote)}`);
      }
      if (p.evidence.length > d.links) out.push(`- ${p.evidence.length - d.links} more evidence link(s): see the diff.`);
      out.push('');
    }
  }
  out.push('| Card | Result | Note |', '|---|---|---|');
  for (const row of r.rows) out.push(`| ${plain(row.title, 120)} (\`${plain(row.id, 60)}\`) | ${RESULT[row.result]} | ${d.note > 0 ? plain(row.note ?? '', d.note) : ''} |`);
  out.push('');
  if (r.failedPages.length > 0 && d.links > 1) {
    out.push('### Pages that could not be read', '');
    for (const f of r.failedPages.slice(0, 40)) out.push(`- \`${plain(f.id, 60)}\`: ${link(f.page.url)} (${f.page.status}${f.page.note ? `: ${plain(f.page.note, 200)}` : ''})`);
    out.push('');
  }
  if (r.strays.length > 0) out.push(`Files a subagent left in the clone were deleted: ${r.strays.slice(0, 20).map((s) => `\`${plain(s, 100)}\``).join(', ')}.`, '');
  out.push('### Checks run', '', ...r.checks.map((c) => `- ${plain(c, 200)}`), '', '<!-- /week -->');
  return out.join('\n');
}

/** Every version of a run's section, most detailed first; the last is the bare list of proposed changes. */
function variants(r: RunSummary): string[] {
  const out = LEVELS.map((d, i) => render(r, d, i > 0));
  // Last resort: every proposed change by name with its first evidence link, and the checks. Bounded by the
  // number of cards and the 600-character address cap.
  out.push([
    `<!-- week ${r.runDate} -->`, `## Run of ${r.runDate}`, '',
    '_This section was shortened to fit GitHub\'s limit. The full text and every citation are in the diff of `registry/act170-timeline.yaml`._', '',
    '### Proposed changes (check these first)', '',
    ...r.proposals.map((p) => `- ${plain(p.title, 120)} (\`${plain(p.id, 60)}\`): ${p.before.outcome} → ${p.after.outcome}${p.evidence[0] ? `, ${link(p.evidence[0].url)}` : ''}`),
    '', '### Checks run', '', ...r.checks.map((c) => `- ${plain(c, 200)}`), '', '<!-- /week -->',
  ].join('\n'));
  return out;
}

/** One run's section of the PR body, as detailed as fits in BODY_BUDGET. Proposed changes come first. */
export function renderRun(r: RunSummary): string {
  const all = variants(r);
  return all.find((s) => s.length <= BODY_BUDGET) ?? all[all.length - 1]!;
}

/** GitHub's own limit is 65,536 characters; `mergeBody` keeps the whole body at or under this. */
export const BODY_LIMIT = 60_000;

/**
 * The whole PR body with this run in it, complete and under BODY_LIMIT, or null when that cannot be done
 * (too much text outside the run sections). Never returns a body that cuts this run.
 */
export function fitBody(existing: string, r: RunSummary): string | null {
  for (const section of variants(r)) {
    if (section.length > BODY_BUDGET) continue;
    const merged = mergeRuns(existing, r.runDate, section);
    const core = section.slice(0, section.lastIndexOf('\n<!-- /week -->'));
    if (merged.length <= BODY_LIMIT && merged.includes(core) && /^<!-- \/week -->$/m.test(merged.slice(merged.indexOf(core)))) return merged;
  }
  return null;
}

const sameDay = (date: string) => new RegExp(`^<!-- week ${date} -->\\n[\\s\\S]*?^<!-- /week -->`, 'm');

/**
 * Puts a run's section into the PR body, newest first. A run on a day that already has a section keeps
 * the earlier run inside the new section, since its changes can still be in the diff.
 */
export function mergeRuns(existing: string, runDate: string, section: string): string {
  const found = sameDay(runDate).exec(existing);
  let combined = section;
  if (found) {
    const inner = found[0]
      .replace(/^<!-- week \d{4}-\d{2}-\d{2} -->\n/, '')
      .replace(/^## Run of .*\n/, '')
      .replace(/\n?<!-- \/week -->$/, '')
      .trim();
    const close = '\n<!-- /week -->';
    const open = section.endsWith(close) ? section.slice(0, -close.length) : section;
    const heading = '\n\n### Earlier run on the same day\n\n';
    const note = '\n\n_Earlier run shortened to fit GitHub\'s limit; its full changes are in this branch\'s commit history._';
    // Whole lines of the earlier run, as many as fit with the new section under the budget. When none fit,
    // the note alone still says an earlier run happened.
    const room = BODY_BUDGET - open.length - heading.length - close.length;
    let kept = inner;
    if (kept.length > room) {
      const lines = inner.split('\n');
      kept = '';
      for (const line of lines) {
        const next = kept === '' ? line : `${kept}\n${line}`;
        if (next.length + note.length > room) break;
        kept = next;
      }
      kept = `${kept}${note}`.trim();
    }
    combined = `${open}${heading}${kept}${close}`;
  }
  return mergeBody(existing, runDate, combined);
}
