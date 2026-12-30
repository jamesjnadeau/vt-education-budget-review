/**
 * Writes the job's edits into registry/act170-timeline.yaml as text, so the rest of the hand-made file
 * keeps its formatting (a YAML round trip would reflow every folded paragraph). Every edit is then proved
 * by parsing both versions: only the edited fields of the edited cards may differ, and the old sources
 * must be unchanged with the new ones added at the end.
 */
import { isDeepStrictEqual } from 'node:util';

import { parse as parseYaml } from 'yaml';

import type { Cite, Outcome, TimelineDoc, TimelineSource } from '../timeline/timeline.ts';
import type { Evidence } from './report.ts';

export interface CardChange {
  outcome: Outcome;
  done_on: string | null;
  what_happened: string;
  evidence: Cite[];
}

export interface PromiseEdit {
  id: string;
  checked_on: string;
  change?: CardChange;
}

export const NEW_SOURCE_NOTE = 'Added by the timeline update job. Not filed in intake/.';
const WRAP = 100;
const EDITABLE = ['outcome', 'done_on', 'what_happened', 'evidence'] as const;

const q = (s: string): string => JSON.stringify(s); // a JSON string is a valid YAML double-quoted scalar

function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line !== '' && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line === '' ? word : `${line} ${word}`;
  }
  if (line !== '') lines.push(line);
  return lines;
}

/**
 * One field of a card: its key line plus every following line indented deeper than the key. Blank lines
 * inside the field (between paragraphs) belong to it; blank lines after its last indented line do not.
 */
function replaceField(block: string, key: string, rendered: string): string {
  const re = new RegExp(`^    ${key}:.*\\n(?:(?: *\\n)*(?: {6,}\\S.*\\n))*`, 'm');
  if (!re.test(block)) throw new Error(`The card has no ${key} field to replace.`);
  return block.replace(re, () => `${rendered}\n`);
}

function renderChange(c: CardChange): Record<(typeof EDITABLE)[number], string> {
  const text = c.what_happened.replace(/\s+/g, ' ').trim();
  return {
    outcome: `    outcome: ${c.outcome}`,
    done_on: `    done_on: ${c.done_on === null ? 'null' : c.done_on}`,
    what_happened: `    what_happened: >-\n${wrap(text, WRAP - 6).map((l) => `      ${l}`).join('\n')}`,
    evidence:
      c.evidence.length === 0
        ? '    evidence: []'
        : `    evidence:\n${c.evidence.map((e) => `      - { source: ${e.source}${e.where ? `, where: ${q(e.where)}` : ''} }`).join('\n')}`,
  };
}

function renderSource(s: TimelineSource): string {
  return `  - { id: ${s.id}, title: ${q(s.title)}, publisher: ${q(s.publisher)}, url: ${q(s.url)}, date: ${s.date ?? 'null'}${s.note ? `, note: ${q(s.note)}` : ''} }`;
}

export function applyEdits(input: string, edits: PromiseEdit[], newSources: TimelineSource[]): string {
  // Work on LF text and give the file back in the line endings it came with.
  const crlf = input.includes('\r\n');
  const text = crlf ? input.replace(/\r\n/g, '\n') : input;
  const at = text.search(/^promises:\n/m);
  if (at === -1) throw new Error('The timeline file has no promises: list.');
  let head = text.slice(0, at);
  const blocks = text.slice(at).split(/(?=^  - id: )/m);

  for (const edit of edits) {
    const i = blocks.findIndex((b) => new RegExp(`^  - id: ${edit.id.replace(/[^a-z0-9-]/g, '')}\\n`).test(b));
    if (i === -1) throw new Error(`There is no card "${edit.id}" in the timeline file.`);
    let block = replaceField(blocks[i]!, 'checked_on', `    checked_on: ${edit.checked_on}`);
    if (edit.change) {
      const rendered = renderChange(edit.change);
      for (const key of EDITABLE) block = replaceField(block, key, rendered[key]);
    }
    blocks[i] = block;
  }
  if (newSources.length > 0) head = `${head.trimEnd()}\n${newSources.map(renderSource).join('\n')}\n`;
  const lf = head + blocks.join('');
  const out = crlf ? lf.replace(/\n/g, '\r\n') : lf;
  prove(input, out, edits, newSources);
  return out;
}

/** Throws unless `after`, as the UTF-8 bytes that will be written, differs from `before` in exactly the edited fields. */
function prove(before: string, after: string, edits: PromiseEdit[], newSources: TimelineSource[]): void {
  const a = parseYaml(before) as TimelineDoc;
  const b = parseYaml(Buffer.from(after, 'utf8').toString('utf8')) as TimelineDoc;
  const bad = (why: string): never => {
    throw new Error(`Writing the timeline edits went wrong, so nothing was written: ${why}.`);
  };
  if (!isDeepStrictEqual(b.sources, [...a.sources, ...newSources])) bad('the source list is not the old list plus the new sources');
  if (b.promises.length !== a.promises.length) bad('the number of cards changed');
  const byId = new Map(edits.map((e) => [e.id, e]));
  for (const [i, old] of a.promises.entries()) {
    const now = b.promises[i]!;
    const edit = byId.get(old.id);
    const expected = { ...old, ...(edit ? { checked_on: edit.checked_on } : {}), ...(edit?.change ? { ...edit.change, what_happened: edit.change.what_happened.replace(/\s+/g, ' ').trim() } : {}) };
    if (!isDeepStrictEqual(now, expected)) bad(`card "${old.id}" does not read back as intended`);
  }
}

/**
 * Same document address. The URL parser already lower-cases the scheme and host. The fragment is dropped
 * (it points inside the same document) and so is a trailing slash on the path; the query is kept exactly.
 */
const normalUrl = (u: string): string => {
  try {
    const x = new URL(u);
    return `${x.origin}${x.pathname.replace(/\/+$/, '')}${x.search}`;
  } catch {
    return u;
  }
};

/** The source id for an evidence page: an existing source at the same address, or a new one. */
export function sourceFor(doc: TimelineDoc, e: Evidence, addedThisRun: TimelineSource[]): { id: string; added: TimelineSource | null } {
  const all = [...doc.sources, ...addedThisRun];
  const same = all.find((s) => normalUrl(s.url) === normalUrl(e.url));
  if (same) return { id: same.id, added: null };
  const slug = e.publisher.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 3).join('-') || 'source';
  const base = `${slug}-${e.date ?? 'undated'}`;
  let id = base;
  for (let n = 2; all.some((s) => s.id === id); n += 1) id = `${base}-${n}`;
  return { id, added: { id, title: e.title, publisher: e.publisher, url: e.url, date: e.date, note: NEW_SOURCE_NOTE } };
}
