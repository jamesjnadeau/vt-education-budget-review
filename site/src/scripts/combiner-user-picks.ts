/**
 * Which districts a visitor's own click added to the combiner's picks. Pure: slugs only.
 * Removals, a reset and a share-link load add nothing here, so they report nothing.
 */

/** The slugs in `after` that are not in `before`, in `after`'s order, each once. */
export function userPickEntities(before: string[], after: string[]): string[] {
  const had = new Set(before);
  const out: string[] = [];
  for (const slug of after) {
    if (had.has(slug)) continue;
    had.add(slug);
    out.push(slug);
  }
  return out;
}
