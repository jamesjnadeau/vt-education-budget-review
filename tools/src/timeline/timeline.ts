export type Outcome = 'done' | 'partly' | 'dropped' | 'not-needed' | 'none-found';

export type StatusKey =
  | 'done'
  | 'done-late'
  | 'done-undated'
  | 'coming-up'
  | 'partly'
  | 'unchecked'
  | 'not-found'
  | 'dropped'
  | 'not-needed';

export type Party =
  | 'legislature'
  | 'aoe'
  | 'vtlc'
  | 'state-board'
  | 'facilitator'
  | 'merger-groups'
  | 'districts'
  | 'contractor'
  | 'secretary-of-state'
  | 'voters';

export interface TimelineSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  date: string | null;
  file?: string;
  note?: string;
}

export interface Cite {
  source: string;
  where?: string;
}

export interface LaterDue {
  due: string;
  source: string;
  changed_by: 'law' | 'promiser';
}

export interface Promise170 {
  id: string;
  title: string;
  by: Party;
  owner: Party;
  kind: 'law' | 'contract' | 'plan';
  due: string; // YYYY-MM-DD or YYYY-MM
  due_label?: string; // shown instead of `due` when the source names only a season
  promised: Cite;
  later_dues: LaterDue[];
  applies_if: string | null;
  outcome: Outcome;
  done_on: string | null; // a day, a month, or 'unknown'
  what_happened: string | null;
  evidence: Cite[];
  checked_on: string;
  related: string[]; // ids of linked cards
  groups?: { group: number; date: string; source_url: string }[];
}

export interface TimelineDoc {
  schema_version: '1.0';
  sources: TimelineSource[];
  promises: Promise170[];
}

export type StatusInput = Pick<
  Promise170,
  'due' | 'later_dues' | 'outcome' | 'done_on' | 'checked_on'
>;

export function vermontDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function lastDay(due: string): string {
  if (due.length === 10) return due;
  const year = Number(due.slice(0, 4));
  const month = Number(due.slice(5, 7));
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function firstDay(d: string): string {
  return d.length === 10 ? d : `${d}-01`;
}

export function effectiveDue(p: Pick<Promise170, 'due' | 'later_dues'>): string {
  const byLaw = (p.later_dues ?? []).filter((l) => l.changed_by === 'law');
  return byLaw.at(-1)?.due ?? p.due;
}

export function statusOf(p: StatusInput, today: string): StatusKey {
  if (p.outcome === 'dropped' || p.outcome === 'not-needed') {
    return p.outcome;
  }
  const due = lastDay(effectiveDue(p));
  if (p.outcome === 'done') {
    if (!p.done_on || p.done_on === 'unknown') {
      return 'done-undated';
    }
    if (lastDay(p.done_on) <= due) {
      return 'done';
    }
    if (firstDay(p.done_on) > due) {
      return 'done-late';
    }
    return 'done-undated';
  }
  if (today <= due) {
    return 'coming-up';
  }
  if (p.outcome === 'partly') {
    return 'partly';
  }
  return p.checked_on <= due ? 'unchecked' : 'not-found';
}

export const STATUS_LABEL: Record<StatusKey, string> = {
  done: 'Done',
  'done-late': 'Done late',
  'done-undated': 'Done, date not known',
  'coming-up': 'Coming up',
  partly: 'Partly done',
  unchecked: 'Due, not checked since',
  'not-found': 'Not found yet',
  dropped: 'Dropped',
  'not-needed': 'Not needed',
};

export function isPastDue(s: StatusKey): boolean {
  return s === 'partly' || s === 'unchecked' || s === 'not-found';
}

export function sortByDue<T extends Pick<Promise170, 'due' | 'later_dues' | 'id'>>(
  ps: readonly T[]
): T[] {
  return [...ps].sort((a, b) => {
    const effA = effectiveDue(a);
    const effB = effectiveDue(b);
    const endA = lastDay(effA);
    const endB = lastDay(effB);
    if (endA !== endB) {
      return endA.localeCompare(endB);
    }
    const isDayA = effA.length === 10;
    const isDayB = effB.length === 10;
    if (isDayA !== isDayB) {
      return isDayA ? -1 : 1;
    }
    return 0;
  });
}

export function nextUp<T extends StatusInput>(ps: readonly T[], today: string): T[] {
  const comingUp = ps.filter((p) => statusOf(p, today) === 'coming-up');
  if (comingUp.length === 0) {
    return [];
  }
  let earliest = lastDay(effectiveDue(comingUp[0]!));
  for (let i = 1; i < comingUp.length; i++) {
    const d = lastDay(effectiveDue(comingUp[i]!));
    if (d < earliest) {
      earliest = d;
    }
  }
  return comingUp.filter((p) => lastDay(effectiveDue(p)) === earliest);
}

export function markerIndex(dueEnds: readonly string[], today: string): number {
  const idx = dueEnds.findIndex((end) => end >= today);
  return idx === -1 ? dueEnds.length : idx;
}
