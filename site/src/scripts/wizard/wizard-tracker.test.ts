import { describe, expect, it } from 'vitest';

import { trackWith, type PageId } from '../../lib/track.ts';
import { COMBINER_STEP_SET } from '../combiner-steps.ts';
import { stepSetFor } from './page-steps.ts';
import { clearRate, completionFor, createWizardTracker, startTracking, trackerConfigFor, type TrackerConfig } from './wizard-tracker.ts';

interface Sent {
  event: string;
  props: Record<string, string | number | boolean> | undefined;
  beacon: boolean;
}

function setup(over: Partial<TrackerConfig> = {}) {
  const sent: Sent[] = [];
  const send = trackWith((event, props, beacon) => {
    sent.push({ event, props, beacon });
  });
  const set = stepSetFor('funding_taxes');
  const config: TrackerConfig = {
    page: 'funding_taxes',
    stepIds: set.ids,
    stepOfBox: set.stepOfBox,
    completion: { step: 'result', needsRate: true },
    send,
    ...over,
  };
  return { tracker: createWizardTracker(config), sent, config };
}

const named = (sent: Sent[], event: string) => sent.filter((s) => s.event === event);

describe('stepShown', () => {
  it('sends wizard_step_viewed once per step with a 1-based index and the page', () => {
    const { tracker, sent, config } = setup();
    tracker.stepShown(1);
    tracker.stepShown(1);
    const views = named(sent, 'wizard_step_viewed');
    expect(views).toHaveLength(1);
    expect(views[0]!.props).toEqual({ step: config.stepIds[1], index: 2, page: 'funding_taxes' });
    expect(views[0]!.beacon).toBe(false);
  });

  it('sends the opening step when it is shown first (deep link)', () => {
    const { tracker, sent, config } = setup();
    tracker.stepShown(4);
    const views = named(sent, 'wizard_step_viewed');
    expect(views).toHaveLength(1);
    expect(views[0]!.props).toMatchObject({ step: config.stepIds[4], index: 5 });
  });

  it('sends each different step once', () => {
    const { tracker, sent } = setup();
    tracker.stepShown(0);
    tracker.stepShown(1);
    tracker.stepShown(0);
    expect(named(sent, 'wizard_step_viewed')).toHaveLength(2);
  });
});

describe('survey_step_reached', () => {
  const pages = [
    ['funding_taxes', stepSetFor('funding_taxes').ids, stepSetFor('funding_taxes').stepOfBox, ['result', 'compare']],
    [
      'foundation_best_guess',
      stepSetFor('foundation_best_guess').ids,
      stepSetFor('foundation_best_guess').stepOfBox,
      ['state_figure', 'compare'],
    ],
    ['combiner', COMBINER_STEP_SET.ids, COMBINER_STEP_SET.stepOfBox, ['result', 'compare']],
  ] as const;

  for (const [page, ids, stepOfBox, lastTwo] of pages) {
    it(`${page}: the last two real step ids are ${lastTwo.join(', ')}; fires once at the first`, () => {
      expect(ids.slice(-2)).toEqual(lastTwo);
      const { tracker, sent } = setup({ page, stepIds: ids, stepOfBox });
      tracker.stepShown(ids.length - 3);
      expect(named(sent, 'survey_step_reached')).toHaveLength(0);
      tracker.stepShown(ids.length - 2);
      expect(named(sent, 'survey_step_reached')).toHaveLength(1);
      expect(named(sent, 'survey_step_reached')[0]!.props).toEqual({ page });
      tracker.stepShown(ids.length - 1);
      tracker.stepShown(ids.length - 2);
      expect(named(sent, 'survey_step_reached')).toHaveLength(1);
    });

    it(`${page}: fires once when the last step is the first one shown`, () => {
      const { tracker, sent } = setup({ page, stepIds: ids, stepOfBox });
      tracker.stepShown(ids.length - 1);
      expect(named(sent, 'survey_step_reached')).toHaveLength(1);
    });
  }
});

