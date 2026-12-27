/** "Our projection" on Combine districts: the link, the builds, the switch's rules, and page = report = CSV. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { FOUNDATION_YEARS, type DeflatorRecord } from '@vt-budget/model';

import { combinerCardOptions, foundationForTowns } from './combiner-foundation.ts';
import { combinerBoxValues, step9View } from './combiner-result.ts';
import { combinerOpeningStep, decodeCombiner, encodeCombiner } from './combiner-share.ts';
import { cardModel } from './foundation-card.ts';
import type { RawParameterSet } from './foundation-params.ts';
import type { CombinerData } from './combiner-view.ts';
import { rebuildCombiner, type CombinerSpending } from './report/combiner-rebuild.ts';
import { combinerReport } from './report/combiner-report.ts';
import { linkState } from './report/fixtures.ts';
import { reportCsv } from './report/report-model.ts';
import { offerProjection, sourceState, studentsLine, type ProjectionOffer, type TownProjections } from './student-projection.ts';

const generated = <T>(name: string): T => JSON.parse(readFileSync(fileURLToPath(new URL(`../generated/${name}`, import.meta.url)), 'utf8')) as T;
const DATA = generated<CombinerData>('combiner.json');
const SETS = generated<RawParameterSet[]>('parameters.json');
const SERIES = generated<DeflatorRecord>('deflator.json');
const PROJECTIONS = generated<TownProjections>('town-projections.json');
const SPENDING = generated<{ spending: CombinerSpending }>('resolved-adm.json').spending;
const POOL = ['town/stowe', 'ud/elmore-morristown-90'];
const SMALL = ['town/stannard', 'town/ira'];

const ok = (o: ProjectionOffer): Extract<ProjectionOffer, { ok: true }> => {
  if (!o.ok) throw new Error(o.reason);
  return o;
};
const offerFor = (districts: string[]) => ok(offerProjection(PROJECTIONS, districts, 2026, (s) => s));
const rebuild = (districts: string[], projected: boolean) => {
  const state = linkState({ districts, ...(projected ? { projected: true as const } : {}) });
  const r = rebuildCombiner(`?${encodeCombiner(state)}`, { data: DATA, sets: SETS, spending: SPENDING, series: SERIES, projections: PROJECTIONS });
  if (r.kind !== 'ran') throw new Error(r.message);
  return r;
};
const report = (districts: string[], projected: boolean) => {
  const r = rebuild(districts, projected);
  return combinerReport({
    state: r.state, data: DATA, result: r.result, towns: r.towns, ticks: r.ticks, foundation: r.foundation, set: r.set,
    foundationSet: r.foundationSet, starts: r.starts, link: 'https://example.org/combiner/?y=2026', dataBuilt: '2026-12-26', linkToken: null, now: new Date(2026, 11, 26),
  });
};

describe('the link', () => {
  const known = new Set(['town/a', 'town/b']);
  it('carries proj=1 only when our projection is on, after the lower-limit switch', () => {
    const base = { year: 2026, districts: ['town/a', 'town/b'], factor: '', act84: '', density: '' };
    expect(encodeCombiner(base)).not.toContain('proj');
    expect(encodeCombiner({ ...base, lowerLimits: true, projected: true, frate: '1' })).toMatch(/lower=1&proj=1&frate=1$/);
  });

  it('decodes it back, and leaves every other link’s state as it was', () => {
    expect(decodeCombiner('?d=town/a&proj=1', known).state.projected).toBe(true);
    for (const q of ['?d=town/a', '?d=town/a&proj=0', '?d=town/a&proj=yes']) expect('projected' in decodeCombiner(q, known).state).toBe(false);
  });

  it('opens at the new-formula step when it is all the link adds, like that step’s boxes', () => {
    const ids = ['start', 'districts', 'result', 'compare'];
    expect(combinerOpeningStep('?y=2026&proj=1', '', ids)).toBe(combinerOpeningStep('?y=2026&fyield=1', '', ids));
  });
});

describe('sourceState', () => {
  const offer = offerFor(POOL);
  it('uses the projection only when it was asked for and there is one', () => {
    expect(sourceState(true, offer)).toEqual({ projected: true, disabled: false, status: '', offer });
    expect(sourceState(false, offer)).toEqual({ projected: false, disabled: false, status: '', offer: null });
  });
  it('goes back to today’s counts, says why, and cannot be picked when there is none', () => {
    const refused = { ok: false, reason: 'We have no projection for Ferdinand.' } as const;
    for (const wanted of [true, false]) {
      expect(sourceState(wanted, refused)).toEqual({ projected: false, disabled: true, status: 'We have no projection for Ferdinand.', offer: null });
    }
  });
});

describe('the builds', () => {
  it('give every town and the district the same projected students', () => {
    const r = rebuild(POOL, true);
    const built = r.foundation;
    if (!built?.district) throw new Error('no build');
    const offer = offerFor(POOL);
    const today = r.result.pooled.membership.longTermMembership.value as number;
    for (const y of FOUNDATION_YEARS) {
      for (const f of [built.district, ...built.towns.map((t) => t.foundation)]) {
        expect(f.years[y].longTermMembership.value).toBeCloseTo(today * offer.factor[y], 6);
      }
    }
  });

  it('page and report match, in all five years', () => {
    const r = rebuild(POOL, true);
    const box: Record<string, string | undefined> = { 'combiner-fy2025': r.state.fy2025, 'combiner-frate': r.state.frate, 'combiner-fyield': r.state.fyield };
    const page = foundationForTowns(r.result, { boxes: combinerBoxValues((id) => box[id] ?? '', r.starts.baseRate), series: SERIES, projection: offerFor(POOL) });
    const texts = (f: NonNullable<typeof r.foundation>) =>
      FOUNDATION_YEARS.map((y) => {
        const m = cardModel(f.district as NonNullable<typeof f.district>, y, new Set(), combinerCardOptions(f));
        return [m.lines.map((l) => [l.label, l.text]), m.strip, m.students];
      });
    expect(texts(r.foundation as NonNullable<typeof r.foundation>)).toEqual(texts(page));
    expect(texts(page)[0]?.[2]).not.toBeNull();
  });

  it('leave a link without it exactly as before', () => {
    const r = rebuild(POOL, false);
    expect(r.foundation?.projection).toBeUndefined();
    const y = r.foundation?.district?.years;
    expect(y?.[2030].longTermMembership).toBe(y?.[2034].longTermMembership);
  });

  it('change no rate under today’s rules', () => {
    const rates = (on: boolean) => rebuild(POOL, on).result.townTrees.map((t) => t.pooled.billedRate.value);
    expect(rates(true)).toEqual(rates(false));
  });

  it('reach the card on step 9', () => {
    const r = rebuild(POOL, true);
    const view = step9View({ kind: 'ran', result: r.result, noTown: '' }, r.foundation, r.foundation?.towns[0]?.town ?? null, 2034, new Set());
    if (view.kind !== 'card') throw new Error(view.kind);
    expect(view.model.students?.main).toMatch(/^Students in 2034: about [\d,]+ \([\d,]+ today\)$/);
  });
});

describe('the report and the CSV', () => {
  const items = (districts: string[], projected: boolean) => report(districts, projected).lines.filter((l) => /^Projected students/.test(l.item));

  it('list projected students and the likely range for each year, only when it is on', () => {
    expect(items(POOL, false)).toEqual([]);
    const on = items(POOL, true);
    expect(on.map((l) => [l.year, l.item]).slice(0, 3)).toEqual([
      [2030, 'Projected students'],
      [2030, 'Projected students, low end of the likely range'],
      [2030, 'Projected students, high end of the likely range'],
    ]);
    expect(on).toHaveLength(15);
    // The page's own rounded counts, in the report and the CSV alike.
    const today = rebuild(POOL, true).result.pooled.membership.longTermMembership.value as number;
    const page = studentsLine(offerFor(POOL), 2034, today);
    expect(`${page.main} ${page.range}`).toContain(`about ${on[12]?.shown} (`);
    expect(page.range).toContain(`between ${on[13]?.shown} and ${on[14]?.shown}.`);
    for (const l of on) expect(Number(l.value)).toBe(Number(l.shown.replace(',', '')));
    expect(reportCsv(report(POOL, true))).toContain('Projected students, low end of the likely range');
  });

  it('say it is ours, and what it cannot see', () => {
    const words = report(POOL, true).lines.map((l) => l.note).join('\n');
    expect(words).toContain('Our projection, not the State’s');
    expect(words).toContain('new homes');
    expect(report(POOL, false).lines.map((l) => l.note).join('\n')).not.toContain('Our projection');
  });

  it('give a group under 100 students a range and no single number', () => {
    const mids = items(SMALL, true).filter((l) => l.item === 'Projected students');
    expect(mids).toHaveLength(5);
    for (const l of mids) {
      expect(l.value).toBe('');
      expect(l.whyBlank).toBe('This is too few students for one number. Small groups are hard to project.');
    }
    expect(items(SMALL, true).filter((l) => l.value !== '')).toHaveLength(10);
  });

  it('do not say which way the floor moves a year it could move either way', () => {
    const floor = (on: boolean) => report(POOL, on).lines.find((l) => l.section === 'leaves_out' && l.note.startsWith('the floor'))?.note;
    expect(floor(true)).toContain('higher or lower from 2031 to 2033');
    expect(floor(false)).toContain('the 2031 to 2033 payments lower');
  });

  it('use no “at least” on projected money', () => {
    const money = report(POOL, true).lines.filter((l) => l.section === 'new_formula');
    expect(money.length).toBeGreaterThan(15);
    for (const l of money) expect(`${l.item} ${l.note}`, l.item).not.toMatch(/at least|at most/);
  });
});
