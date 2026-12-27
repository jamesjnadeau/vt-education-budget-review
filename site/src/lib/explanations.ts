export function sortExplanations<T extends { data: { order: number; pubDate: Date } }>(
  entries: T[],
): T[] {
  return [...entries].sort((a, b) => {
    if (a.data.order !== b.data.order) return a.data.order - b.data.order;
    return a.data.pubDate.getTime() - b.data.pubDate.getTime();
  });
}

/** The entry after `id` in reading order, or null for the last entry or an unknown id. */
export function nextExplanation<T extends { id: string; data: { order: number; pubDate: Date } }>(
  entries: T[],
  id: string,
): T | null {
  const sorted = sortExplanations(entries);
  const i = sorted.findIndex((e) => e.id === id);
  return i < 0 ? null : (sorted[i + 1] ?? null);
}
