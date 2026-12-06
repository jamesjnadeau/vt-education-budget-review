/**
 * Tracker files: one markdown file per merger-study group, four `##` sections.
 * See docs/trackers.md for the format and docs/superpowers/specs/2026-12-06-group-tracker-pages-design.md
 * for why it is checked this strictly. Pure functions only, so vitest can run them.
 */

import { parse as parseYaml } from 'yaml';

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

/** A problem in a tracker file. `line` is the line of the file at fault, or null when no one line is. */
export class TrackerError extends Error {
  readonly line: number | null;
  constructor(message: string, line: number | null = null) {
    super(line === null ? message : `line ${line}: ${message}`);
    this.line = line;
  }
}

// CommonMark ATX heading: up to 3 spaces of indent, 1-6 hashes, then space/tab or end of line,
// optional closing hashes. These are the same lines the page's markdown renderer treats as headings.
const ATX_HEADING = /^ {0,3}(#{1,6})(?=[ \t]|$)(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
// A line of only === or --- under text makes that text a heading; the renderer would show a fifth section.
const SETEXT_UNDERLINE = /^ {0,3}(?:=+|-{2,})[ \t]*$/;
// Raw HTML, comments included. `<https://…>` and `<mailto:…>` autolinks are plain markdown and stay allowed.
const RAW_HTML = /<(?!(?:https?:\/\/|mailto:)[^\s>]*>)\/?[A-Za-z!?]/;
const LINK_TARGET = /\]\(\s*<?([^\s)>]+)/g;
// `[text][ref]` and `[ref]: target` hide the target from the inline check above.
const REFERENCE_LINK = /\]\s?\[/;
const LINK_DEFINITION = /^ {0,3}\[[^\]]+\]:/;
const BARE_WWW = /(?:^|[\s(])www\./i;
const IMAGE = /!\[/;
const ENTITY = /&(?:#\d+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/;
const HTTP_URL = /https?:\/\/[^\s<>)\]]+/gi;
// Control characters other than tab and newline, zero-width and bidirectional marks, the BOM and U+FFFD.
// eslint-disable-next-line no-control-regex
const ODD_CHARACTER = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ufffd]/;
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

function parseLog(sectionLines: string[], startLine: number): LogEntry[] {
  if (sectionLines.join('\n').trim() === PLACEHOLDER) return [];
  const entries: LogEntry[] = [];
  sectionLines.forEach((raw, i) => {
    const line = raw.trimEnd();
    if (line.trim() === '') return;
    const at = startLine + i;
    const bad = (why: string) =>
      new TrackerError(`Log: ${why}: "${line}". Write entries as "- [YYYY-MM-DD](minutes link) — outcome", all on one line.`, at);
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
  });
  return entries;
}

