import { parseDocument, stringify, isSeq, type YAMLMap, type YAMLSeq, type Document } from 'yaml';

import { isPublicHostname, normalizeUrl } from './urls.ts';

export interface LinkProposal {
  group: number;
  url: string;
  owner: string;
  districts: string[];
  found_on: string;
}

export interface AddLinksResult {
  text: string;
  added: LinkProposal[];
  alreadyListed: LinkProposal[];
  notAdded: { proposal: LinkProposal; reason: string }[];
}

export interface AddLinksContext {
  runDate: string;
  publishedGroups: readonly number[];
  /** Where the weekly job's playbook lives; the `weekly-tracker-job` document points at it. */
  documentUrl: string;
}

export const JOB_DOCUMENT_ID = 'weekly-tracker-job';

const scalar = (value: string): string => stringify(value, { lineWidth: 0 }).trimEnd();

/** The text of a block at `indent` spaces, one line per entry, each ending in a newline. */
const block = (indent: number, lines: string[]): string => lines.map((l) => `${' '.repeat(indent)}${l}\n`).join('');

function siteLines(p: LinkProposal, ctx: AddLinksContext): string[] {
  return [
    `- url: ${scalar(p.url)}`,
    `  owner: ${scalar(p.owner)}`,
    '  districts:',
    ...p.districts.map((d) => `    - ${scalar(d)}`),
    `  listed_by: ${JOB_DOCUMENT_ID}`,
    '  verified: false',
    `  note: ${scalar(`Found on ${p.found_on} by the weekly tracker job, ${ctx.runDate}.`)}`,
  ];
}

function documentLines(ctx: AddLinksContext): string[] {
  return [
    `- id: ${JOB_DOCUMENT_ID}`,
    '  publisher: Vermont School Budgets (automated job)',
    '  title: Weekly group tracker job',
    `  url: ${scalar(ctx.documentUrl)}`,
    `  published_date: ${ctx.runDate}`,
    `  retrieved_date: ${ctx.runDate}`,
    `  retrieved_by: ${scalar('automated by the weekly tracker job (Claude Haiku); not read by a person')}`,
  ];
}

/** The column of the `-` that starts a sequence's first item. */
function itemIndent(text: string, seq: YAMLSeq): number {
  const first = seq.items[0] as { range?: [number, number, number] } | undefined;
  if (!first?.range) return 2;
  const lineStart = text.lastIndexOf('\n', first.range[0] - 1) + 1;
  // range[0] is the item's content; the `-` sits two columns before it on a block sequence line.
  return Math.max(0, first.range[0] - lineStart - 2);
}

/** Inserts `lines` (a block, already indented) after the last item of `seq`. */
function appendToSeq(text: string, seq: YAMLSeq, lines: string[]): string {
  const last = seq.items[seq.items.length - 1] as { range?: [number, number, number] };
  const at = last.range![1];
  const prefix = at > 0 && text[at - 1] !== '\n' ? '\n' : '';
  return text.slice(0, at) + prefix + block(itemIndent(text, seq), lines) + text.slice(at);
}

const groupNode = (doc: Document, group: number): YAMLMap | undefined =>
  (doc.get('groups', true) as YAMLSeq).items.find((g) => (g as YAMLMap).get('group') === group) as YAMLMap | undefined;

function listedForGroup(doc: Document, group: number, url: string): boolean {
  const sites = groupNode(doc, group)?.get('sites', true);
  if (!isSeq(sites)) return false;
  const key = normalizeUrl(url);
  return sites.items.some((s) => normalizeUrl(String((s as YAMLMap).get('url') ?? '')) === key);
}

