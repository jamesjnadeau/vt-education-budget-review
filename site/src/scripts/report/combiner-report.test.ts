import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { SHARED_TOWN_TODAY_NOTE, collectParameters, type CalcNode, type DeflatorRecord } from '@vt-budget/model';

import { resultNotice } from '../combiner-lower-limit.ts';
import { resultRows, sharedTodayLine } from '../combiner-result.ts';
import { encodeCombiner, type CombinerShareState } from '../combiner-share.ts';
import { COUNT_MISTAKE_LINK, COUNT_MISTAKE_TEXT, changeText, combinedDensity, rateText, readyPicks, type CombinerData } from '../combiner-view.ts';
import { loadLowerLimitFixture } from '../fixtures/combiner-lower-limit-fixture.ts';
import { FOUNDATION_FILE, homesteadBaseRate, liveSets, publishedStatewideAverage, toParameterSet, type RawParameterSet } from '../model-tool.ts';
import { rebuildCombiner, type CombinerSpending, type CombinerStarts } from './combiner-rebuild.ts';
import { SHARED_TODAY_STATUS, act84SourceLine, combinerOrigins, combinerReport, type CombinerReportInput } from './combiner-report.ts';
import { FIXTURE_DATA, FIXTURE_SHARED, FIXTURE_SPENDING, linkState } from './fixtures.ts';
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