describe('wizard_completed', () => {
  const resultIndex = () => stepSetFor('funding_taxes').ids.indexOf('result');

  it('funding: rate then result completes once', () => {
    const { tracker, sent } = setup();
    tracker.rateComputed();
    expect(named(sent, 'wizard_completed')).toHaveLength(0);
    tracker.stepShown(resultIndex());
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
    expect(named(sent, 'wizard_completed')[0]!.props).toEqual({ page: 'funding_taxes' });
    tracker.rateComputed();
    tracker.stepShown(resultIndex());
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
  });

  it('funding: result then rate completes once', () => {
    const { tracker, sent } = setup();
    tracker.stepShown(resultIndex());
    expect(named(sent, 'wizard_completed')).toHaveLength(0);
    tracker.rateComputed();
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
    tracker.rateComputed();
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
  });

  it('funding: result shown with no rate never completes', () => {
    const { tracker, sent } = setup();
    tracker.stepShown(resultIndex());
    tracker.stepShown(resultIndex() + 1);
    expect(named(sent, 'wizard_completed')).toHaveLength(0);
  });

  it('foundation completes on compare alone', () => {
    const set = stepSetFor('foundation_best_guess');
    const { tracker, sent } = setup({
      page: 'foundation_best_guess',
      stepIds: set.ids,
      stepOfBox: set.stepOfBox,
      completion: { step: 'compare', needsRate: false },
    });
    tracker.stepShown(set.ids.indexOf('state_figure'));
    expect(named(sent, 'wizard_completed')).toHaveLength(0);
    tracker.stepShown(set.ids.indexOf('compare'));
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
    expect(named(sent, 'wizard_completed')[0]!.props).toEqual({ page: 'foundation_best_guess' });
  });

  it('combiner completes on result alone', () => {
    const ids = COMBINER_STEP_SET.ids;
    const { tracker, sent } = setup({
      page: 'combiner',
      stepIds: ids,
      stepOfBox: COMBINER_STEP_SET.stepOfBox,
      completion: { step: 'result', needsRate: false },
    });
    tracker.stepShown(ids.indexOf('result'));
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
  });
});

describe('fieldChanged', () => {
  it('sends field, step, source and page, once per box and source', () => {
    const { tracker, sent, config } = setup();
    const [box, step] = [...config.stepOfBox.entries()][0]!;
    tracker.fieldChanged(box, 'typed');
    tracker.fieldChanged(box, 'typed');
    const changes = named(sent, 'wizard_field_changed');
    expect(changes).toHaveLength(1);
    expect(changes[0]!.props).toEqual({ field: box, step, source: 'typed', page: 'funding_taxes' });
  });

  it('a prefilled box that is then typed sends both, once each', () => {
    const { tracker, sent, config } = setup();
    const box = [...config.stepOfBox.keys()][0]!;
    tracker.fieldChanged(box, 'prefill');
    tracker.fieldChanged(box, 'typed');
    tracker.fieldChanged(box, 'prefill');
    tracker.fieldChanged(box, 'typed');
    expect(named(sent, 'wizard_field_changed').map((c) => c.props!.source)).toEqual(['prefill', 'typed']);
  });

  it('ignores ids missing from stepOfBox', () => {
    const { tracker, sent } = setup();
    tracker.fieldChanged('not-a-box', 'typed');
    expect(named(sent, 'wizard_field_changed')).toHaveLength(0);
  });

  it('takes no value: the signature has two parameters and no property can carry one', () => {
    const { tracker, sent, config } = setup();
    expect(tracker.fieldChanged.length).toBe(2);
    const boxes = [...config.stepOfBox.keys()];
    tracker.fieldChanged(boxes[0]!, 'prefill');
    tracker.fieldChanged(boxes[1]!, 'typed');
    for (const s of named(sent, 'wizard_field_changed')) {
      expect(Object.keys(s.props!).sort()).toEqual(['field', 'page', 'source', 'step']);
    }
  });
});

