import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { collectParameters, type CalcNode, type DeflatorRecord } from '@vt-budget/model';

import { resultNotice } from '../combiner-lower-limit.ts';
import { resultRows } from '../combiner-result.ts';
import { encodeCombiner, type CombinerShareState } from '../combiner-share.ts';
import { rateText, type CombinerData } from '../combiner-view.ts';
import { loadLowerLimitFixture } from '../fixtures/combiner-lower-limit-fixture.ts';
import { FOUNDATION_FILE, homesteadBaseRate, liveSets, publishedStatewideAverage, toParameterSet, type RawParameterSet } from '../model-tool.ts';
import { rebuildCombiner, type CombinerStarts } from './combiner-rebuild.ts';
import { combinerOrigins, combinerReport, type CombinerReportInput } from './combiner-report.ts';
import { FIXTURE_DATA, FIXTURE_SPENDING, linkState } from './fixtures.ts';
import { reportMarkup } from './report-markup.ts';
import { reportCsv, showsNumber, type ReportLine, type ReportModel } from './report-model.ts';

const generated = (name: string): string => fileURLToPath(new URL(`../../generated/${name}`, import.meta.url));
const SETS = JSON.parse(readFileSync(generated('parameters.json'), 'utf8')) as RawParameterSet[];
const SERIES = JSON.parse(readFileSync(generated('deflator.json'), 'utf8')) as DeflatorRecord;
const NOW = new Date(2026, 11, 19, 10, 0);
const SLUG = /(?<![\w-])(town|ud|su)\/[a-z0-9-]+/;
const RANK_WORDS = /saving|\bbest\b|\brank|\bscor(e|ing)\b/i;

/** The live page's state for a link: every box the page fills, as it holds it. */
const RUNNABLE = { statePlaced: '0', povertyEstimate: true, elEstimate: true } as const;

/** A copy of the build's sets with one foundation entry not checked. */
function blockedSets(): RawParameterSet[] {
  return SETS.map((s) =>
    s.file !== undefined && FOUNDATION_FILE.test(s.file)
      ? { ...s, parameters: s.parameters.map((p, i) => (i === 0 ? { ...p, citation: { ...p.citation, verified: false } } : p)) }
      : s,
  );
}

function run(state: Partial<CombinerShareState>, opts: { sets?: RawParameterSet[]; series?: DeflatorRecord | null; data?: CombinerData; ticks?: (all: Set<string>) => Set<string> } = {}): { model: ReportModel; input: CombinerReportInput } {
  const s = linkState({ ...RUNNABLE, ...state });
  const data = opts.data ?? FIXTURE_DATA;
  const spending = opts.data === undefined ? FIXTURE_SPENDING : {};
  const rebuilt = rebuildCombiner(`?${encodeCombiner(s)}`, { data, sets: opts.sets ?? SETS, spending, series: opts.series === undefined ? SERIES : opts.series });
  if (rebuilt.kind !== 'ran') throw new Error(`did not run: ${rebuilt.message}`);
  const input: CombinerReportInput = {
    state: rebuilt.state,
    data,
    result: rebuilt.result,
    towns: rebuilt.towns,
    ticks: opts.ticks ? opts.ticks(rebuilt.ticks) : rebuilt.ticks,
    foundation: rebuilt.foundation,
    set: rebuilt.set,
    foundationSet: rebuilt.foundationSet,
    starts: rebuilt.starts,
    link: 'https://example.org/combiner/?y=2026',
    dataBuilt: '2026-12-18',
    linkToken: null,
    now: NOW,
  };
  return { model: combinerReport(input), input };
}

const of = (model: ReportModel, section: string, item?: string): ReportLine[] =>
  model.lines.filter((l) => l.section === section && (item === undefined || l.item === item));

const ALL = ['town/alpha', 'ud/beta-1', 'ud/withheld-2'];

