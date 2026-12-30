import { plain } from '../trackers/pr-body.ts';
import type { Outcome } from '../timeline/timeline.ts';
import type { Evidence, PageRead } from './report.ts';

export interface CardState {
  outcome: Outcome;
  done_on: string | null;
  what_happened: string | null;
}

export type EvidenceCheckShown = true | 'blocked' | 'timeout' | 'unchecked';

export interface RunSummary {
  runDate: string;
  rows: { id: string; title: string; result: 'proposed' | 'checked' | 'refused' | 'failed'; note?: string }[];
  proposals: { id: string; title: string; before: CardState; after: CardState; evidence: (Evidence & { check: EvidenceCheckShown })[] }[];
  failedPages: { id: string; page: PageRead }[];
  strays: string[];
  checks: string[];
}

/**
 * Most characters one run's section may use. GitHub rejects a body over 65,536 characters, and
 * `fitBody` keeps the whole body under 60,000 by dropping the oldest runs, so one run stays below that.
 */
export const BODY_BUDGET = 55_000;

const FLAG: Record<Exclude<EvidenceCheckShown, true>, string> = {
  blocked: ' **Could not check: the site refuses automated requests. Open it yourself.**',
  timeout: ' **Not checked: the site did not answer in time. Open it yourself.**',
  unchecked: ' **Not checked: the run reached its page limit. Open it yourself.**',
};

const RESULT: Record<RunSummary['rows'][number]['result'], string> = {
  proposed: 'change proposed',
  checked: 'checked, nothing new',
  refused: 'change refused, check recorded',
  failed: 'not checked',
};

// Report addresses are parsed URLs of at most 600 characters, already percent-encoded; render the exact
// destination as an autolink (never cut, never entity-escaped).
const link = (u: string): string => `<${u.replace(/[<>\s]/g, (c) => encodeURIComponent(c))}>`;
// When only some evidence links fit, the ones a person still has to open come first.
const uncheckedFirst = <T extends { check: EvidenceCheckShown }>(ev: T[]): T[] => [...ev.filter((e) => e.check !== true), ...ev.filter((e) => e.check === true)];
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
      for (const e of uncheckedFirst(p.evidence).slice(0, d.links)) {
        const flag = e.check === true ? '' : FLAG[e.check];
        out.push(`- Evidence: ${link(e.url)}, ${plain(e.title, 160)} (${plain(e.publisher, 100)}${e.date ? `, ${plain(e.date, 12)}` : ''}), ${plain(e.where, 120)}.${flag}`);
        if (d.quote > 0) out.push(`  > ${plain(e.quote, d.quote)}`);
      }
      if (p.evidence.length > d.links) {
        const hiddenUnchecked = uncheckedFirst(p.evidence).slice(d.links).some((e) => e.check !== true);
        out.push(`- ${p.evidence.length - d.links} more evidence link(s): see the diff.${hiddenUnchecked ? ' **Some of them were not checked. Open them yourself.**' : ''}`);
      }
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
export function sectionVariants(r: RunSummary): string[] {
  const out = LEVELS.map((d, i) => render(r, d, i > 0));
  // Last resort: every proposed change by name with its first evidence link, a short warning when any of
  // its evidence was not checked, and the checks. Bounded by the number of cards and the address cap.
  out.push([
    `<!-- week ${r.runDate} -->`, `## Run of ${r.runDate}`, '',
    '_This section was shortened to fit GitHub\'s limit. The full text and every citation are in the diff of `registry/act170-timeline.yaml`._', '',
    '### Proposed changes (check these first)', '',
    ...r.proposals.map((p) => {
      const shown = uncheckedFirst(p.evidence)[0];
      const first = shown ? `, ${link(shown.url)}` : '';
      const warn = p.evidence.some((e) => e.check !== true) ? ' (some evidence not checked, open it yourself)' : '';
      return `- ${plain(p.title, 120)} (\`${plain(p.id, 60)}\`): ${p.before.outcome} → ${p.after.outcome}${first}${warn}`;
    }),
    '', '### Checks run', '', ...r.checks.map((c) => `- ${plain(c, 200)}`), '', '<!-- /week -->',
  ].join('\n'));
  return out;
}

