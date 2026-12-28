import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { TimelineDoc } from '../../../tools/src/timeline/timeline.ts';
import { parseTracker, splitFrontmatter } from './tracker.ts';

const trackers = new URL('../content/trackers/', import.meta.url);
const generated = new URL('../generated/act170-timeline.json', import.meta.url);

function readTimeline() {
  return JSON.parse(readFileSync(generated, 'utf8')) as TimelineDoc;
}

function log(file: string) {
  const { body, bodyFirstLine } = splitFrontmatter(readFileSync(new URL(file, trackers), 'utf8'));
  return parseTracker(body, bodyFirstLine).log;
}

it('keeps November 2026 on the timeline even though it has no promises', async () => {
  const { timelineMonths } = await import('./timeline.ts');
  const meetings = readdirSync(trackers).filter((file) => /^\d+\.md$/.test(file)).flatMap((file) =>
    log(file).map((entry) => ({ ...entry, group: Number(file.slice(0, -3)) })),
  );
  const november = timelineMonths(readTimeline().promises, meetings).find((month) => month.month === '2026-11');
  expect(november?.promises).toEqual([]);
  expect(november?.meetings.length).toBeGreaterThan(0);
});

it('backs each of the nine first meetings with matching minutes from a non-canceled tracker entry', () => {
  const groups = readTimeline().promises.find((promise) => promise.id === 'first-meetings')?.groups ?? [];
  expect(groups.map(({ group }) => group).sort((a, b) => a - b)).toEqual([5, 7, 8, 9, 10, 12, 15, 19, 20]);
  for (const { group, date, source_url } of groups) {
    const entry = log(`${group}.md`).find((meeting) => meeting.date === date);
    expect(entry, `Group ${group}, ${date}`).toBeDefined();
    expect(entry?.outcome).not.toMatch(/cancell?ed/i);
    expect(entry?.minutesUrl).toBe(source_url);
    expect(date <= '2026-10-15').toBe(true);
  }
});
