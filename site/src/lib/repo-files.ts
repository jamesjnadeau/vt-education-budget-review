/**
 * Links from a page to a file in the repository on GitHub.
 *
 * The SU pages list the budget files held for each fiscal year: the normalized
 * warehouse YAML, or (before normalizing) the raw intake files. These helpers turn
 * those repo-relative paths into GitHub "blob" links.
 */

import { FALLBACK_REPO_URL } from './suggest-edit.ts';

/** Repo-relative path of a raw intake file, as the coverage index reads it. */
export function intakeFilePath(entitySlug: string, fiscalYear: number, file: string): string {
  return `intake/${entitySlug.replace('/', '-')}/fy${fiscalYear}/${file}`;
}

/** GitHub page for a repo-relative file on main. Each path segment is URL-encoded. */
export function githubFileUrl(path: string, repoUrl: string | null = null): string {
  const repo = (repoUrl ?? FALLBACK_REPO_URL).replace(/\/$/, '');
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return `${repo}/blob/main/${encoded}`;
}
