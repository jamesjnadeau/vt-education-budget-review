import {
  dueText, effectiveDue, isPastDue, lastDay, markerIndex, nextUp, statusOf, STATUS_LABEL, vermontDate,
  type StatusInput,
} from '../lib/timeline.ts';

export function shouldScrollToToday(s: { hash: string; navType: string; readerMoved: boolean }): boolean {
  return s.hash === '' && s.navType === 'navigate' && !s.readerMoved;
}

type TimelineEntry = StatusInput & { id: string };
type ReaderMovement = { moved: boolean; stop: () => void };
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && idPattern.test(value);
}

function isDue(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])(?:-\d{2})?$/.test(value)) return false;
  if (value.length === 7) return true;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isTimelineEntry(value: unknown): value is TimelineEntry {
  if (!isRecord(value)) return false;
  const { id, due, later_dues, outcome, done_on, checked_on } = value;
  return isId(id) && isDue(due)
    && Array.isArray(later_dues) && later_dues.every((later: unknown) =>
      isRecord(later) && isDue(later.due) && isId(later.source)
      && (later.changed_by === 'law' || later.changed_by === 'promiser'))
    && (outcome === 'done' || outcome === 'partly' || outcome === 'dropped' || outcome === 'not-needed' || outcome === 'none-found')
    && (outcome === 'done' ? done_on === 'unknown' || isDue(done_on) : done_on === null)
    && isDue(checked_on) && checked_on.length === 10;
}

function required<T extends HTMLElement>(parent: ParentNode, selector: string): T {
  const nodes = parent.querySelectorAll<T>(selector);
  if (nodes.length !== 1) throw new Error('Missing or repeated timeline hook');
  return nodes[0]!;
}

function rowsFor(list: HTMLElement, entries: readonly TimelineEntry[]) {
  const rows = [...list.children];
  if (rows.length !== entries.length) throw new Error('Timeline list does not match data');
  return entries.map(({ id }, index) => {
    const row = rows[index];
    if (!(row instanceof HTMLLIElement) || row.dataset.for !== id) throw new Error('Timeline row does not match data');
    return row;
  });
}

function readTimeline(now: Date) {
  const timeline = required(document, 'div#timeline');
  const marker = required(timeline, ':scope > section#today');
  const date = required<HTMLTimeElement>(marker, 'time[data-today]');
  const past = required(marker, 'ul[data-past-due]');
  const nonePast = required(marker, 'p[data-none-past-due]');
  const nextSection = required(marker, 'div[data-next-section]');
  required(nextSection, ':scope > h3');
  const next = required(nextSection, ':scope > ul[data-next]');
  const data = required(document, 'script#timeline-data[type="application/json"]');
  const entries: unknown = JSON.parse(data.textContent ?? '');
  if (!Array.isArray(entries) || !entries.every(isTimelineEntry)) throw new Error('Invalid timeline data');

  const cards = new Map<string, HTMLElement>();
  const placements: HTMLElement[] = [];
  const dueEnds: string[] = [];
  let month: HTMLElement | undefined;
  let firstInMonth = false;
  for (const child of timeline.children) {
    if (child === marker) continue;
    if (!(child instanceof HTMLElement)) throw new Error('Invalid timeline block');
    if (child.matches('h2[data-month]')) {
      const key = child.dataset.month;
      if (!isDue(key) || key.length !== 7 || (month && key <= month.dataset.month!)) {
        throw new Error('Invalid timeline month');
      }
      month = child;
      firstInMonth = true;
      continue;
    }
    if (child.matches('details.tl-meetings') && firstInMonth) continue;
    const entry = entries[cards.size];
    if (!month || !entry || !child.matches('article.tl-card') || child.id !== entry.id || cards.has(entry.id)) {
      throw new Error('Timeline card does not match data');
    }
    const due = effectiveDue(entry);
    const end = lastDay(due);
    if (due.slice(0, 7) !== month.dataset.month || child.dataset.dueEnd !== end || end < (dueEnds.at(-1) ?? '')) {
      throw new Error('Timeline card date does not match data');
    }
    cards.set(entry.id, child);
    placements.push(firstInMonth ? month : child);
    dueEnds.push(end);
    firstInMonth = false;
  }
  if (cards.size !== entries.length) throw new Error('Timeline cards do not match data');

  const today = vermontDate(now);
  const todayLabel = dueText(today);
  const pastRows = rowsFor(past, entries);
  const nextRows = rowsFor(next, entries);
  const updates = entries.map((entry, index) => {
    const card = cards.get(entry.id)!;
    return {
      id: entry.id,
      status: statusOf(entry, today),
      label: required(card, '[data-status]'),
      notFound: required(card, '[data-note="not-found"]'),
      unchecked: required(card, '[data-note="unchecked"]'),
      pastRow: pastRows[index]!,
      nextRow: nextRows[index]!,
    };
  });
  return {
    timeline, marker, date, past, nonePast, nextSection, cards, updates, today, todayLabel,
    nextIds: new Set(nextUp(entries, today).map(({ id }) => id)),
    pastIsEmpty: !updates.some(({ status }) => isPastDue(status)),
    before: placements[markerIndex(dueEnds, today)] ?? null,
  };
}

function fragmentId(hash: string): string {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return '';
  }
}

export function initTimeline(now = new Date()): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const movement = (window as Window & { act170ReaderMovement?: ReaderMovement }).act170ReaderMovement;
  const stop = () => movement?.stop();
  let waitingForFonts = false;
  try {
    // Resolve every hook and compute the whole update before touching the static page.
    const view = readTimeline(now);
    const hash = window.location.hash;
    const navType = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type ?? '';
    const mayScrollToToday = () => shouldScrollToToday({
      hash: window.location.hash, navType, readerMoved: movement?.moved ?? false,
    });
    const scrollTo = (target: HTMLElement) => target.scrollIntoView({ block: 'start', behavior: 'instant' });

    for (const { id, status, label, notFound, unchecked, pastRow, nextRow } of view.updates) {
      label.textContent = STATUS_LABEL[status];
      notFound.hidden = status !== 'not-found';
      unchecked.hidden = status !== 'unchecked';
      pastRow.hidden = !isPastDue(status);
      nextRow.hidden = !view.nextIds.has(id);
    }
    view.past.hidden = view.pastIsEmpty;
    view.nonePast.hidden = !view.pastIsEmpty;
    view.nextSection.hidden = view.nextIds.size === 0;
    view.date.dateTime = view.today;
    view.date.textContent = view.todayLabel;
    if (view.marker.nextElementSibling !== view.before) {
      if (typeof view.timeline.moveBefore === 'function') view.timeline.moveBefore(view.marker, view.before);
      else view.timeline.insertBefore(view.marker, view.before);
    }

    const hashCard = view.cards.get(fragmentId(hash));
    if (hashCard && navType === 'navigate' && !movement?.moved) {
      scrollTo(hashCard);
    } else if (mayScrollToToday()) {
      scrollTo(view.marker);
      if (document.fonts) {
        void document.fonts.ready.then(() => {
          if (mayScrollToToday()) scrollTo(view.marker);
        }).catch(() => { /* Keep the initial scroll if fonts or realignment fail. */ }).finally(stop);
        waitingForFonts = true;
      }
    }
  } catch {
    // The full built page is the fallback; report no errors to the reader.
  } finally {
    if (!waitingForFonts) stop();
  }
}