function run(
  state: Partial<CombinerShareState>,
  opts: { sets?: RawParameterSet[]; series?: DeflatorRecord | null; data?: CombinerData; spending?: CombinerSpending; ticks?: (all: Set<string>) => Set<string> } = {},
): { model: ReportModel; input: CombinerReportInput } {
  const s = linkState({ ...RUNNABLE, ...state });
  const data = opts.data ?? FIXTURE_DATA;
  const spending = opts.spending ?? (opts.data === undefined ? FIXTURE_SPENDING : {});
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
/** Epsilon is served by Alpha's and Beta's districts: both picked (Q30), or Beta left out. */
const SHARED_BOTH: Partial<CombinerShareState> = { districts: ['town/alpha', 'ud/beta-1'] };
const SHARED_PART: Partial<CombinerShareState> = { districts: ['town/alpha', 'ud/withheld-2'], lowerLimits: true };
const shared = (state: Partial<CombinerShareState>) => run(state, { data: FIXTURE_SHARED, spending: FIXTURE_SPENDING });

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

  it('a town every serving district joins: its rate if combined, both districts, and why its rate today is blank (Q30)', () => {
    const { model, input } = shared({ ...SHARED_BOTH });
    const row = input.result.towns.find((r) => r.town === 'town/epsilon')!;
    expect(row.todayNote).toBe(SHARED_TOWN_TODAY_NOTE);
    expect(row.pooled).not.toBeNull();
    const rate = of(model, 'town', 'Rate if combined').find((l) => l.town === 'Epsilon')!;
    expect(rate.value).toMatch(/^\d+\.\d{4}$/);
    expect(rate.shown).toBe(rateText(row.pooled));
    expect(rate.status).not.toMatch(/blocked/);
    expect(rate.district).toBe('Alpha and Beta Unified Union School District #1');
    expect(rate.ticked).toBe(true);
    // Its other lines name both districts too; the other towns keep their one district.
    expect(of(model, 'town').filter((l) => l.town === 'Epsilon').map((l) => l.district)).toEqual(['Alpha and Beta Unified Union School District #1', 'Alpha and Beta Unified Union School District #1']);
    expect(of(model, 'town', 'Rate if combined').find((l) => l.town === 'Alpha')?.district).toBe('Alpha');
    // No town has a rate today, so there is no Rate today column; the page's line says why for Epsilon.
    expect(of(model, 'town', 'Rate today')).toEqual([]);
    const line = 'Rate today is left blank for Epsilon. Today this town pays school tax to more than one district.';
    expect(sharedTodayLine(resultRows(input.result.towns, input.towns, input.ticks), FIXTURE_SHARED)).toBe(line);
    expect(of(model, 'town', 'Rate today left blank')).toMatchObject([{ town: '', value: '', note: line, shown: line, ticked: true }]);
    const csv = reportCsv(model).split('\n');
    expect(csv.filter((r) => r.startsWith('town,Rate today left blank,'))).toHaveLength(1);
    expect(csv.find((r) => r.startsWith('town,Rate today left blank,'))).toContain(line);
    expect(csv.find((r) => r.startsWith('town,Rate if combined,') && r.includes(',Epsilon,'))).toContain(`,${rate.value},`);
    const html = reportMarkup(model);
    const towns = html.slice(html.indexOf('>Town by town</h2>'), html.indexOf('>Numbers you typed</h2>'));
    expect(towns).toContain(`<p>${line}</p>`);
    expect(towns.indexOf(line)).toBeLessThan(towns.indexOf('<table'));
    expect(towns).toMatch(/<th scope="row">Epsilon<\/th><td>Alpha and Beta Unified Union School District #1<\/td><td>\$\d\.\d{4}/);
  });

  it('a shared town with one serving district left out still refuses in the report and the CSV', () => {
    const { model, input } = shared({ ...SHARED_PART });
    expect(input.result.towns.find((r) => r.town === 'town/epsilon')?.todayNote).toBeUndefined();
    const rate = of(model, 'town', 'Rate if combined').find((l) => l.town === 'Epsilon')!;
    expect(rate.value).toBe('');
    expect(rate.whyBlank).toBe('not computable yet: rate blends more than one district (Alpha, Beta Unified Union School District #1)');
    expect(rate.district).toBe('Alpha');
    expect(of(model, 'town', 'Rate today left blank')).toEqual([]);
  });

  it('when some town has a rate today, a shared town’s Rate today and Change are blank with its note', () => {
    const { input } = shared({ ...SHARED_BOTH });
    // The fixture's members have no AOE amounts, so no town has a rate today: give Alpha one. (Real pools have
    // rate today since plan 2026-12-19-combiner-rate-today P2; see the real Group 1 test below.)
    const towns = input.result.towns.map((r) => (r.town === 'town/alpha' ? { ...r, today: r.pooled, delta: 0, direction: 'none' as const } : r));
    const model = combinerReport({ ...input, result: { ...input.result, towns } });
    const today = of(model, 'town', 'Rate today');
    expect(today.find((l) => l.town === 'Alpha')?.value).toMatch(/^\d+\.\d{4}$/);
    expect(today.find((l) => l.town === 'Epsilon')).toMatchObject({ value: '', status: SHARED_TODAY_STATUS, whyBlank: SHARED_TOWN_TODAY_NOTE, shown: rateText(null), district: 'Alpha and Beta Unified Union School District #1' });
    expect(of(model, 'town', 'Change').find((l) => l.town === 'Epsilon')).toMatchObject({ value: '', whyBlank: SHARED_TOWN_TODAY_NOTE });
    expect(of(model, 'town', 'Rate if combined').find((l) => l.town === 'Epsilon')?.value).toMatch(/^\d+\.\d{4}$/);
    for (const l of model.lines) expect(l.value === '' || showsNumber(l.shown), `${l.section} ${l.item} ${l.shown}`).toBe(true);
    expect(SHARED_TODAY_STATUS).toBe('left blank: more than one district today');
  });

  it('real Group 1: every ticked town has Rate today and Change lines whose values are numbers the page shows', () => {
    const real = JSON.parse(readFileSync(generated('combiner.json'), 'utf8')) as CombinerData;
    const members = real.groupings.find((g) => g.number === 1)!.members;
    const { model, input } = run({ districts: members, povertyEstimate: false, elEstimate: false }, { data: real });
    const shownRows = resultRows(input.result.towns, input.towns, input.ticks);
    expect(shownRows).toHaveLength(16);
    const today = of(model, 'town', 'Rate today').filter((l) => l.ticked);
    const change = of(model, 'town', 'Change').filter((l) => l.ticked);
    expect(today).toHaveLength(16);
    expect(change).toHaveLength(16);
    shownRows.forEach((row) => {
      const t = today[shownRows.indexOf(row)]!;
      const c = change[shownRows.indexOf(row)]!;
      // The same figure and words the page's table shows.
      expect(t.shown, row.town).toBe(rateText(row.today));
      expect(t.value, row.town).toMatch(/^\d+\.\d{4}$/);
      expect(c.shown, row.town).toBe(changeText(row));
      expect(c.value, row.town).toMatch(/^-?\d+\.\d{4}$/);
    });
    for (const l of model.lines) expect(l.value === '' || showsNumber(l.shown), `${l.section} ${l.item} ${l.shown}`).toBe(true);
  });

  it('the CSV has a Rate today and a Change row per ticked town, and no published rate', () => {
    const real = JSON.parse(readFileSync(generated('combiner.json'), 'utf8')) as CombinerData;
    const members = real.groupings.find((g) => g.number === 1)!.members;
    const { model, input } = run({ districts: members, povertyEstimate: false, elEstimate: false }, { data: real });
    const csv = reportCsv(model).split('\n');
    expect(csv.filter((r) => r.startsWith('town,Rate today,'))).toHaveLength(input.result.towns.length);
    expect(csv.filter((r) => r.startsWith('town,Change,'))).toHaveLength(input.result.towns.length);
    for (const row of input.result.towns) {
      const published = real.towns[row.town]?.published_homestead_rate;
      if (published === null || published === undefined) continue;
      const today = row.today?.billedRate.value ?? null;
      // A published rate may equal the page's own figure to four places; the CSV never carries it as its own line.
      if (today !== null && Math.abs(today - published) < 0.00005) continue;
      expect(csv.join('\n'), row.town).not.toContain(`,${published.toFixed(4)},`);
    }
    // No line is the published rate (the engine's caveat may say the published rate is not the starting point).
    expect(csv.filter((r) => /^[^,]*,[^,]*published/i.test(r))).toEqual([]);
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
    // The copy predates the State's density figures (plan 2026-12-19-combiner-rate-today, P1), so
    // the page would leave its density box blank. Type the figure the page filled when the copy was
    // cut (the Census 2020 count over land), so each group runs as it did then.
    const oldDensity = (members: string[]): string => String(combinedDensity(readyPicks(members, data, 'lower_limits'), data)?.density2020 ?? '');
    // The group in the copy with the most towns on the lowest counts.
    let best: { model: ReportModel; input: CombinerReportInput } | null = null;
    for (const g of data.groupings) {
      try {
        const r = run({ districts: g.members, lowerLimits: true, density: oldDensity(g.members) }, { data });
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
      shared({ ...SHARED_BOTH }),
      shared({ ...SHARED_PART }),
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

  it('names the AOE sparsity file and July 1, 2023 as the density source when the box holds the State figure', () => {
    const { model } = run({});
    const density = of(model, 'state', 'People per square mile');
    expect(density.map((l) => l.value)).toEqual(['25.6']);
    expect(of(model, 'source', 'People per square mile').map((l) => l.note || l.shown)).toEqual([
      'Agency of Education, Schools Sparsity and Population Density 2025: the Census estimate for July 1, 2023, over the towns’ area measured the way the Agency of Education does, including lake water (Census 2023 land and water area)',
    ]);
    const csv = reportCsv(model);
    expect(csv).toContain('July 1, 2023');
    expect(csv).toContain('including lake water');
    expect(csv).not.toMatch(/2020 count and land area/);
  });

  it('calls a density from an old link that differs from the State figure typed', () => {
    // 27.8 is the old Census 2020 figure over land for these towns: a link made before this change carries it.
    for (const density of ['27.8', '33']) {
      const { model } = run({ density });
      expect(of(model, 'typed', 'People per square mile').map((l) => l.value), density).toEqual([density]);
      expect(of(model, 'state', 'People per square mile'), density).toEqual([]);
      expect(of(model, 'source', 'People per square mile'), density).toEqual([]);
    }
    // A link that carries the State figure itself is the State figure.
    expect(of(run({ density: '25.6' }).model, 'state', 'People per square mile')).toHaveLength(1);
  });

  it('leaves a hidden box out of the typed list when every pick has the State’s figures, as a link can carry one', () => {
    const weights = {
      grade: { prekindergarten: 0, grades_6_through_8: 0, grades_9_through_12: 0 },
      poverty: 1, english_learner: 0, sparsity: 0, small_school: 0, ltwadm: 11, source: 'AOE FY2026 weighting file',
    };
    const longTerm = {
      bands: { prekindergarten: 0, kindergarten_through_5: 10, grades_6_through_8: 0, grades_9_through_12: 0 },
      total: 10, fiscal_year: 2026, source: 'AOE FY2026 weighting file', includes_state_placed: true,
    };
    const typedItems = (m: ReportModel) => of(m, 'typed').map((l) => l.item);
    const link = { statePlaced: '3', poverty: '50', povertyEstimate: false, el: '6', elEstimate: false, school: 'Hill School', schoolIn: 'town/alpha', enrollment: '40' };
    // Today's behaviour for picks without them: the entries are listed.
    const HIDDEN = ['State-placed students', 'Students from lower-income homes', 'English learners', 'Small school name', 'Small school enrollment', 'District the small school is in'];
    expect(typedItems(run(link).model)).toEqual(expect.arrayContaining(HIDDEN));
    const data: CombinerData = {
      ...FIXTURE_DATA,
      districts: Object.fromEntries(
        Object.entries(FIXTURE_DATA.districts).map(([slug, d]) => [slug, { ...d, aoe_weights: weights, adm_long_term: longTerm }]),
      ),
    };
    const { model } = run(link, { data, spending: FIXTURE_SPENDING });
    for (const hidden of HIDDEN) expect(typedItems(model), hidden).not.toContain(hidden);
    expect(reportCsv(model)).not.toContain('Hill School');
    // A box that stays on the page is still listed.
    expect(typedItems(model)).toContain('Yield for extra spending');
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

  it('starts the Act 84 box at the largest decrease of the districts combined, and says where it comes from (Act 84 Sec. 3(g)(1))', () => {
    const data: CombinerData = {
      ...FIXTURE_DATA,
      districts: { ...FIXTURE_DATA.districts, 'ud/beta-1': { ...FIXTURE_DATA.districts['ud/beta-1']!, act84_decrease: 0.12 } },
    };
    const { model } = run({}, { data, spending: FIXTURE_SPENDING });
    const box = of(model, 'state', 'Act 84 rate decrease');
    expect(box.map((l) => l.value)).toEqual(['0.12']);
    expect(box[0]?.from).toBe('State figure');
    expect(of(model, 'source', 'Act 84 decrease').map((l) => l.note || l.shown)).toEqual([
      'The largest FY2025 Act 84 decrease of the districts combined (Beta Unified Union School District #1), from the Agency of Education Act 84 tax rate discount worksheet. ' +
        'The law gives a combined district the largest decrease of the districts it joins: 2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17.',
    ]);
    expect(act84SourceLine(['Beta Unified Union School District #1'])).toBe(of(model, 'source', 'Act 84 decrease')[0]?.shown);
    // A link that carries 0 keeps it, and it was typed.
    const typed = run({ act84: '0' }, { data, spending: FIXTURE_SPENDING }).model;
    expect(of(typed, 'typed', 'Act 84 rate decrease').map((l) => l.value)).toEqual(['0']);
    expect(of(typed, 'source', 'Act 84 decrease')).toEqual([]);
    // No district combined has a decrease: 0, where the page starts, as before.
    const none = run({}).model;
    expect(of(none, 'state', 'Act 84 rate decrease').map((l) => [l.value, l.from])).toEqual([['0', 'where the page starts']]);
    expect(of(none, 'source', 'Act 84 decrease')).toEqual([]);
  });

  it('says the State’s weighted counts include the counting mistake, under the student-count source, only when they are used', () => {
    expect(of(run({}).model, 'source', 'Counting mistake')).toEqual([]);
    const path = generated('combiner.json');
    const data = JSON.parse(readFileSync(path, 'utf8')) as CombinerData;
    const members = data.groupings.find((g) => g.number === 13)!.members;
    const { model } = run({ districts: members, povertyEstimate: false, elEstimate: false }, { data, spending: {} });
    const lines = of(model, 'source', 'Counting mistake');
    expect(lines.map((l) => l.shown)).toEqual([`${COUNT_MISTAKE_TEXT} ${COUNT_MISTAKE_LINK} https://example.org/ltwadm-error/`]);
    // Right after the student-count source.
    const sources = of(model, 'source').map((l) => l.item);
    expect(sources.indexOf('Counting mistake')).toBe(sources.indexOf('Student counts') + 1);
    expect(reportCsv(model)).toContain('https://example.org/ltwadm-error/');
  });

  it('puts typed boxes under typed and the rest under State figures', () => {
    const { model } = run({ factor: '0.95' });
    expect(of(model, 'typed').map((l) => l.item)).toContain('Spending factor');
    expect(of(model, 'state').map((l) => l.item)).toEqual(expect.arrayContaining(['Statewide average spending per weighted student', 'Act 84 rate decrease']));
    expect(of(model, 'state').find((l) => l.item === 'Students from lower-income homes')?.from).toBe("estimate from the State's counts");
  });

  it('no slug and no ranking word anywhere', () => {
    for (const { model } of [run({}), run({ districts: ALL, lowerLimits: true }), run({ fyield: '9000' }), shared({ ...SHARED_BOTH }), shared({ ...SHARED_PART })]) {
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

describe('combinerReport: every small-school row (Phase 2)', () => {
  const ROWS: Partial<CombinerShareState> = {
    school: 'Hill School',
    schoolIn: 'town/alpha',
    enrollment: '40',
    extraSchools: [
      { row: 2, school: 'Oak School', enrollment: '30', schoolIn: 'ud/beta-1' },
      { row: 3, school: 'Pine School', enrollment: '', schoolIn: 'town/alpha' },
    ],
  };
  const line = (model: ReportModel, item: string): ReportLine | undefined => model.lines.find((l) => l.item === item);

  it('lists each row the link carries, in row order: its name, its enrollment and its district by name', () => {
    const { model } = run(ROWS);
    const items = of(model, 'typed').map((l) => l.item);
    const rowItems = items.filter((i) => /small school/i.test(i));
    expect(rowItems).toEqual([
      'Small school name',
      'Small school enrollment',
      'District the small school is in',
      'Small school 2 name',
      'Small school 2 enrollment',
      'Small school 2’s district',
      'Small school 3 name',
      'Small school 3 enrollment',
      'Small school 3’s district',
    ]);
    expect(line(model, 'Small school 2 name')?.note).toBe('Oak School');
    expect(line(model, 'Small school 2 enrollment')?.value).toBe('30');
    expect(line(model, 'Small school 2 enrollment')?.from).toBe('typed in (by you, or in the link)');
    expect(line(model, 'Small school 2’s district')?.note).toBe('Beta Unified Union School District #1');
    expect(line(model, 'Small school 3 enrollment')?.whyBlank).toBe('left blank');
    expect(line(model, 'Small school 3’s district')?.note).toBe('Alpha');
    const csv = reportCsv(model);
    for (const name of ['Hill School', 'Oak School', 'Pine School']) expect(csv, name).toContain(name);
    // The printed report names every school too, and no slug.
    const text = reportMarkup(model).replace(/<[^>]+>/g, ' ');
    for (const name of ['Hill School', 'Oak School', 'Pine School']) expect(text, name).toContain(name);
    expect(text).not.toMatch(SLUG);
  });

  it('writes no line for a row the link does not carry', () => {
    const { model } = run(ROWS);
    expect(model.lines.filter((l) => /Small school (4|5|6|7|8|9|10)\b|small school (4|5|6|7|8|9|10) is in/.test(l.item))).toEqual([]);
    // A link from before the rows: row 1's three lines only, as before.
    const old = run({ school: 'Hill School', schoolIn: 'town/alpha', enrollment: '40' }).model;
    expect(old.lines.filter((l) => /small school/i.test(l.item)).map((l) => l.item)).toEqual([
      'Small school name',
      'Small school enrollment',
      'District the small school is in',
    ]);
  });

  it('a ticked suggestion’s enrollment is an estimate from the State’s counts, under State figures, with its source', () => {
    const { model } = run({ ...ROWS, schoolEstimates: [1, 2] });
    for (const item of ['Small school enrollment', 'Small school 2 enrollment']) {
      expect(line(model, item)?.section, item).toBe('state');
      expect(line(model, item)?.from, item).toBe("estimate from the State's counts");
    }
    expect(line(model, 'Small school 3 enrollment')?.section).toBe('typed');
    expect(of(model, 'source', 'Small-school enrollment').map((l) => l.note || l.shown)).toEqual([
      'Agency of Education October 1 counts of students in each school, the average of the two latest school years it has published',
    ]);
    expect(of(run(ROWS).model, 'source', 'Small-school enrollment')).toEqual([]);
  });

  it('gives no small-school source line when every pick has the State’s figures, so the rows are hidden, though the link marks them', () => {
    const weights = {
      grade: { prekindergarten: 0, grades_6_through_8: 0, grades_9_through_12: 0 },
      poverty: 1, english_learner: 0, sparsity: 0, small_school: 0, ltwadm: 11, source: 'AOE FY2026 weighting file',
    };
    const longTerm = {
      bands: { prekindergarten: 0, kindergarten_through_5: 10, grades_6_through_8: 0, grades_9_through_12: 0 },
      total: 10, fiscal_year: 2026, source: 'AOE FY2026 weighting file', includes_state_placed: true,
    };
    const data: CombinerData = {
      ...FIXTURE_DATA,
      districts: Object.fromEntries(
        Object.entries(FIXTURE_DATA.districts).map(([slug, d]) => [slug, { ...d, aoe_weights: weights, adm_long_term: longTerm }]),
      ),
    };
    const marked = { ...ROWS, schoolEstimates: [1, 2] };
    // The same link on picks without the State's figures has the line.
    expect(of(run(marked).model, 'source', 'Small-school enrollment')).toHaveLength(1);
    expect(of(run(marked, { data, spending: FIXTURE_SPENDING }).model, 'source', 'Small-school enrollment')).toEqual([]);
  });
});
