import { describe, expect, it } from 'vitest';
import { shouldScrollToToday } from './timeline.ts';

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