describe('combinerReport', () => {
  it('town lines cover every town; the report flags only the ticked ones', () => {
    const { model, input } = run({});
    const rates = of(model, 'town', 'Rate if combined');
    expect(rates.map((l) => l.town)).toEqual(input.result.towns.map((r) => (r.town === 'town/alpha' ? 'Alpha' : r.town === 'town/beta' ? 'Beta' : 'Gamma')));
    const shown = new Set(resultRows(input.result.towns, input.towns, input.ticks).map((r) => r.town));
    expect(rates.map((l) => l.ticked)).toEqual(input.result.towns.map((r) => shown.has(r.town)));
    const one = run({}, { ticks: (all) => new Set([...all].filter((t) => t !== 'town/beta')) }).model;
    const flags = (m: ReportModel) => of(m, 'town', 'Rate if combined').map((l) => [l.town, l.ticked]);
    expect(flags(one)).toEqual(flags(model).map(([t, f]) => [t, t === 'Beta' ? false : f]));
    expect(one.shownTowns).toBe('Showing 2 of 3 towns. Change this in “Which towns do you want to see?”');
    expect(model.shownTowns).toBeNull();
  });

  it('writes no Rate today or Change line when no town has a rate today', () => {
    const { model, input } = run({});
    expect(input.result.towns.every((r) => r.today === null)).toBe(true);
    expect(of(model, 'town', 'Rate today')).toEqual([]);
    expect(of(model, 'town', 'Change')).toEqual([]);
  });

  it('a town that cannot be worked out has no value and gives the reason in names', () => {
    const { model } = run({});
    const gamma = of(model, 'town', 'Rate if combined').find((l) => l.town === 'Gamma');
    expect(gamma?.value).toBe('');
    expect(gamma?.shown).toBe(rateText(null));
    expect(gamma?.whyBlank).not.toBe('');
    expect(gamma?.whyBlank).not.toMatch(SLUG);
    const cla = of(model, 'town', 'Common level of appraisal').find((l) => l.town === 'Gamma');
    expect(cla).toMatchObject({ value: '', whyBlank: 'none on file', shown: 'none on file' });
  });

  it('tags every lower-limit rate in the CSV and the report', () => {
    const { model, input } = run({ districts: ALL, lowerLimits: true });
    expect(input.result.lowerLimits.length).toBeGreaterThan(0);
    const worked = of(model, 'town', 'Rate if combined').filter((l) => l.value !== '');
    expect(worked.length).toBeGreaterThan(0);
    for (const l of worked) expect(l.status).toBe('lower limit estimate');
    expect(of(model, 'about').map((l) => l.note)).toContain(resultNotice(input.result.lowerLimits));
    const csv = reportCsv(model);
    expect(csv.split('\n').filter((row) => row.startsWith('town,Rate if combined,') && /,\d+\.\d{4},/.test(row)).every((row) => row.includes('lower limit estimate'))).toBe(true);
  });

  it('tags lower limits on a study group run with the lowest counts (frozen FY2026 inputs)', () => {
    // Since #161 the combiner uses AOE's long-term counts for every district, so no real
    // group runs on lowest counts any more. The check runs on the frozen copy of the inputs
    // the switch had before that change (fixtures/combiner-lower-limit-fixture.ts), as #161
    // did for its own lowest-counts tests. The checks themselves are unchanged.
    const data: CombinerData = loadLowerLimitFixture();
    // The group in the copy with the most towns on the lowest counts.
    let best: { model: ReportModel; input: CombinerReportInput } | null = null;
    for (const g of data.groupings) {
      try {
        const r = run({ districts: g.members, lowerLimits: true }, { data });
        if (best === null || r.input.result.towns.length > best.input.result.towns.length) best = r;
      } catch {
        // A group the page cannot run has no report.
      }
    }
    if (best === null) throw new Error('no real group runs');
    const { model, input } = best;
    for (const item of ['Rate if combined', 'Common level of appraisal']) expect(of(model, 'town', item)).toHaveLength(input.result.towns.length);
    let tagged = 0;
    of(model, 'town', 'Rate if combined').forEach((l, i) => {
      const node = input.result.towns[i]?.pooled?.billedRate;
      if (l.value === '' || node === undefined) return;
      const lower = node.blockers.some((b) => b.kind === 'lower_limit_input');
      expect(l.status === 'lower limit estimate', `${l.town}`).toBe(lower);
      if (lower) tagged += 1;
    });
    expect(tagged).toBeGreaterThan(0);
  }, 60_000);

  it('every value has a number beside it on the page', () => {
    const runs = [
      run({}),
      run({ districts: ALL, lowerLimits: true }),
      run({ fyield: '' }),
      run({ fyield: '9000' }),
      run({}, { sets: SETS.filter((s) => s.file === undefined || !FOUNDATION_FILE.test(s.file)) }),
      run({}, { sets: blockedSets() }),
      run({}, { series: null }),
    ];
    for (const { model } of runs) {
      for (const l of model.lines) expect(l.value === '' || showsNumber(l.shown), `${l.section} ${l.item} ${l.shown}`).toBe(true);
      for (const l of model.lines) if (l.value === '' && l.shown !== l.note && l.section !== 'about') expect(l.whyBlank === '' && l.note === '' && l.shown !== '', `${l.item}`).toBe(false);
    }
    expect(of(runs[4]?.model as ReportModel, 'new_formula')).toEqual([]);
    expect(of(runs[3]?.model as ReportModel, 'new_formula').some((l) => l.value !== '')).toBe(true);
  });

  it('exports no digit from a blocked card', () => {
    for (const opts of [{ sets: blockedSets() }, { series: null }]) {
      const { model } = run({ fyield: '9000' }, opts);
      const card = of(model, 'new_formula');
      expect(card.length).toBeGreaterThan(0);
      const word = 'sets' in opts ? 'blocked: not checked yet' : 'blocked: price data missing';
      for (const l of card) {
        expect(l.value).toBe('');
        expect(l.status).toBe(word);
        expect(l.whyBlank).not.toBe('');
      }
    }
  });

  it('never exports the published rate', () => {
    const { model } = run({});
    for (const l of model.lines) {
      expect(l.item).not.toMatch(/published/i);
      expect(l.value).not.toBe('1.5000');
    }
  });

  it('guards a typed school name that starts like a formula', () => {
    const { model } = run({ school: '=HYPERLINK("x")', schoolIn: 'town/alpha', enrollment: '40' });
    const csv = reportCsv(model);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    const school = model.lines.find((l) => l.item === 'Small school name');
    expect(school?.section).toBe('typed');
    expect(model.lines.find((l) => l.item === 'District the small school is in')?.note).toBe('Alpha');
  });

  it('origins', () => {
    const set = liveSets(SETS).find((s) => s.fiscal_year === 2026) as RawParameterSet;
    const starts: CombinerStarts = { publishedAverage: publishedStatewideAverage(set), baseRate: homesteadBaseRate(toParameterSet(set)), spending: FIXTURE_SPENDING };
    const full = (over: Partial<CombinerShareState>) => ({ ...linkState({ factor: '1', act84: '0', avg: String(starts.publishedAverage), poverty: '50' }), ...over });
    expect(combinerOrigins(full({}), FIXTURE_DATA, starts)['combiner-factor']).toBe('start');
    expect(combinerOrigins(full({ factor: '0.95' }), FIXTURE_DATA, starts)['combiner-factor']).toBe('typed');
    expect(combinerOrigins(full({}), FIXTURE_DATA, starts)['combiner-avg']).toBe('state');
    expect(combinerOrigins(full({ avg: '1' }), FIXTURE_DATA, starts)['combiner-avg']).toBe('typed');
    expect(combinerOrigins(full({}), FIXTURE_DATA, starts)['combiner-poverty']).toBe('typed');
    expect(combinerOrigins(full({}), FIXTURE_DATA, starts)['combiner-school']).toBeNull();
    // Alpha and Beta publish every lunch count: an estimate. Beta withholds an English learner count: a lower limit.
    expect(combinerOrigins(full({ povertyEstimate: true }), FIXTURE_DATA, starts)['combiner-poverty']).toBe('estimate');
    expect(combinerOrigins(full({ el: '6', elEstimate: true, lowerLimits: true }), FIXTURE_DATA, starts)['combiner-el']).toBe('lower_limit');
  });

  it('puts typed boxes under typed and the rest under State figures', () => {
    const { model } = run({ factor: '0.95' });
    expect(of(model, 'typed').map((l) => l.item)).toContain('Spending factor');
    expect(of(model, 'state').map((l) => l.item)).toEqual(expect.arrayContaining(['Statewide average spending per weighted student', 'Act 84 rate decrease']));
    expect(of(model, 'state').find((l) => l.item === 'Students from lower-income homes')?.from).toBe("estimate from the State's counts");
  });

  it('no slug and no ranking word anywhere', () => {
    for (const { model } of [run({}), run({ districts: ALL, lowerLimits: true }), run({ fyield: '9000' })]) {
      for (const l of model.lines) {
        for (const field of [l.item, l.district, l.town, l.status, l.from, l.whyBlank, l.note, l.source, l.shown]) {
          expect(field, `${l.section} ${l.item}`).not.toMatch(SLUG);
          expect(field, `${l.section} ${l.item}`).not.toMatch(RANK_WORDS);
        }
      }
    }
  });

  it('law lines are unique by key and each source is a statute', () => {
    const { model, input } = run({ fyield: '9000' });
    const law = of(model, 'law');
    const roots: CalcNode[] = [input.result.pooled.perPupil, ...input.result.townTrees.map((t) => t.pooled.billedRate)];
    const keys = new Set(roots.flatMap((r) => collectParameters(r).map((p) => p.key)));
    expect(law.length).toBeGreaterThanOrEqual(keys.size);
    expect(new Set(law.map((l) => `${l.item}|${l.source}|${l.value}`)).size).toBe(law.length);
    for (const l of law) {
      expect(l.source).not.toBe('');
      expect(l.status).toMatch(/^(checked by a person|not checked yet)/);
    }
  });

  it('its printed report shows only the ticked towns, tags lower limits, and names no slug', () => {
    const { model } = run({ districts: ALL, lowerLimits: true }, { ticks: (all) => new Set([...all].filter((t) => t !== 'town/beta')) });
    const html = reportMarkup(model);
    const text = html.replace(/<[^>]+>/g, ' ');
    const towns = html.slice(html.indexOf('>Town by town</h2>'), html.indexOf('>Numbers you typed</h2>'));
    expect(towns).toContain('>Alpha<');
    expect(towns).not.toContain('>Beta<');
    expect(towns).toMatch(/\$\d\.\d{4} \(lower limit estimate\)/);
    expect(text).not.toMatch(SLUG);
    expect(text).not.toMatch(RANK_WORDS);
    expect(text).not.toContain('has not yet signed off');
  });
});
