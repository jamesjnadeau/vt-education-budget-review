import { effectiveDue, lastDay, sortByDue, type Promise170, type TimelineDoc } from '../timeline/timeline.ts';

/** How far ahead the job looks for cards coming due. From the design: "past due or due within 30 days". */
export const WINDOW_DAYS = 30;

const SETTLED = new Set(['done', 'dropped', 'not-needed']);

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * The cards a run checks: every one not yet settled (done, dropped, not needed) whose due date has
 * passed or falls within `windowDays` of `today`. The due date is the one that counts on the page:
 * the first promised date, or a later one set by law. A month-only date is due on its last day.
 */
export function selectForCheck(doc: TimelineDoc, today: string, windowDays = WINDOW_DAYS): Promise170[] {
  const horizon = addDays(today, windowDays);
  return sortByDue(
    doc.promises.filter((p) => {
      if (SETTLED.has(p.outcome)) return false;
      return lastDay(effectiveDue(p)) <= horizon;
    }),
  );
}