/** One run's section of the PR body, as detailed as fits in BODY_BUDGET. Proposed changes come first. */
export function renderRun(r: RunSummary): string {
  const all = sectionVariants(r);
  return all.find((s) => s.length <= BODY_BUDGET) ?? all[all.length - 1]!;
}

/** Under GitHub's own limit of 65,536 characters, with room to spare. */
export const BODY_LIMIT = 60_000;

const WEEK = /^<!-- week (\d{4}-\d{2}-\d{2}) -->\n[\s\S]*?^<!-- \/week -->/gm;
const sameDay = (date: string) => new RegExp(`^<!-- week ${date} -->\\n[\\s\\S]*?^<!-- /week -->`, 'm');

/**
 * Puts `section` into the body without cutting anything: a section for the same date is replaced in place;
 * a new date goes above the older runs, below any text before the first run. Text outside run sections is
 * kept exactly.
 */
function place(existing: string, runDate: string, section: string): string {
  if (existing.trim() === '') return section;
  const same = sameDay(runDate).exec(existing);
  if (same) return existing.slice(0, same.index) + section + existing.slice(same.index + same[0].length);
  const first = existing.search(/^<!-- week \d{4}-\d{2}-\d{2} -->/m);
  return first === -1 ? `${existing.trimEnd()}\n\n${section}` : `${existing.slice(0, first)}${section}\n\n${existing.slice(first)}`;
}

/** Folds an earlier run on the same day into the new section, in whole lines, so the section fits BODY_BUDGET. */
function withSameDay(existing: string, runDate: string, section: string): string {
  const found = sameDay(runDate).exec(existing);
  if (!found) return section;
  const inner = found[0]
    .replace(/^<!-- week \d{4}-\d{2}-\d{2} -->\n/, '')
    .replace(/^## Run of .*\n/, '')
    .replace(/\n?<!-- \/week -->$/, '')
    .trim();
  const close = '\n<!-- /week -->';
  const open = section.endsWith(close) ? section.slice(0, -close.length) : section;
  const heading = '\n\n### Earlier run on the same day\n\n';
  const note = '\n\n_Earlier run shortened to fit GitHub\'s limit; its full changes are in this branch\'s commit history._';
  // When no line fits, the note alone still says an earlier run happened.
  const room = BODY_BUDGET - open.length - heading.length - close.length;
  let kept = inner;
  if (kept.length > room) {
    kept = '';
    for (const line of inner.split('\n')) {
      const next = kept === '' ? line : `${kept}\n${line}`;
      if (next.length + note.length > room) break;
      kept = next;
    }
    kept = `${kept}${note}`.trim();
  }
  return `${open}${heading}${kept}${close}`;
}

/**
 * Puts a run's section into the PR body, newest first, keeping an earlier run on the same day inside the
 * new section (its changes can still be in the diff). Cuts nothing; `fitBody` handles the size limit.
 */
export function mergeRuns(existing: string, runDate: string, section: string): string {
  return place(existing, runDate, withSameDay(existing, runDate, section));
}

/**
 * The whole PR body with this run in it, under BODY_LIMIT, or null when that cannot be done. To make room it
 * uses a shorter version of this run and drops whole older runs (oldest first; they stay in the branch's
 * history). It never cuts this run or any text outside the run sections.
 */
export function fitBody(existing: string, r: RunSummary): string | null {
  for (const section of sectionVariants(r)) {
    if (section.length > BODY_BUDGET) continue;
    let body = mergeRuns(existing, r.runDate, section);
    for (;;) {
      if (body.length <= BODY_LIMIT) return body;
      const older = [...body.matchAll(WEEK)].filter((m) => m[1] !== r.runDate);
      const oldest = older[older.length - 1];
      if (!oldest) break;
      const before = body.slice(0, oldest.index);
      const after = body.slice(oldest.index + oldest[0].length);
      // Only the newlines touching the removed run are tidied; everything else stays exactly as it was.
      const left = before.replace(/\n+$/, '');
      const right = after.replace(/^\n+/, '');
      body = left === '' ? right : right === '' ? `${left}\n` : `${left}\n\n${right}`;
    }
  }
  return null;
}
