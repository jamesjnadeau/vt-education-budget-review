/**
 * The report a subagent writes for one card. Nothing in it is trusted: `finish` checks its shape here,
 * then checks each evidence page answers, then applies it and validates the whole timeline again.
 */

export type ProposedOutcome = 'done' | 'partly' | 'none-found' | 'dropped' | 'not-needed';

export interface Evidence {
  url: string;
  title: string;
  publisher: string;
  date: string | null;
  where: string;
  quote: string;
}

export interface ProposedChange {
  outcome: ProposedOutcome;
  done_on: string | null;
  what_happened: string;
  evidence: Evidence[];
}

export interface PageRead {
  url: string;
  status: 'ok' | 'failed' | 'blocked';
  note?: string;
}

export interface UpdateReport {
  id: string;
  change: ProposedChange | null;
  pages: PageRead[];
  problems: string[];
}

const OUTCOMES = new Set<ProposedOutcome>(['done', 'partly', 'none-found', 'dropped', 'not-needed']);
const DAY_OR_MONTH = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;
const MAX_TEXT = 700;
const MAX_EVIDENCE = 4;
const MAX_PAGES = 30;
/** "Missed" is never a status on the page, and finding nothing never proves a deadline was missed. */
const MISSED = /\bmiss(ed|es|ing)?\b/i;
/** Blame the sources cannot support; a person may still write it by hand when a cited source says so. */
const BLAME = /\bfail(ed|s|ing|ure)?\b|\bdid not meet\b|\bbroke (the|its) (law|promise)\b|\bignored\b/i;

type Result = { ok: true; report: UpdateReport } | { ok: false; reason: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Unpaired surrogate halves would change when written as UTF-8, so the proof would not hold. */
const wellFormed = (s: string): boolean => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);
const oneLine = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() !== '' && v.length <= max && wellFormed(v) && !/[\u0000-\u001f\u007f]/.test(v) ? v.trim() : null;

function httpsUrl(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 600) return null;
  try {
    const u = new URL(v);
    // The parsed form can be longer than the input (percent-encoding), so cap that too.
    return u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 600 ? u.href : null;
  } catch {
    return null;
  }
}

function parseEvidence(v: unknown, i: number): Evidence | string {
  if (!isObject(v)) return `evidence ${i + 1} is not an object`;
  const url = httpsUrl(v.url);
  if (!url) return `evidence ${i + 1} needs an https url`;
  const title = oneLine(v.title, 200);
  const publisher = oneLine(v.publisher, 120);
  const where = oneLine(v.where, 160);
  if (!title || !publisher || !where) return `evidence ${i + 1} needs a title, publisher and where (each one short line)`;
  const quote = typeof v.quote === 'string' ? v.quote.replace(/\s+/g, ' ').trim() : '';
  if (quote.length < 15 || quote.length > 400) return `evidence ${i + 1} needs a quote of 15 to 400 characters copied from the page`;
  if (!wellFormed(quote)) return `evidence ${i + 1} quote has a broken character`;
  const date = v.date === null || v.date === undefined ? null : typeof v.date === 'string' && DAY_OR_MONTH.test(v.date) ? v.date : undefined;
  if (date === undefined) return `evidence ${i + 1} date must be YYYY-MM-DD, YYYY-MM or null`;
  return { url, title, publisher, date, where, quote };
}

function parseChange(v: unknown): ProposedChange | string {
  if (!isObject(v)) return 'change must be an object';
  const outcome = v.outcome as ProposedOutcome;
  if (typeof v.outcome !== 'string' || !OUTCOMES.has(outcome)) return `outcome "${typeof v.outcome === 'string' ? v.outcome.slice(0, 40) : typeof v.outcome}" is not one the page uses`;
  const doneOn = v.done_on ?? null;
  if (doneOn !== null && (typeof doneOn !== 'string' || (doneOn !== 'unknown' && !DAY_OR_MONTH.test(doneOn)))) {
    return 'done_on must be YYYY-MM-DD, YYYY-MM, "unknown" or null';
  }
  if (outcome === 'done' && doneOn === null) return 'done_on is required when the outcome is done (use "unknown" if no source gives a date)';
  if (outcome !== 'done' && doneOn !== null) return 'done_on must be null unless the outcome is done';
  const text = typeof v.what_happened === 'string' ? v.what_happened.replace(/\s+/g, ' ').trim() : '';
  if (text.length < 20) return 'what_happened needs at least one full sentence';
  if (text.length > MAX_TEXT) return `what_happened is over ${MAX_TEXT} characters`;
  if (MISSED.test(text)) return 'what_happened uses the word "missed"; the page never says a deadline was missed';
  if (BLAME.test(text)) return 'what_happened uses blame wording ("failed", "did not meet", "ignored"); say what the sources show instead';
  if (!wellFormed(text)) return 'what_happened has a broken character';
  if (!Array.isArray(v.evidence) || v.evidence.length === 0 || v.evidence.length > MAX_EVIDENCE) {
    return `a change needs 1 to ${MAX_EVIDENCE} evidence entries`;
  }
  const evidence: Evidence[] = [];
  for (const [i, e] of v.evidence.entries()) {
    const parsed = parseEvidence(e, i);
    if (typeof parsed === 'string') return parsed;
    evidence.push(parsed);
  }
  return { outcome, done_on: doneOn, what_happened: text, evidence };
}

export function parseReport(raw: unknown, runId: string, id: string): Result {
  const no = (reason: string): Result => ({ ok: false, reason });
  if (!isObject(raw)) return no('the report is not a JSON object');
  if (raw.run_id !== runId) return no(`the report's run id is not this run's (${runId})`);
  if (raw.id !== id) return no(`the report is for another card, not ${id}`);
  if (raw.result !== 'no-change' && raw.result !== 'change') return no('result must be "no-change" or "change"');

  if (!Array.isArray(raw.pages) || raw.pages.length === 0) return no('the report lists no page read');
  if (raw.pages.length > MAX_PAGES) return no(`the report lists more than ${MAX_PAGES} pages`);
  const pages: PageRead[] = [];
  for (const p of raw.pages) {
    if (!isObject(p)) return no('each page must be an object');
    const url = httpsUrl(p.url);
    if (!url) return no(`page "${typeof p.url === 'string' ? p.url.slice(0, 80) : typeof p.url}" is not an https address of at most 600 characters`);
    if (p.status !== 'ok' && p.status !== 'failed' && p.status !== 'blocked') return no('each page status must be ok, failed or blocked');
    const note = typeof p.note === 'string' ? p.note.slice(0, 300) : undefined;
    pages.push({ url, status: p.status, ...(note ? { note } : {}) });
  }
  if (!pages.some((p) => p.status === 'ok')) return no('no page was read successfully, so the card was not checked');

  let change: ProposedChange | null = null;
  if (raw.result === 'change') {
    const parsed = parseChange(raw.change);
    if (typeof parsed === 'string') return no(parsed);
    // Every evidence page must be one the report says it opened and read. A page that refused the subagent
    // (blocked), failed, or was never listed cannot back a change.
    for (const e of parsed.evidence) {
      const read = pages.filter((p) => p.url === e.url);
      if (read.length === 0 || read.some((p) => p.status !== 'ok')) return no(`evidence ${e.url} is not listed as read (status ok) in pages`);
    }
    change = parsed;
  } else if (raw.change !== undefined && raw.change !== null) {
    return no('a "no-change" report must not carry a change');
  }
  const problems = Array.isArray(raw.problems) ? raw.problems.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 400)).slice(0, 10) : [];
  return { ok: true, report: { id, change, pages, problems } };
}