describe('legalWordsOpened and districtSelected', () => {
  it('legal words once per row', () => {
    const { tracker, sent } = setup();
    tracker.legalWordsOpened('sparse.weight', 'law');
    tracker.legalWordsOpened('sparse.weight', 'law');
    tracker.legalWordsOpened('other.row', 'legal');
    const opened = named(sent, 'legal_words_opened');
    expect(opened.map((o) => o.props)).toEqual([
      { row: 'sparse.weight', kind: 'law', page: 'funding_taxes' },
      { row: 'other.row', kind: 'legal', page: 'funding_taxes' },
    ]);
  });

  it('district once per slug', () => {
    const { tracker, sent } = setup();
    tracker.districtSelected('burlington', 'wizard');
    tracker.districtSelected('burlington', 'wizard');
    tracker.districtSelected('essex', 'combiner');
    expect(named(sent, 'district_selected').map((d) => d.props)).toEqual([
      { entity: 'burlington', source: 'wizard', page: 'funding_taxes' },
      { entity: 'essex', source: 'combiner', page: 'funding_taxes' },
    ]);
  });
});

describe('abandon', () => {
  it('sends nothing when no step was viewed', () => {
    const { tracker, sent } = setup();
    tracker.abandon();
    expect(named(sent, 'wizard_abandoned')).toHaveLength(0);
  });

  it('sends last_step with beacon true, once', () => {
    const { tracker, sent, config } = setup();
    tracker.stepShown(0);
    tracker.stepShown(2);
    tracker.abandon();
    tracker.abandon();
    const out = named(sent, 'wizard_abandoned');
    expect(out).toHaveLength(1);
    expect(out[0]!.beacon).toBe(true);
    expect(out[0]!.props).toEqual({ last_step: config.stepIds[2], page: 'funding_taxes' });
  });

  it('reports the most recently shown step', () => {
    const { tracker, sent, config } = setup();
    tracker.stepShown(3);
    tracker.stepShown(1);
    tracker.abandon();
    expect(named(sent, 'wizard_abandoned')[0]!.props).toMatchObject({ last_step: config.stepIds[1] });
  });

  it('sends nothing after wizard_completed', () => {
    const { tracker, sent, config } = setup();
    tracker.rateComputed();
    tracker.stepShown(config.stepIds.indexOf('result'));
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
    tracker.abandon();
    expect(named(sent, 'wizard_abandoned')).toHaveLength(0);
  });

  it('resume re-arms: a leave after coming back from the cache is reported again', () => {
    const { tracker, sent, config } = setup();
    tracker.stepShown(1);
    tracker.abandon();
    tracker.resume();
    tracker.stepShown(2);
    tracker.abandon();
    tracker.abandon();
    const out = named(sent, 'wizard_abandoned');
    expect(out).toHaveLength(2);
    expect(out[1]!.props).toEqual({ last_step: config.stepIds[2], page: 'funding_taxes' });
  });

  it('resume does not make an unviewed or completed wizard abandon', () => {
    const { tracker, sent, config } = setup();
    tracker.resume();
    tracker.abandon();
    expect(named(sent, 'wizard_abandoned')).toHaveLength(0);
    tracker.rateComputed();
    tracker.stepShown(config.stepIds.indexOf('result'));
    tracker.resume();
    tracker.abandon();
    expect(named(sent, 'wizard_abandoned')).toHaveLength(0);
  });
});

const foundationSet = stepSetFor('foundation_best_guess');
const PAGE_SETUPS: Array<[PageId, Partial<TrackerConfig>]> = [
  ['funding_taxes', {}],
  [
    'foundation_best_guess',
    {
      page: 'foundation_best_guess',
      stepIds: foundationSet.ids,
      stepOfBox: foundationSet.stepOfBox,
      completion: { step: 'compare', needsRate: false },
    },
  ],
  [
    'combiner',
    {
      page: 'combiner',
      stepIds: COMBINER_STEP_SET.ids,
      stepOfBox: COMBINER_STEP_SET.stepOfBox,
      completion: { step: 'result', needsRate: false },
    },
  ],
];

