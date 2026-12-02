/**
 * Helpers for the /changelog page: where an entry links to, and how the list
 * is grouped under month headings. The entries themselves are built at build
 * time by tools/src/changelog.ts.
 */

import type { ChangelogEntry } from '../../../tools/src/changelog.ts';
import { FALLBACK_REPO_URL } from './suggest-edit.ts';

/** The pull request for an entry, or its commit when it was saved without one. */
export function entryHref(e: Pick<ChangelogEntry, 'pr' | 'sha'>, repoUrl: string | null): string {
  const repo = (repoUrl ?? FALLBACK_REPO_URL).replace(/\/$/, '');
  return e.pr !== null ? `${repo}/pull/${e.pr}` : `${repo}/commit/${e.sha}`;
}

/**
 * Groups by YYYY-MM in order of first appearance. The list order is git's, and a
 * late-merged branch can carry an older date; it joins its month's group rather
 * than splitting the month into two headings.
 */
export function groupByMonth(
  entries: readonly ChangelogEntry[],
): Array<{ month: string; entries: ChangelogEntry[] }> {
  const groups = new Map<string, ChangelogEntry[]>();
  for (const e of entries) {
    const month = e.date.slice(0, 7);
    const list = groups.get(month);
    if (list) list.push(e);
    else groups.set(month, [e]);
  }
  return [...groups].map(([month, list]) => ({ month, entries: list }));
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "2026-11" to "November 2026", without going through a timezone. */
export function monthLabel(month: string): string {
  const [year, m] = month.split('-');
  return `${MONTHS[Number(m) - 1] ?? month} ${year}`;
}
