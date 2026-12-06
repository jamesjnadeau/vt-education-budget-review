import type { GroupSourcesDoc } from '../group-sources.ts';
import type { Finding } from './rules.ts';

/**
 * Rules the JSON schema cannot express. `committeeNumbers` are the published merger study
 * committees: a group outside them is an error, a committee with no sites only a warning
 * (a new group should not block a deploy before anyone has found its links).
 */
export function checkGroupSources(data: unknown, file: string, committeeNumbers: readonly number[]): Finding[] {
  const doc = data as GroupSourcesDoc;
  const findings: Finding[] = [];
  const add = (severity: Finding['severity'], rule: string, message: string): void => {
    findings.push({ severity, file, rule: `group-sources-${rule}`, message });
  };

  const committees = new Set(committeeNumbers);
  const documentIds = new Set((doc.documents ?? []).map((d) => d.id));
  const seenGroups = new Set<number>();
  const groupsWithSites = new Set<number>();

  for (const g of doc.groups ?? []) {
    if (!committees.has(g.group)) {
      add('error', 'unknown-group', `Group ${g.group} is not a published merger study committee, so it gets no sources.`);
    }
    if (seenGroups.has(g.group)) add('error', 'duplicate-group', `Group ${g.group} is listed more than once. Merge its sites.`);
    seenGroups.add(g.group);

    const urls = new Set<string>();
    for (const s of g.sites ?? []) {
      if (urls.has(s.url)) add('error', 'duplicate-url', `Group ${g.group} lists ${s.url} more than once. Merge the districts into one entry.`);
      urls.add(s.url);
      if (!documentIds.has(s.listed_by)) {
        add('error', 'unknown-document', `Group ${g.group}, ${s.url}: listed_by "${s.listed_by}" is not an id in \`documents\`.`);
      }
    }
    if ((g.sites ?? []).length > 0) groupsWithSites.add(g.group);
  }

  for (const n of [...committees].sort((a, b) => a - b)) {
    if (!groupsWithSites.has(n)) add('warning', 'no-sites', `Group ${n} has no sources yet.`);
  }
  return findings;
}
