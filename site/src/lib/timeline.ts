import { effectiveDue, sortByDue, type Promise170 } from '../../../tools/src/timeline/timeline.ts';

export * from '../../../tools/src/timeline/timeline.ts';

export interface Meeting {
  group: number;
  date: string;
  outcome: string;
  minutesUrl: string | null;
}

export interface TimelineMonth {
  month: string; // YYYY-MM
  promises: Promise170[];
  meetings: Meeting[];
}

export function timelineMonths(promises: Promise170[], meetings: Meeting[]): TimelineMonth[] {
  const months = new Map<string, TimelineMonth>();
  function monthOf(date: string): TimelineMonth {
    const month = date.slice(0, 7);
    let entry = months.get(month);
    if (!entry) {
      entry = { month, promises: [], meetings: [] };
      months.set(month, entry);
    }
    return entry;
  }
  for (const promise of sortByDue(promises)) monthOf(effectiveDue(promise)).promises.push(promise);
  for (const meeting of [...meetings].sort((a, b) => a.date.localeCompare(b.date) || a.group - b.group)) {
    monthOf(meeting.date).meetings.push(meeting);
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}

const dateOptions = { month: 'long', year: 'numeric', timeZone: 'UTC' } as const;
const monthFormat = new Intl.DateTimeFormat('en-US', dateOptions);
const dayFormat = new Intl.DateTimeFormat('en-US', { ...dateOptions, day: 'numeric' });

export function dueText(due: string): string {
  return (due.length === 10 ? dayFormat : monthFormat).format(new Date(due));
}
