import { effectiveDue, lastDay, type TimelineDoc } from '../timeline/timeline.ts';
import type { Finding } from './rules.ts';

/** Cross-reference and freshness rules the timeline JSON schema cannot express. */
export function checkTimeline(data: unknown, file: string, today: string): Finding[] {
  const doc = (data ?? {}) as Partial<TimelineDoc>;
  const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
  const findings: Finding[] = [];
  const add = (severity: Finding['severity'], rule: string, message: string): void => {
    findings.push({ severity, file, rule, message });
  };

  const sources = list<TimelineDoc['sources'][number] | null>(doc.sources);
  const promises = list<TimelineDoc['promises'][number] | null>(doc.promises);
  const sourceIds = new Set<string>();
  const promiseIds = new Set<string>();

  for (const source of sources) {
    if (!source || typeof source.id !== 'string') continue;
    if (sourceIds.has(source.id)) {
      add('error', 'timeline-duplicate-id', `Source id "${source.id}" is used more than once.`);
    }
    sourceIds.add(source.id);
  }
  for (const promise of promises) {
    if (!promise || typeof promise.id !== 'string') continue;
    if (promiseIds.has(promise.id)) {
      add('error', 'timeline-duplicate-id', `Promise id "${promise.id}" is used more than once.`);
    }
    promiseIds.add(promise.id);
  }

  for (const promise of promises) {
    if (!promise) continue;
    const id = typeof promise.id === 'string' ? promise.id : '(unknown promise)';
    const checkSource = (source: unknown, where: string): void => {
      if (typeof source === 'string' && !sourceIds.has(source)) {
        add('error', 'timeline-unknown-source', `${id}: ${where} names unknown source "${source}".`);
      }
    };
    checkSource(promise.promised?.source, 'promised');
    for (const cite of list<{ source?: unknown } | null>(promise.evidence)) {
      checkSource(cite?.source, 'evidence');
    }
    for (const later of list<{ source?: unknown } | null>(promise.later_dues)) {
      checkSource(later?.source, 'later_dues');
    }
    for (const related of list<unknown>(promise.related)) {
      if (typeof related === 'string' && !promiseIds.has(related)) {
        add('error', 'timeline-unknown-related', `${id}: related names unknown promise "${related}".`);
      }
    }
    if (typeof promise.checked_on === 'string' && promise.checked_on > today) {
      add('error', 'timeline-future-check', `${id}: checked_on ${promise.checked_on} is after ${today}.`);
    }
    if (promise.outcome === 'done' && typeof promise.done_on === 'string' && promise.done_on !== 'unknown') {
      const start = promise.done_on.length === 10 ? promise.done_on : `${promise.done_on}-01`;
      if (start > today) add('error', 'timeline-future-done', `${id}: done_on ${promise.done_on} is after ${today}.`);
    }

    if (promise.outcome === 'done' || promise.outcome === 'partly' || promise.outcome === 'dropped') {
      if (list(promise.evidence).length === 0) {
        add('error', 'timeline-no-evidence', `${id}: ${promise.outcome} needs at least one evidence source.`);
      }
    }
    if (promise.outcome === 'done' && !promise.done_on) {
      add('error', 'timeline-no-evidence', `${id}: done needs done_on (use "unknown" if no source gives a date).`);
    }
    if ((promise.outcome === 'dropped' || promise.outcome === 'not-needed') && !promise.what_happened?.trim()) {
      add('error', 'timeline-no-reason', `${id}: ${promise.outcome} needs what_happened to explain the outcome.`);
    }

    if (
      (promise.outcome === 'none-found' || promise.outcome === 'partly') &&
      typeof promise.due === 'string' &&
      typeof promise.checked_on === 'string' &&
      lastDay(effectiveDue(promise)) < today
    ) {
      const checked = Date.parse(`${promise.checked_on}T00:00:00Z`);
      const current = Date.parse(`${today}T00:00:00Z`);
      if (Number.isFinite(checked) && Number.isFinite(current) && current - checked > 14 * 86_400_000) {
        add('warning', 'timeline-stale', `${id}: open past-due promise was last checked ${promise.checked_on}, more than 14 days before ${today}.`);
      }
    }
  }

  return findings;
}
