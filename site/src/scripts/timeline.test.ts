import { describe, expect, it } from 'vitest';
import { isTimelineEntry, shouldScrollToToday } from './timeline.ts';

// Each false case catches dropping one of the conditions on the auto-scroll.
describe('shouldScrollToToday', () => {
  it.each([
    { hash: '', navType: 'navigate', readerMoved: false, want: true },
    { hash: '#first-meetings', navType: 'navigate', readerMoved: false, want: false },
    { hash: '', navType: 'reload', readerMoved: false, want: false },
    { hash: '', navType: 'back_forward', readerMoved: false, want: false },
    { hash: '', navType: 'navigate', readerMoved: true, want: false },
    { hash: '', navType: '', readerMoved: false, want: false },
  ])('returns $want for hash "$hash", navigation "$navType", reader moved: $readerMoved', ({ want, ...state }) => {
    expect(shouldScrollToToday(state)).toBe(want);
  });
});

const nonDoneOutcomes = ['partly', 'dropped', 'not-needed', 'none-found'] as const;

describe('isTimelineEntry outcome and done_on pairing', () => {
  const validEntry = (outcome: string, done_on: unknown) => ({
    id: 'first-meetings', due: '2026-10-15', later_dues: [], outcome, done_on, checked_on: '2026-12-28',
  });

  it.each(nonDoneOutcomes)('accepts %s only with a null completion date', (outcome) => {
    expect(isTimelineEntry(validEntry(outcome, null))).toBe(true);
  });

  it.each(nonDoneOutcomes.flatMap((outcome) => [
    { outcome, done_on: '2026-12-01' },
    { outcome, done_on: 'unknown' },
  ]))('rejects $outcome with done_on $done_on', ({ outcome, done_on }) => {
    expect(isTimelineEntry(validEntry(outcome, done_on))).toBe(false);
  });

  it.each(['2026-10-15', '2026-10', 'unknown'])('accepts a done outcome with done_on %s', (done_on) => {
    expect(isTimelineEntry(validEntry('done', done_on))).toBe(true);
  });

  it('rejects a done outcome without its completion date', () => {
    expect(isTimelineEntry(validEntry('done', null))).toBe(false);
  });
});