function validate(p: LinkProposal, ctx: AddLinksContext): string | null {
  if (!ctx.publishedGroups.includes(p.group)) return `Group ${p.group} is not a published committee.`;
  if (!/^https?:\/\//i.test(p.url.trim())) return `${p.url} is not an http(s) link.`;
  if (p.owner.trim() === '') return 'It does not say whose site it is (owner).';
  if (p.districts.length === 0 || p.districts.some((d) => d.trim() === '')) return 'It does not name the districts it is for.';
  return null;
}

/**
 * Adds proposed links to `registry/group-sources.yaml` by inserting text, never by writing the whole
 * document back, so an unchanged file stays byte-identical and no existing entry is touched. A link
 * already listed for its group (compared with `normalizeUrl`, verified or not) is reported, not added.
 * New sites are `verified: false`, listed by the `weekly-tracker-job` document, which is created the
 * first time it is needed.
 */
export function addLinks(yamlText: string, proposals: LinkProposal[], ctx: AddLinksContext): AddLinksResult {
  let text = yamlText;
  const result: AddLinksResult = { text, added: [], alreadyListed: [], notAdded: [] };

  for (const p of proposals) {
    const problem = validate(p, ctx);
    if (problem) {
      result.notAdded.push({ proposal: p, reason: problem });
      continue;
    }
    let doc = parseDocument(text);
    if (listedForGroup(doc, p.group, p.url)) {
      result.alreadyListed.push(p);
      continue;
    }

    const group = groupNode(doc, p.group);
    const sites = group?.get('sites', true);
    if (group && isSeq(sites) && sites.items.length > 0) {
      text = appendToSeq(text, sites, siteLines(p, ctx));
    } else if (group && isSeq(sites)) {
      // `sites: []`: replace the empty flow list with a block list.
      const [from, to] = sites.range!;
      const lineStart = text.lastIndexOf('\n', from) + 1;
      const keyIndent = text.slice(lineStart).match(/^ */)![0].length;
      text = `${text.slice(0, from).trimEnd()}\n${block(keyIndent + 2, siteLines(p, ctx))}${text.slice(to).replace(/^[ \t]*\n/, '')}`;
    } else {
      const groups = doc.get('groups', true) as YAMLSeq;
      text = appendToSeq(text, groups, [`- group: ${p.group}`, '  sites:', ...siteLines(p, ctx).map((l) => `    ${l}`)]);
    }

    doc = parseDocument(text);
    const documents = doc.get('documents', true) as YAMLSeq;
    const hasJob = documents.items.some((d) => (d as YAMLMap).get('id') === JOB_DOCUMENT_ID);
    if (!hasJob) text = appendToSeq(text, documents, documentLines(ctx));
    result.added.push(p);
  }

  result.text = text;
  return result;
}

/** Most links one group may propose in a week. */
export const MAX_LINKS_PER_GROUP = 5;

const SINGLE_LINE = /^[^\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ufffd]*$/;

function badAddress(value: string): string | null {
  if (value.length > 500) return 'is too long';
  if (!/^https?:\/\//.test(value)) return 'must start with http:// or https:// in lower case';
  if (/[\s\u0000-\u001f\u007f]/.test(value)) return 'has a space or control character';
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return 'is not a web address';
  }
  if (u.username || u.password) return 'carries a user name or password';
  if (!isPublicHostname(u.hostname)) return 'is not a public web address';
  return null;
}

/**
 * Splits proposals into those safe to write into the registry and those refused, with the reason. A
 * subagent chose these from a web page nobody has read, so every field is checked before it goes into
 * a file that is validated, built and shown on the site.
 */
export function screenProposals(proposals: readonly LinkProposal[]): {
  accepted: LinkProposal[];
  rejected: { proposal: LinkProposal; reason: string }[];
} {
  const accepted: LinkProposal[] = [];
  const rejected: { proposal: LinkProposal; reason: string }[] = [];
  const perGroup = new Map<number, number>();
  for (const proposal of proposals) {
    const reject = (reason: string): void => void rejected.push({ proposal, reason });
    const urlProblem = badAddress(proposal.url);
    const foundProblem = badAddress(proposal.found_on);
    if (urlProblem) reject(`the address ${urlProblem}`);
    else if (foundProblem) reject(`found_on ${foundProblem}`);
    else if (proposal.owner.length > 200 || !SINGLE_LINE.test(proposal.owner)) reject('the owner is too long or has a line break or hidden character');
    else if (proposal.districts.length === 0 || proposal.districts.length > 10) reject('it needs between 1 and 10 districts');
    else if (proposal.districts.some((d) => d.trim() === '' || d.length > 200 || !SINGLE_LINE.test(d))) reject('a district name is empty, too long, or has a line break or hidden character');
    else if ((perGroup.get(proposal.group) ?? 0) >= MAX_LINKS_PER_GROUP) reject(`group ${proposal.group} already proposed ${MAX_LINKS_PER_GROUP} links this week`);
    else {
      perGroup.set(proposal.group, (perGroup.get(proposal.group) ?? 0) + 1);
      accepted.push(proposal);
    }
  }
  return { accepted, rejected };
}
