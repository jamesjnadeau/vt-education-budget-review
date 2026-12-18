/**
 * The town picker's pure state, shared by the combiner and (phase 2) `/model/`.
 * Ticks are a set of town slugs, always a new Set (callers keep the old one).
 * A town with a `reason` (no common level of appraisal, taxed by two districts)
 * is never ticked, and the picker never leaves zero ticked when it can help it.
 */

export interface PickerTown {
  slug: string;
  label: string;
  cla: number | null;
  /** Why the town cannot be viewed; null when it can. */
  reason: string | null;
}

/** Above this many ticked towns the strips switch from one tab per town to a select. */
const MAX_TABS = 5;

/** The towns that can be ticked, in list order. */
function tickable(towns: readonly PickerTown[]): PickerTown[] {
  return towns.filter((t) => t.reason === null);
}

/** Every town without a reason starts ticked. */
export function initialTicks(towns: readonly PickerTown[]): Set<string> {
  return new Set(tickable(towns).map((t) => t.slug));
}

/**
 * Flips one town. A town with a reason, or one not in the list, changes nothing,
 * and the last ticked town cannot be unticked.
 */
export function toggleTick(ticks: ReadonlySet<string>, slug: string, towns: readonly PickerTown[]): Set<string> {
  const next = new Set(ticks);
  const allowed = new Set(tickable(towns).map((t) => t.slug));
  if (!allowed.has(slug)) return next;
  if (!next.has(slug)) return next.add(slug);
  const liveTicks = [...next].filter((s) => allowed.has(s)).length;
  if (liveTicks > 1) next.delete(slug);
  return next;
}

/**
 * "All" ticks every town that can be; "none" keeps the first such town, since
 * at least one stays ticked. Empty when no town can be ticked.
 */
export function setAll(towns: readonly PickerTown[], on: boolean): Set<string> {
  const slugs = tickable(towns).map((t) => t.slug);
  return new Set(on ? slugs : slugs.slice(0, 1));
}

/** Tabs for up to five ticked towns, a select above that. */
export function tabStyle(count: number): 'tabs' | 'select' {
  return count > MAX_TABS ? 'select' : 'tabs';
}

/** The town a strip shows: the current one while it is ticked, else the first ticked town in list order. */
export function activeTown(ticks: ReadonlySet<string>, towns: readonly PickerTown[], current: string | null): string | null {
  const live = tickable(towns).filter((t) => ticks.has(t.slug));
  if (current !== null && live.some((t) => t.slug === current)) return current;
  return live[0]?.slug ?? null;
}