describe.each(PAGE_SETUPS)('%s: page on every event, per-box dedupe', (page, over) => {
  it('wizard_step_viewed carries the page', () => {
    const { tracker, sent } = setup(over);
    tracker.stepShown(0);
    expect(named(sent, 'wizard_step_viewed')[0]!.props).toMatchObject({ page });
  });

  it('wizard_field_changed carries the page and dedupes per box and source, not globally', () => {
    const { tracker, sent, config } = setup(over);
    const boxes = [...config.stepOfBox.keys()];
    const [a, b] = [boxes[0]!, boxes[1]!];
    tracker.fieldChanged(a, 'typed');
    tracker.fieldChanged(b, 'typed');
    tracker.fieldChanged(a, 'typed');
    tracker.fieldChanged(b, 'suggestion');
    const changes = named(sent, 'wizard_field_changed');
    expect(changes.map((c) => `${c.props!.field}:${c.props!.source}`)).toEqual([
      `${a}:typed`,
      `${b}:typed`,
      `${b}:suggestion`,
    ]);
    for (const c of changes) expect(c.props).toMatchObject({ page });
  });

  it('legal_words_opened carries the page', () => {
    const { tracker, sent } = setup(over);
    tracker.legalWordsOpened('row.a', 'legal');
    expect(named(sent, 'legal_words_opened')[0]!.props).toMatchObject({ page });
  });

  it('district_selected carries the page', () => {
    const { tracker, sent } = setup(over);
    tracker.districtSelected('burlington', 'wizard');
    expect(named(sent, 'district_selected')[0]!.props).toMatchObject({ page });
  });

  it('wizard_abandoned carries the page and beacon', () => {
    const { tracker, sent } = setup(over);
    tracker.stepShown(0);
    tracker.abandon();
    const out = named(sent, 'wizard_abandoned');
    expect(out).toHaveLength(1);
    expect(out[0]!.props).toMatchObject({ page });
    expect(out[0]!.beacon).toBe(true);
  });

  it('wizard_completed and survey_step_reached carry the page', () => {
    const { tracker, sent, config } = setup(over);
    tracker.rateComputed();
    tracker.stepShown(config.stepIds.length - 1);
    tracker.stepShown(config.stepIds.indexOf(config.completion.step));
    expect(named(sent, 'wizard_completed')[0]!.props).toEqual({ page });
    expect(named(sent, 'survey_step_reached')[0]!.props).toEqual({ page });
  });
});

describe('opening on the last step', () => {
  it('foundation opened directly on compare sends view, survey and completion once each', () => {
    const { tracker, sent, config } = setup(PAGE_SETUPS[1]![1]);
    const last = config.stepIds.length - 1;
    expect(config.stepIds[last]).toBe('compare');
    tracker.stepShown(last);
    tracker.stepShown(last);
    expect(named(sent, 'wizard_step_viewed')).toHaveLength(1);
    expect(named(sent, 'survey_step_reached')).toHaveLength(1);
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
  });
});

describe('stepShown out of range', () => {
  it('sends nothing and does not throw', () => {
    const { tracker, sent, config } = setup();
    expect(() => {
      tracker.stepShown(-1);
      tracker.stepShown(config.stepIds.length);
      tracker.stepShown(999);
    }).not.toThrow();
    expect(sent).toHaveLength(0);
    tracker.abandon();
    expect(sent).toHaveLength(0);
  });
});

describe('completionFor', () => {
  it('names the completing step and whether a rate is needed, per page', () => {
    expect(completionFor('funding_taxes')).toEqual({ step: 'result', needsRate: true });
    expect(completionFor('foundation_best_guess')).toEqual({ step: 'compare', needsRate: false });
    expect(completionFor('combiner')).toEqual({ step: 'result', needsRate: false });
  });
});

describe('trackerConfigFor', () => {
  const pages = [
    { page: 'funding_taxes', set: stepSetFor('funding_taxes') },
    { page: 'foundation_best_guess', set: stepSetFor('foundation_best_guess') },
    { page: 'combiner', set: COMBINER_STEP_SET },
  ] as const;

  it.each(pages)('$page: its own page id, steps, box map and completion rule', ({ page, set }) => {
    const config = trackerConfigFor(page, set);
    expect(config.page).toBe(page);
    expect(config.stepIds).toBe(set.ids);
    expect(config.stepOfBox).toBe(set.stepOfBox);
    expect(config.completion).toEqual(completionFor(page));
  });

  it('differs by page: foundation completes on compare (no result step), funding needs a rate', () => {
    expect(trackerConfigFor('foundation_best_guess', stepSetFor('foundation_best_guess')).completion).toEqual({
      step: 'compare',
      needsRate: false,
    });
    expect(stepSetFor('foundation_best_guess').ids).not.toContain('result');
    expect(trackerConfigFor('funding_taxes', stepSetFor('funding_taxes')).completion.needsRate).toBe(true);
    expect(trackerConfigFor('combiner', COMBINER_STEP_SET).page).toBe('combiner');
  });
});

