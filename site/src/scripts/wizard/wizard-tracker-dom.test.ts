import { describe, expect, it, vi } from 'vitest';
import { trackWith } from '../../lib/track.ts';
import { stepSetFor } from './page-steps.ts';
import { createWizardTracker, type WizardTracker } from './wizard-tracker.ts';
import { attachTrackerListeners } from './wizard-tracker-dom.ts';

type Handler = (event: { target: unknown }) => void;

/** A fake listener host that records handlers (with the capture flag) and can fire them. */
function fakeHost() {
  const handlers: { type: string; fn: Handler; capture: boolean }[] = [];
  return {
    addEventListener(type: string, fn: Handler, capture?: boolean) {
      handlers.push({ type, fn, capture: capture === true });
    },
    fire(type: string, target: unknown = undefined) {
      for (const h of handlers) if (h.type === type) h.fn({ target });
    },
    /** Fire a page event that carries its own fields (pageshow's `persisted`). */
    fireEvent(type: string, event: object) {
      for (const h of handlers) if (h.type === type) h.fn(event as { target: unknown });
    },
    handlers,
  };
}

function mockTracker() {
  return {
    stepShown: vi.fn(),
    rateComputed: vi.fn(),
    fieldChanged: vi.fn(),
    legalWordsOpened: vi.fn(),
    districtSelected: vi.fn(),
    abandon: vi.fn(),
    resume: vi.fn(),
  } satisfies WizardTracker;
}

function details(opts: {
  why?: boolean;
  open?: boolean;
  row?: string | undefined;
  summary?: string;
}) {
  const why = opts.why ?? true;
  const row = 'row' in opts ? opts.row : 'levy';
  return {
    open: opts.open ?? true,
    matches: (sel: string) => why && sel === 'details.wizard-why',
    closest: (sel: string) =>
      sel === '[data-row]' && row !== undefined ? { dataset: { row } } : null,
    querySelector: (sel: string) =>
      sel === 'summary' ? { textContent: opts.summary ?? 'In legal words' } : null,
  };
}

function setup() {
  const root = fakeHost();
  const win = fakeHost();
  const tracker = mockTracker();
  attachTrackerListeners(root, tracker, win);
  return { root, win, tracker };
}

describe('input listener', () => {
  it('sends one typed call with the id only, never a value', () => {
    const { root, tracker } = setup();
    root.fire('input', { id: 'yearly-budget', value: '1234567' });
    expect(tracker.fieldChanged).toHaveBeenCalledTimes(1);
    const args = tracker.fieldChanged.mock.calls[0]!;
    expect(args).toHaveLength(2);
    expect(args).toEqual(['yearly-budget', 'typed']);
    expect(JSON.stringify(tracker.fieldChanged.mock.calls)).not.toContain('1234567');
  });

  it('sends the id of whichever box was typed in, never a fixed one', () => {
    const { root, tracker } = setup();
    root.fire('input', { id: 'yearly-budget', value: '1' });
    root.fire('input', { id: 'spending', value: '2' });
    expect(tracker.fieldChanged.mock.calls).toEqual([
      ['yearly-budget', 'typed'],
      ['spending', 'typed'],
    ]);
  });

  it('sends nothing for an element with no id', () => {
    const { root, tracker } = setup();
    root.fire('input', { id: '', value: 'x' });
    root.fire('input', { value: 'x' });
    root.fire('input', null);
    expect(tracker.fieldChanged).not.toHaveBeenCalled();
  });
});

