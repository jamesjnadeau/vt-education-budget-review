/** The card on projected student counts ("Our projection"). Without them, foundation-card.test.ts holds every word as it was. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  FOUNDATION_YEARS,
  buildFoundation,
  createContext,
  exampleDeflator,
  exampleFoundationParameters,
  input,
  type FoundationResult,
  type FoundationYear,
} from '@vt-budget/model';

import { COMBINER_CARD_OPTIONS } from './combiner-foundation.ts';
import { cardModel, type CardModel, type CardOptions } from './foundation-card.ts';
import { showsCompareMath } from './foundation-card-view.ts';

function build(spending: number): FoundationResult {
  const ctx = createContext(exampleFoundationParameters());
  const n = (label: string, value: number, unit: 'pupils' | 'usd' | 'ratio' | 'rate_per_100' = 'pupils') => input(ctx, label, value, unit);
  return buildFoundation(ctx, {
    longTermMembership: n('Long-term membership', 1000),
    prekindergartenMembership: n('Prekindergarten membership', 50),
    povertyCount: n('Poverty count', 200),
    englishLearnerCount: n('English learners', 20),
    spending: n('Education spending', spending, 'usd'),
    claDivisor: n('Divisor', 0.9, 'ratio'),
    currentEqualizedRate: n('Equalized rate', 1.2, 'rate_per_100'),
    currentBilledRate: n('Billed rate', 1.3333, 'rate_per_100'),
    boxes: { fy2025Spending: 12_000_000, statewideRate: 1, supplementalYield: 10_000 },
    series: exampleDeflator(),
    studentFactor: { 2030: 0.95, 2031: 0.94, 2032: 0.93, 2033: 0.92, 2034: 0.9 },
  });
}

const LINES = { main: 'Students in 2034: about 900 (1,000 today)', range: 'Likely between 840 and 960.', rangeOnly: false };
const model = (year: FoundationYear, spending = 12_000_000, options: CardOptions = {}): CardModel =>
  cardModel(build(spending), year, new Set(), { projection: () => LINES, ...options });
const line = (m: CardModel, id: string) => m.lines.find((l) => l.id === id);
describe('the floor the card leaves out', () => {
  it('could move 2031 to 2033 either way on projected students, and keeps its words on today’s counts', () => {
    const floor = (m: CardModel) => m.omissions.find((o) => o.startsWith('the floor'));
    expect(floor(model(2032))).toContain('higher or lower from 2031 to 2033');
    expect(floor(cardModel(build(12_000_000), 2032, new Set(), {}))).toContain('the 2031 to 2033 payments lower');
    expect(model(2032).omissions).toHaveLength(6);
  });
});

const PROJECTION_NOTE = 'This uses the middle of our projection, so the real number could be higher or lower.';

describe('the card on projected students', () => {
  it('drops “at least” and “at most” from every dollar line, in every year', () => {
    for (const spending of [12_000_000, 30_000_000]) {
      for (const year of FOUNDATION_YEARS) {
        const m = model(year, spending);
        for (const id of ['payment', 'extra_spending', 'limit']) {
          expect(line(m, id)?.direction, `${year} ${id}`).toBeNull();
          expect(line(m, id)?.label, `${year} ${id}`).not.toMatch(/at least|at most/);
        }
      }
    }
  });

  it('says on the payment that it could go either way, in place of the floor’s one-way note', () => {
    for (const year of FOUNDATION_YEARS) {
      const m = model(year);
      expect(line(m, 'payment')?.note).toBe(PROJECTION_NOTE);
      expect(line(m, 'extra_spending')?.note).toBeNull();
    }
  });

  it('still says when spending is over the limit', () => {
    const extra = line(model(2034, 30_000_000), 'extra_spending');
    expect(extra?.label).toBe('Spending above that, capped at the new formula’s limit');
    expect(extra?.note).toContain('more than the new formula would let voters approve');
  });

  it('says the budget stays the same while students change', () => {
    expect(model(2034).dollarsNote).toContain('We assume your budget stays the same in those dollars, even as the number of students changes.');
    const combiner = model(2034, 12_000_000, COMBINER_CARD_OPTIONS);
    expect(combiner.dollarsNote).toContain('We assume the combined district’s budget stays the same in those dollars, even as the number of students changes.');
    expect(line(combiner, 'payment')?.label).toBe('The State would pay the combined district');
  });

  it('carries the student lines for its year', () => {
    const asked: FoundationYear[] = [];
    const m = cardModel(build(12_000_000), 2031, new Set(), { projection: (y) => (asked.push(y), LINES) });
    expect([asked, m.students]).toEqual([[2031], LINES]);
    expect(cardModel(build(12_000_000), 2031, new Set()).students).toBeNull();
  });

  it('hides the math for a group too small for one number, and says why', () => {
    expect(showsCompareMath(model(2034))).toBe(true);
    const small = model(2034, 12_000_000, { projection: () => ({ ...LINES, rangeOnly: true }) });
    expect(showsCompareMath(small)).toBe(false);
    expect(small.mathNote).toBe('We do not show the math here. It would need one number of students, and this group is too small for that.');
  });

  it('keeps the “at least this much” sentence right under the strip, where the view finds it to hide it', () => {
    const card = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'components', 'FoundationCard.astro'), 'utf8');
    const after = card.slice(card.indexOf('<div class="foundation-strip-box">'));
    expect(after.slice(after.indexOf('</div>') + 6).trim()).toMatch(/^<p class="foundation-small">The 2030 and 2034 payments are at least this much\./);
  });
});
