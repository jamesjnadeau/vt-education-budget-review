import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { EVENT_NAMES, track, trackWith } from './track.ts';

/** True when `name` is the first cell of a table row in `text`. */
function hasTableRow(text: string, name: string): boolean {
  return text.split('\n').some((line) => line.startsWith(`| \`${name}\` |`));
}

/** The text with the table row for `name` removed (to prove the check can fail). */
function withoutRow(text: string, name: string): string {
  return text
    .split('\n')
    .filter((line) => !line.startsWith(`| \`${name}\` |`))
    .join('\n');
}

describe('docs/analytics.md', () => {
  const doc = readFileSync(new URL('../../../docs/analytics.md', import.meta.url), 'utf8');

  it('lists at least the events we know about', () => {
    expect(EVENT_NAMES.length).toBeGreaterThanOrEqual(14);
  });

  it.each([...EVENT_NAMES])('has a table row for %s', (name) => {
    expect(hasTableRow(doc, name)).toBe(true);
  });

  it.each([...EVENT_NAMES])('fails when the row for %s is deleted', (name) => {
    expect(doc).toContain(`\`${name}\``);
    expect(hasTableRow(withoutRow(doc, name), name)).toBe(false);
  });
});

const g = globalThis as { window?: unknown };

afterEach(() => {
  delete g.window;
});

describe('track', () => {
  it('is a no-op and does not throw when window is undefined', () => {
    delete g.window;
    expect(() => track('wizard_completed', {})).not.toThrow();
  });

  it('is a no-op and does not throw when window.posthog is undefined', () => {
    g.window = {};
    expect(() => track('wizard_completed', {}, { page: 'combiner', beacon: true })).not.toThrow();
  });

  it('sends the properties unchanged when no page is given', () => {
    const capture = vi.fn();
    g.window = { posthog: { capture } };
    track('wizard_abandoned', { last_step: 'spending' });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith('wizard_abandoned', { last_step: 'spending' });
    expect(capture.mock.calls[0]).toHaveLength(2);
    expect(capture.mock.calls[0]![1]).not.toHaveProperty('page');
  });

  it('merges page only when given', () => {
    const capture = vi.fn();
    g.window = { posthog: { capture } };
    track('wizard_step_viewed', { step: 'a', index: 0 }, { page: 'funding_taxes' });
    expect(capture).toHaveBeenCalledWith('wizard_step_viewed', {
      step: 'a',
      index: 0,
      page: 'funding_taxes',
    });
  });

  it('passes sendBeacon transport as the third argument only when beacon is true', () => {
    const capture = vi.fn();
    g.window = { posthog: { capture } };
    track('wizard_abandoned', { last_step: 's' }, { beacon: true });
    expect(capture.mock.calls[0]).toEqual(['wizard_abandoned', { last_step: 's' }, { transport: 'sendBeacon' }]);
    track('wizard_abandoned', { last_step: 's' }, { beacon: false });
    expect(capture.mock.calls[1]).toHaveLength(2);
    track('wizard_abandoned', { last_step: 's' }, {});
    expect(capture.mock.calls[2]).toHaveLength(2);
    track('wizard_abandoned', { last_step: 's' });
    expect(capture.mock.calls[3]).toHaveLength(2);
  });

  it('adds no page property when page is an empty string', () => {
    const capture = vi.fn();
    g.window = { posthog: { capture } };
    track('wizard_abandoned', { last_step: 's' }, { page: '' });
    expect(capture).toHaveBeenCalledWith('wizard_abandoned', { last_step: 's' });
    expect(capture.mock.calls[0]![1]).not.toHaveProperty('page');
  });

  it('does not mutate the properties object passed in', () => {
    const capture = vi.fn();
    g.window = { posthog: { capture } };
    const props = { step: 'a', index: 1 };
    track('wizard_step_viewed', props, { page: 'combiner' });
    expect(props).toEqual({ step: 'a', index: 1 });
    expect(capture.mock.calls[0]![1]).not.toBe(props);
  });
});

describe('trackWith', () => {
  it('sends to the injected sink with page and beacon', () => {
    const sink = vi.fn();
    const t = trackWith(sink);
    t('legal_words_opened', { row: 'r', kind: 'law' }, { page: 'combiner', beacon: true });
    expect(sink).toHaveBeenCalledWith('legal_words_opened', { row: 'r', kind: 'law', page: 'combiner' }, true);
  });

  it('passes beacon false and unchanged props when options are absent', () => {
    const sink = vi.fn();
    const props = { entity: 'x', source: 'wizard' as const };
    trackWith(sink)('district_selected', props);
    expect(sink).toHaveBeenCalledWith('district_selected', { entity: 'x', source: 'wizard' }, false);
  });

  it('does not mutate the properties it is given', () => {
    const sink = vi.fn();
    const props = { entity: 'x', source: 'combiner' as const };
    trackWith(sink)('district_selected', props, { page: 'combiner' });
    expect(props).toEqual({ entity: 'x', source: 'combiner' });
    expect(sink.mock.calls[0]![1]).not.toBe(props);
  });

  it('does not need window', () => {
    delete g.window;
    const sink = vi.fn();
    trackWith(sink)('survey_step_reached', {});
    expect(sink).toHaveBeenCalledTimes(1);
  });
});
