import type { GroupSite, GroupSourceDocument, GroupSourcesDoc } from '../../../tools/src/group-sources.ts';

export interface GroupSourceView {
  sites: GroupSite[];
  /** Only the documents the sites cite, once each, in the order first cited. */
  documents: GroupSourceDocument[];
}

/** One group's sources, or null when it has none (the page then shows no section). */
export function sourcesForGroup(doc: GroupSourcesDoc, group: number): GroupSourceView | null {
  const sites = doc.groups.find((g) => g.group === group)?.sites ?? [];
  if (sites.length === 0) return null;
  const documents: GroupSourceDocument[] = [];
  for (const s of sites) {
    const d = doc.documents.find((x) => x.id === s.listed_by);
    if (d && !documents.includes(d)) documents.push(d);
  }
  return { sites, documents };
}

/** "A", "A and B", "A, B and C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Ends a sentence with one period, even when the text (a district name written "…#36.") already ends in one. */
export function endSentence(text: string): string {
  return text.endsWith('.') ? text : `${text}.`;
}