/** Things the page would render differently from how the file reads, or must not render at all. */
function checkSafe(lines: string[], firstLine: number): void {
  lines.forEach((line, i) => {
    const at = firstLine + i;
    if (RAW_HTML.test(line)) throw new TrackerError(`Raw HTML is not allowed: "${line.trim()}". Use plain markdown.`, at);
    if (ODD_CHARACTER.test(line))
      throw new TrackerError(`The line has an invisible, control or replacement character (a broken or hidden character): "${line.trim()}". Retype it.`, at);
    if (LINK_DEFINITION.test(line) || REFERENCE_LINK.test(line))
      throw new TrackerError(
        `Reference-style links and link definitions are not allowed (a link definition or [text][ref]): "${line.trim()}". Write the link inline, as [text](https://…).`,
        at,
      );
    if (IMAGE.test(line)) throw new TrackerError(`Images are not allowed: "${line.trim()}".`, at);
    if (BARE_WWW.test(line)) throw new TrackerError(`Write the full address (https://…), not a bare www. address: "${line.trim()}".`, at);
    for (const m of line.matchAll(HTTP_URL)) {
      const authority = /^https?:\/\/([^/?#]*)/i.exec(m[0])![1]!;
      if (authority.includes('@')) throw new TrackerError(`A web address may not carry a user name or password (credentials): "${m[0]}".`, at);
    }
    if (SETEXT_UNDERLINE.test(line) && (lines[i - 1] ?? '').trim() !== '')
      throw new TrackerError(`A line of only = or - turns the line above it ("${lines[i - 1]!.trim()}") into a heading. Remove it.`, at);
    for (const m of line.matchAll(LINK_TARGET)) {
      const target = m[1] as string;
      if (ENTITY.test(target) || target.includes('\\'))
        throw new TrackerError(`A link target may not contain an entity (&…;) or a backslash: \"${target}\".`, at);
      if (target.startsWith('//')) throw new TrackerError(`A link must start with http://, https://, mailto: or tel: (a protocol-relative link): \"${target}\".`, at);
      if (ANY_SCHEME.test(target) && !SAFE_SCHEME.test(target))
        throw new TrackerError(`A link may only go to http, https, mailto or tel: "${target}".`, at);
    }
  });
}

/** True for a date with no time of day, which is what a bare `2026-12-06` in frontmatter parses to. */
export function isPlainDate(d: Date): boolean {
  return !Number.isNaN(d.getTime()) && d.getTime() % 86_400_000 === 0;
}

/**
 * Splits a tracker file into its frontmatter text and body. `bodyFirstLine` is the line of the file
 * the body starts on, so errors from `parseTracker(body, bodyFirstLine)` match what an editor shows.
 */
export function splitFrontmatter(text: string): { frontmatter: string; body: string; bodyFirstLine: number } {
  const normalized = text.replace(/\r\n?/g, '\n');
  const m = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(normalized);
  if (!m) throw new TrackerError('The file must start with a frontmatter block between two --- lines.', 1);
  const body = m[2] as string;
  return {
    frontmatter: m[1] as string,
    body,
    bodyFirstLine: normalized.slice(0, normalized.length - body.length).split('\n').length,
  };
}

/**
 * Throws `TrackerError`, naming the line (counted from `firstLine`, the file line the body starts on)
 * and the problem, when the body is not a valid tracker.
 */
export function parseTracker(body: string, firstLine = 1): ParsedTracker {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  checkSafe(lines, firstLine);
  const found: { name: string; heading: number; lines: string[] }[] = [];
  let preambleAt: number | null = null;
  lines.forEach((line, i) => {
    const at = firstLine + i;
    const heading = ATX_HEADING.exec(line);
    if (heading && heading[1]!.length === 1)
      throw new TrackerError(`Found a single-# heading "${line.trim()}". Use ## for the four sections and ### inside them.`, at);
    if (heading && heading[1]!.length === 2) found.push({ name: heading[2] ?? '', heading: at, lines: [] });
    else if (found.length > 0) found[found.length - 1]!.lines.push(line);
    else if (line.trim() !== '' && preambleAt === null) preambleAt = at;
  });

  if (preambleAt !== null) throw new TrackerError('There is text before the first ## heading.', preambleAt);

  const known = new Set<string>(SECTION_NAMES);
  const seen = new Set<string>();
  for (const { name, heading } of found) {
    if (!known.has(name) || seen.has(name))
      throw new TrackerError(`Unexpected section "## ${name}". The sections are: ${SECTION_NAMES.join(', ')}.`, heading);
    seen.add(name);
  }
  for (const name of SECTION_NAMES) if (!seen.has(name)) throw new TrackerError(`Missing section "## ${name}".`);
  const misplaced = found.findIndex(({ name }, i) => name !== SECTION_NAMES[i]);
  if (misplaced !== -1)
    throw new TrackerError(
      `The sections must be in this order: ${SECTION_NAMES.join(', ')}. Found: ${found.map((f) => f.name).join(', ')}.`,
      found[misplaced]!.heading,
    );

  const sections = {} as Record<SectionName, string>;
  for (const { name, heading, lines: sectionLines } of found) {
    const text = sectionLines.join('\n').trim();
    if (text === '')
      throw new TrackerError(`Section "## ${name}" is empty. Write "${PLACEHOLDER}" if nothing is known yet.`, heading);
    sections[name as SectionName] = text;
  }
  const logSection = found[SECTION_NAMES.indexOf('Log')]!;
  return { sections, log: parseLog(logSection.lines, logSection.heading + 1) };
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

export type TrackerFileResult =
  | { ok: true; group: number; parsed: ParsedTracker; bodyFirstLine: number }
  | { ok: false; error: string };

/**
 * Every rule for one whole tracker file in one call: the frontmatter (exactly `group` and
 * `last_updated`, `group` equal to the file name, a plain date) and the body. `id` is the file
 * name without `.md`. The error is one line and carries the file line when one is at fault.
 */
export function checkTrackerFile(id: string, text: string): TrackerFileResult {
  try {
    const { frontmatter, body, bodyFirstLine } = splitFrontmatter(text);
    let data: unknown;
    try {
      data = parseYaml(frontmatter);
    } catch (e) {
      return { ok: false, error: `The frontmatter is not valid YAML: ${(e as Error).message.split('\n')[0]}` };
    }
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, error: 'The frontmatter must list group and last_updated.' };
    }
    const fields = data as Record<string, unknown>;
    for (const key of Object.keys(fields)) {
      if (key !== 'group' && key !== 'last_updated') {
        return { ok: false, error: `The frontmatter has a field "${key}". It may only have group and last_updated.` };
      }
    }
    const group = fields.group;
    if (!Number.isInteger(group) || (group as number) < 1) return { ok: false, error: 'The frontmatter group must be a whole number.' };
    if (String(group) !== id) {
      return { ok: false, error: `The file is named ${id}.md but says group: ${group as number}. The number must match the file name.` };
    }
    // `yaml` reads a bare date as a string. A timestamp or an empty value is not a plain date.
    const updated = fields.last_updated;
    if (typeof updated !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(updated) || !isPlainDate(new Date(updated))) {
      return { ok: false, error: 'The frontmatter last_updated must be a date like 2026-12-06.' };
    }
    return { ok: true, group: group as number, parsed: parseTracker(body, bodyFirstLine), bodyFirstLine };
  } catch (e) {
    if (e instanceof TrackerError) return { ok: false, error: e.message };
    throw e;
  }
}