describe('toggle listener', () => {
  it('listens in the capture phase', () => {
    const { root } = setup();
    const t = root.handlers.find((h) => h.type === 'toggle');
    expect(t?.capture).toBe(true);
  });

  it('sends legal for an opened wizard-why with the legal summary', () => {
    const { root, tracker } = setup();
    root.fire('toggle', details({ row: 'levy' }));
    expect(tracker.legalWordsOpened).toHaveBeenCalledTimes(1);
    expect(tracker.legalWordsOpened).toHaveBeenCalledWith('levy', 'legal');
  });

  it('sends law when the summary says From the law', () => {
    const { root, tracker } = setup();
    root.fire('toggle', details({ summary: 'From the law' }));
    expect(tracker.legalWordsOpened).toHaveBeenCalledWith('levy', 'law');
  });

  it('sends the row key of whichever row opened, never a fixed one', () => {
    const { root, tracker } = setup();
    root.fire('toggle', details({ row: 'rate' }));
    root.fire('toggle', details({ row: 'spend.member.addison', summary: 'From the law' }));
    expect(tracker.legalWordsOpened.mock.calls).toEqual([
      ['rate', 'legal'],
      ['spend.member.addison', 'law'],
    ]);
  });

  it('treats a missing summary as law, and an empty data-row as no row', () => {
    const { root, tracker } = setup();
    const noSummary = { ...details({ row: 'rate' }), querySelector: () => null };
    root.fire('toggle', noSummary);
    expect(tracker.legalWordsOpened).toHaveBeenCalledWith('rate', 'law');
    tracker.legalWordsOpened.mockClear();
    root.fire('toggle', details({ row: '' }));
    expect(tracker.legalWordsOpened).not.toHaveBeenCalled();
  });

  it('sends nothing when the details closed', () => {
    const { root, tracker } = setup();
    root.fire('toggle', details({ open: false }));
    expect(tracker.legalWordsOpened).not.toHaveBeenCalled();
  });

  it('sends nothing for a details.wizard-fold', () => {
    const { root, tracker } = setup();
    root.fire('toggle', details({ why: false }));
    expect(tracker.legalWordsOpened).not.toHaveBeenCalled();
  });

  it('sends nothing without a data-row ancestor', () => {
    const { root, tracker } = setup();
    root.fire('toggle', details({ row: undefined }));
    expect(tracker.legalWordsOpened).not.toHaveBeenCalled();
  });

  it('ignores targets that are not elements', () => {
    const { root, tracker } = setup();
    root.fire('toggle', null);
    root.fire('toggle', {});
    expect(tracker.legalWordsOpened).not.toHaveBeenCalled();
  });

  it('calls the tracker twice for the same row; the real tracker sends once', () => {
    const { root, tracker } = setup();
    const d = details({});
    root.fire('toggle', d);
    root.fire('toggle', d);
    expect(tracker.legalWordsOpened).toHaveBeenCalledTimes(2);

    const sent: { event: string; props: Record<string, unknown> | undefined }[] = [];
    const set = stepSetFor('funding_taxes');
    const real = createWizardTracker({
      page: 'funding_taxes',
      stepIds: set.ids,
      stepOfBox: set.stepOfBox,
      completion: { step: 'result', needsRate: true },
      send: trackWith((event, props) => {
        sent.push({ event, props });
      }),
    });
    const root2 = fakeHost();
    attachTrackerListeners(root2, real, fakeHost());
    root2.fire('toggle', d);
    root2.fire('toggle', d);
    expect(sent.filter((s) => s.event === 'legal_words_opened')).toEqual([
      { event: 'legal_words_opened', props: { row: 'levy', kind: 'legal', page: 'funding_taxes' } },
    ]);
  });
});

describe('pagehide listener', () => {
  it('calls abandon once per event', () => {
    const { win, tracker } = setup();
    win.fire('pagehide');
    expect(tracker.abandon).toHaveBeenCalledTimes(1);
    win.fire('pagehide');
    expect(tracker.abandon).toHaveBeenCalledTimes(2);
  });

  it('sends nothing with the real tracker after completion', () => {
    const sent: string[] = [];
    const set = stepSetFor('funding_taxes');
    const real = createWizardTracker({
      page: 'funding_taxes',
      stepIds: set.ids,
      stepOfBox: set.stepOfBox,
      completion: { step: 'result', needsRate: true },
      send: trackWith((event) => {
        sent.push(event);
      }),
    });
    const win = fakeHost();
    attachTrackerListeners(fakeHost(), real, win);
    real.stepShown(set.ids.indexOf('result'));
    real.rateComputed();
    expect(sent).toContain('wizard_completed');
    const before = sent.length;
    win.fire('pagehide');
    expect(sent).toHaveLength(before);
    expect(sent).not.toContain('wizard_abandoned');
  });
});

describe('pageshow listener (back/forward cache)', () => {
  it('re-arms the tracker only when the page was restored from the cache', () => {
    const { win, tracker } = setup();
    win.fireEvent('pageshow', { persisted: false });
    win.fireEvent('pageshow', {});
    win.fireEvent('pageshow', { persisted: 'yes' });
    expect(tracker.resume).not.toHaveBeenCalled();
    win.fireEvent('pageshow', { persisted: true });
    expect(tracker.resume).toHaveBeenCalledTimes(1);
  });

  it('with the real tracker: leave, come back from the cache, leave again reports both leaves', () => {
    const sent: string[] = [];
    const set = stepSetFor('funding_taxes');
    const real = createWizardTracker({
      page: 'funding_taxes',
      stepIds: set.ids,
      stepOfBox: set.stepOfBox,
      completion: { step: 'result', needsRate: true },
      send: trackWith((event) => {
        sent.push(event);
      }),
    });
    const win = fakeHost();
    attachTrackerListeners(fakeHost(), real, win);
    real.stepShown(1);
    win.fire('pagehide');
    win.fire('pagehide');
    expect(sent.filter((e) => e === 'wizard_abandoned')).toHaveLength(1);
    win.fireEvent('pageshow', { persisted: true });
    win.fire('pagehide');
    expect(sent.filter((e) => e === 'wizard_abandoned')).toHaveLength(2);
  });
});
