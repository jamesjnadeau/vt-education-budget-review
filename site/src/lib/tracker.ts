/**
 * Tracker files: one markdown file per merger-study group, four `##` sections.
 * See docs/trackers.md for the format and docs/superpowers/specs/2026-12-06-group-tracker-pages-design.md
 * for why it is checked this strictly. Pure functions only, so vitest can run them.
 */

export const SECTION_NAMES = ['People', 'Summary', 'Next Meeting', 'Log'] as const;
export type SectionName = (typeof SECTION_NAMES)[number];

/** What an uncollected section says. A Log may consist of exactly this line. */
export const PLACEHOLDER = 'Not yet collected.';

export interface LogEntry {
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** Link to the minutes, or null when none is posted. */
  minutesUrl: string | null;
  outcome: string;
}

export interface ParsedTracker {
  sections: Record<SectionName, string>;
  log: LogEntry[];
}

export class TrackerError extends Error {}

// CommonMark ATX heading: up to 3 spaces of indent, 1-6 hashes, then space/tab or end of line,
// optional closing hashes. These are the same lines the page's markdown renderer treats as headings.
const ATX_HEADING = /^ {0,3}(#{1,6})(?=[ \t]|$)(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
// A line of only === or --- under text makes that text a heading; the renderer would show a fifth section.
const SETEXT_UNDERLINE = /^ {0,3}(?:=+|-{2,})[ \t]*$/;
// Raw HTML, comments included. `<https://…>` and `<mailto:…>` autolinks are plain markdown and stay allowed.
const RAW_HTML = /<(?!(?:https?:\/\/|mailto:)[^\s>]*>)\/?[A-Za-z!?]/;
const LINK_TARGET = /\]\(\s*<?([^\s)>]+)/g;
const SAFE_SCHEME = /^(?:https?|mailto|tel):/i;
const ANY_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;
// Entries start at the left edge, so the page shows them as siblings, never nested.
const ENTRY_HEAD = /^[-*+] (?:\[(\d{4}-\d{2}-\d{2})\]\((\S+)\)|(\d{4}-\d{2}-\d{2})(?=\s))\s*(.*)$/;
const SEPARATED_OUTCOME = /^(?:—|–|-)\s+(\S.*)$/;

function isRealDate(iso: string): boolean {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function parseLog(text: string): LogEntry[] {
  if (text === PLACEHOLDER) return [];
  const entries: LogEntry[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    if (line.trim() === '') continue;
    const bad = (why: string) =>
      new TrackerError(`Log: ${why}: "${line}". Write entries as "- [YYYY-MM-DD](minutes link) — outcome", all on one line.`);
    const head = ENTRY_HEAD.exec(line);
    if (!head) throw bad('this line is not a log entry (each entry is one line that starts at the left edge, with no wrapped text or sub-items)');
    const date = (head[1] ?? head[3]) as string;
    const url = head[2] ?? null;
    const outcome = SEPARATED_OUTCOME.exec((head[4] ?? '').trim())?.[1];
    if (!isRealDate(date)) throw bad(`${date} is not a real date`);
    if (url !== null && !/^https?:\/\//.test(url)) throw bad(`the minutes link must start with http:// or https://`);
    if (!outcome) throw bad('the entry has no outcome after the date');
    const previous = entries[entries.length - 1];
    if (previous && date === previous.date) throw bad(`two entries have the same date, ${date}`);
    if (previous && date > previous.date)
      throw bad(`${date} comes after ${previous.date}, but the newest meeting goes first`);
    entries.push({ date, minutesUrl: url, outcome });
  }
  return entries;
}

/** Things the page would render differently from how the file reads, or must not render at all. */
function checkSafe(lines: string[]): void {
  lines.forEach((line, i) => {
    const where = `line ${i + 1} of the body`;
    if (RAW_HTML.test(line)) throw new TrackerError(`Raw HTML is not allowed (${where}): "${line.trim()}". Use plain markdown.`);
    if (SETEXT_UNDERLINE.test(line) && (lines[i - 1] ?? '').trim() !== '')
      throw new TrackerError(`A line of only = or - turns the line above it into a heading (${where}): "${lines[i - 1]!.trim()}". Remove it.`);
    for (const m of line.matchAll(LINK_TARGET)) {
      const target = m[1] as string;
      if (ANY_SCHEME.test(target) && !SAFE_SCHEME.test(target))
        throw new TrackerError(`A link may only go to http, https, mailto or tel (${where}): "${target}".`);
    }
  });
}

/** True for a date with no time of day, which is what a bare `2026-12-06` in frontmatter parses to. */
export function isPlainDate(d: Date): boolean {
  return !Number.isNaN(d.getTime()) && d.getTime() % 86_400_000 === 0;
}

/** Throws `TrackerError`, naming the section or line at fault, when the body is not a valid tracker. */
export function parseTracker(body: string): ParsedTracker {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  checkSafe(lines);
  const found: { name: string; lines: string[] }[] = [];
  const preamble: string[] = [];
  for (const line of lines) {
    const heading = ATX_HEADING.exec(line);
    if (heading && heading[1]!.length === 1)
      throw new TrackerError(`Found a single-# heading "${line.trim()}". Use ## for the four sections and ### inside them.`);
    if (heading && heading[1]!.length === 2) found.push({ name: heading[2] ?? '', lines: [] });
    else (found.length > 0 ? found[found.length - 1]!.lines : preamble).push(line);
  }

  if (preamble.some((l) => l.trim() !== '')) throw new TrackerError('There is text before the first ## heading.');

  const known = new Set<string>(SECTION_NAMES);
  const seen = new Set<string>();
  for (const { name } of found) {
    if (!known.has(name) || seen.has(name)) throw new TrackerError(`Unexpected section "## ${name}". The sections are: ${SECTION_NAMES.join(', ')}.`);
    seen.add(name);
  }
  for (const name of SECTION_NAMES) if (!seen.has(name)) throw new TrackerError(`Missing section "## ${name}".`);
  if (found.some(({ name }, i) => name !== SECTION_NAMES[i]))
    throw new TrackerError(`The sections must be in this order: ${SECTION_NAMES.join(', ')}. Found: ${found.map((f) => f.name).join(', ')}.`);

  const sections = {} as Record<SectionName, string>;
  for (const { name, lines: sectionLines } of found) {
    const text = sectionLines.join('\n').trim();
    if (text === '') throw new TrackerError(`Section "## ${name}" is empty. Write "${PLACEHOLDER}" if nothing is known yet.`);
    sections[name as SectionName] = text;
  }
  return { sections, log: parseLog(sections.Log) };
}

/**
 * Checks the set of tracker files against the published committees. `id` is the file name without `.md`;
 * `group` is the frontmatter value. Returns one message per problem; empty means fine.
 */
export function checkTrackerSet(entries: { id: string; group: number }[], committeeNumbers: number[]): string[] {
  const errors: string[] = [];
  const committees = new Set(committeeNumbers);
  for (const e of entries) {
    if (String(e.group) !== e.id)
      errors.push(`Tracker file "${e.id}.md" says group: ${e.group}. The number must match the file name.`);
    if (!committees.has(Number(e.id)))
      errors.push(`Tracker file "${e.id}.md" is for group ${e.id}, which is not a published committee, so it gets no tracker.`);
  }
  const have = new Set(entries.map((e) => Number(e.id)));
  for (const n of [...committees].sort((a, b) => a - b))
    if (!have.has(n)) errors.push(`No tracker file for group ${n}. Add site/src/content/trackers/${n}.md.`);
  return errors;
}
