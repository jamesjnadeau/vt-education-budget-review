/**
 * "Our projection" on the foundation page: the page, its link, the page that link opens, the report
 * and the CSV agree, for a loaded district in budget years 2025, 2026 and 2027, on the real data.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { FOUNDATION_YEARS, type DeflatorRecord } from '@vt-budget/model';

import type { Mode } from './adjusted-mode.ts';
import { cardModel } from './foundation-card.ts';
import { foundationSetOf, type RawParameterSet } from './foundation-params.ts';
import { computeModel, parametersFor, type ModelComputed } from './model-compute.ts';
import { rebuildFoundation } from './report/foundation-rebuild.ts';
import { foundationReport } from './report/foundation-report.ts';
import { foundationReportUrl } from './report/report-links.ts';
import { reportCsv } from './report/report-model.ts';
import { SHARE_PROJECTION_ID, decodeScenario, encodeScenario, type Scenario } from './share-link.ts';
import { districtOffer, projectionOptions, type TownProjections } from './student-projection.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const generated = <T>(name: string): T => JSON.parse(readFileSync(join(HERE, '..', 'generated', name), 'utf8')) as T;
const SETS = generated<RawParameterSet[]>('parameters.json');
const PROJECTIONS = generated<TownProjections>('town-projections.json');
const foundation = { set: foundationSetOf(SETS), series: generated<DeflatorRecord>('deflator.json') };
const live = (year: number, adjusted = false): Mode => ({ kind: 'live', year, adjusted });
const name = (slug: string): string => (slug === 'town/stowe' ? 'Stowe' : slug);

const BOXES: Scenario = {
  'prek-1': '70', 'k5-1': '269', 'g68-1': '173', 'g912-1': '207', 'prek-2': '75', 'k5-2': '267', 'g68-2': '171', 'g912-2': '213',
  'state-placed': '0', econ: '150', el: '8', spending: '16000000', cla: '0.8', 'statewide-avg': '15000',
  'fy2025-spending': '15000000', 'foundation-rate': '1.1', 'foundation-yield': '10000',
};

function run(mode: Mode, projected: boolean): ModelComputed {
  const offer = projected ? districtOffer(PROJECTIONS, { district: 'town/stowe', year: mode.kind === 'live' ? mode.year : 0 }, mode, name) : null;
  if (offer !== null && !offer.ok) throw new Error(offer.reason);
  const computed = computeModel((id) => BOXES[id] ?? '', { mode, parameters: parametersFor(mode, SETS), foundation, estimates: new Map(), projection: offer });
  if (computed === null) throw new Error('no run');
  return computed;
}

const cardTexts = (c: ModelComputed) =>
  FOUNDATION_YEARS.map((y) => {
    const m = cardModel(c.result.compare as NonNullable<typeof c.result.compare>, y, new Set(), projectionOptions(c.result.projection));
    return [m.lines.map((l) => [l.label, l.text]), m.strip, m.students];
  });

describe('districtOffer', () => {
  const why = (counts: Parameters<typeof districtOffer>[1], mode: Mode): string | null => {
    const o = districtOffer(PROJECTIONS, counts, mode, name);
    return o.ok ? null : o.reason;
  };
  it('needs a district, a budget year from 2025 to 2027, and counts of that same year', () => {
    expect(why(null, live(2026))).toBe('Load a district first to use our projection.');
    expect(why({ district: 'town/stowe', year: 2026 }, live(2026))).toBeNull();
    expect(why({ district: 'town/stowe', year: 2026 }, live(2026, true))).toBeNull();
    expect(why({ district: 'town/stowe', year: 2028 }, live(2028))).toBe('Our projection works with budget years 2025 to 2027.');
    expect(why({ district: 'town/stowe', year: 2026 }, { kind: 'example' })).toBe('Our projection works with budget years 2025 to 2027.');
    expect(why({ district: 'town/stowe', year: 2026 }, live(2027))).toBe('The student counts here are for FY2026. Load the district for FY2027 to use our projection.');
    expect(why({ district: 'town/ferdinand', year: 2026 }, live(2026))).toBe('We have no projection for town/ferdinand.');
  });
});

describe('the math', () => {
  for (const mode of [live(2025), live(2026), live(2026, true), live(2027)]) {
    const label = `FY${mode.kind === 'live' ? `${mode.year}${mode.adjusted ? ' adjusted' : ''}` : ''}`;
    it(`${label}: changes the new formula and nothing under today's law`, () => {
      const [off, on] = [run(mode, false), run(mode, true)];
      expect(on.result.roots.map((n) => n.value)).toEqual(off.result.roots.map((n) => n.value));
      expect(on.rate.billedRate.value).toBe(off.rate.billedRate.value);
      expect(off.result.projection).toBeNull();
      const y = on.result.compare?.years[2034];
      expect(y?.longTermMembership.value).toBeLessThan(off.result.compare?.years[2034].longTermMembership.value as number);
      expect(cardTexts(on)[0]?.[2]).not.toBeNull();
    });
  }
});

describe('the link', () => {
  it('names the district, so a link for any budget year can bring the projection back', () => {
    expect(encodeScenario({ 'parameter-mode': '2027', [SHARE_PROJECTION_ID]: 'town/stowe' })).toBe('mode=2027&proj=town%2Fstowe');
    expect(decodeScenario('?mode=2027&proj=town/stowe')[SHARE_PROJECTION_ID]).toBe('town/stowe');
    expect(decodeScenario('?mode=2027&cla=1')).not.toHaveProperty(SHARE_PROJECTION_ID);
  });
});

describe('the report and the CSV', () => {
  const scenario = (year: number, projected: boolean): Scenario => ({ 'parameter-mode': String(year), ...BOXES, ...(projected ? { [SHARE_PROJECTION_ID]: 'town/stowe' } : {}) });
  const open = (year: number, projected: boolean) => {
    const url = foundationReportUrl('https://example.org/model/foundation/report/', scenario(year, projected), new Set(), new Set(), { token: 'x', filled: new Set() });
    const r = rebuildFoundation(new URL(url).search, { sets: SETS, foundation, projections: PROJECTIONS });
    if (r.kind !== 'ran') throw new Error(r.message);
    return r;
  };
  const report = (year: number, projected: boolean) => {
    const r = open(year, projected);
    return foundationReport({
      computed: r.computed, mode: r.mode, set: SETS.find((s) => s.fiscal_year === year) ?? null, foundationSet: foundation.set, scenario: r.scenario,
      estimates: r.estimates, filled: r.filled, district: null, districtName: null, link: 'https://example.org/model/foundation/', dataBuilt: '2026-12-26', linkToken: null, now: new Date(2026, 11, 26),
    });
  };

  for (const year of [2025, 2026, 2027]) {
    it(`FY${year}: show the page’s own figures in all five years`, () => {
      expect(cardTexts(open(year, true).computed)).toEqual(cardTexts(run(live(year), true)));
      expect(cardTexts(open(year, false).computed)).toEqual(cardTexts(run(live(year), false)));
    });
  }

  it('fall back to today’s counts for a link we cannot project', () => {
    const r = rebuildFoundation('?mode=2026&proj=town/nowhere&spending=1', { sets: SETS, foundation, projections: PROJECTIONS });
    if (r.kind !== 'ran') throw new Error(r.message);
    expect(r.computed.result.projection).toBeNull();
  });

  it('list projected students and the range for each year, and say whose numbers they are, only when it is on', () => {
    const on = report(2026, true);
    const students = on.lines.filter((l) => l.item.startsWith('Projected students'));
    expect(students).toHaveLength(15);
    expect(students.every((l) => l.section === 'town' && l.ticked && l.value !== '')).toBe(true);
    const card = cardModel(run(live(2026), true).result.compare as never, 2034, new Set(), projectionOptions(run(live(2026), true).result.projection)).students;
    expect(card?.main).toContain(`about ${students[12]?.shown} (`);
    expect(card?.range).toContain(`between ${students[13]?.shown} and ${students[14]?.shown}.`);
    expect(on.lines.find((l) => l.note.startsWith('the floor'))?.note).toContain('higher or lower from 2031 to 2033');
    expect(on.lines.map((l) => l.note).join('\n')).toContain('Our projection, not the State’s');
    expect(reportCsv(on)).toContain('Projected students, high end of the likely range');
    const off = report(2026, false);
    expect(off.lines.some((l) => /projection|Projected/i.test(`${l.item} ${l.note}`))).toBe(false);
  });

  it('use no “at least” on projected money', () => {
    const money = report(2026, true).lines.filter((l) => l.section === 'headline' || (l.section === 'town' && l.year !== null));
    for (const l of money) expect(`${l.item} ${l.note}`, l.item).not.toMatch(/at least|at most/);
    expect(report(2026, false).lines.some((l) => l.item === 'The State would pay at least')).toBe(true);
  });
});

describe('the page', () => {
  it('has the switch on the foundation page only', () => {
    const page = readFileSync(join(HERE, '..', 'components', 'ModelWizardPage.astro'), 'utf8');
    expect(page).toContain("{page === 'foundation_best_guess' && <StudentSource slot=\"student-source\" idPrefix=\"foundation\" linked />}");
  });
});