describe('startTracking (share-link and deep-link opening)', () => {
  const resultIndex = stepSetFor('funding_taxes').ids.indexOf('result');

  it('funding link that opens on result with a rate already computed: exactly one wizard_completed', () => {
    const { tracker, sent } = setup();
    startTracking(tracker, { rateReady: true, opening: resultIndex });
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
    expect(named(sent, 'wizard_completed')[0]!.props).toEqual({ page: 'funding_taxes' });
    expect(named(sent, 'wizard_step_viewed')).toHaveLength(1);
    expect(named(sent, 'wizard_step_viewed')[0]!.props).toMatchObject({ step: 'result', index: resultIndex + 1 });
    tracker.stepShown(resultIndex);
    tracker.rateComputed(true);
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
  });

  it('opening on result with no rate does not complete, until a rate lands', () => {
    const { tracker, sent } = setup();
    startTracking(tracker, { rateReady: false, opening: resultIndex });
    expect(named(sent, 'wizard_completed')).toHaveLength(0);
    tracker.rateComputed(true);
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
  });

  it('a rate computed but a mid-wizard opening step: the opening step is viewed, nothing completes', () => {
    const { tracker, sent } = setup();
    startTracking(tracker, { rateReady: true, opening: 3 });
    expect(named(sent, 'wizard_step_viewed')).toHaveLength(1);
    expect(named(sent, 'wizard_step_viewed')[0]!.props).toMatchObject({ index: 4 });
    expect(named(sent, 'wizard_completed')).toHaveLength(0);
  });

  it('combiner opening on result completes with no rate', () => {
    const { tracker, sent } = setup({
      ...trackerConfigFor('combiner', COMBINER_STEP_SET),
    });
    startTracking(tracker, { rateReady: false, opening: COMBINER_STEP_SET.ids.indexOf('result') });
    expect(named(sent, 'wizard_completed')).toEqual([
      { event: 'wizard_completed', props: { page: 'combiner' }, beacon: false },
    ]);
  });
});

describe('clearRate (no parameter file: the page clears its result)', () => {
  const resultIndex = stepSetFor('funding_taxes').ids.indexOf('result');

  it('returns false and tolerates no tracker', () => {
    expect(clearRate(null)).toBe(false);
  });

  it('a clear resets the rate, so the result step alone does not complete', () => {
    const { tracker, sent } = setup();
    tracker.rateComputed(true);
    expect(clearRate(tracker)).toBe(false);
    tracker.stepShown(resultIndex);
    expect(named(sent, 'wizard_completed')).toHaveLength(0);
    tracker.rateComputed(true);
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
  });

  it('a completion already sent stays sent and is not repeated', () => {
    const { tracker, sent } = setup();
    tracker.rateComputed(true);
    tracker.stepShown(resultIndex);
    clearRate(tracker);
    tracker.rateComputed(true);
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
  });
});

describe('the rate follows the latest result', () => {
  const resultIndex = stepSetFor('funding_taxes').ids.indexOf('result');

  it('a rate that went blank no longer satisfies the completion rule', () => {
    const { tracker, sent } = setup();
    tracker.rateComputed(true);
    tracker.rateComputed(false);
    tracker.stepShown(resultIndex);
    expect(named(sent, 'wizard_completed')).toHaveLength(0);
    tracker.rateComputed(true);
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
  });

  it('once completed, a later blank rate does not undo or repeat it', () => {
    const { tracker, sent } = setup();
    tracker.rateComputed(true);
    tracker.stepShown(resultIndex);
    tracker.rateComputed(false);
    tracker.rateComputed(true);
    expect(named(sent, 'wizard_completed')).toHaveLength(1);
  });
});
