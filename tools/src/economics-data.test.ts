import { describe, expect, it } from 'vitest';
import {
  buildEconomics,
  GATE_MIN_CASES,
  plainGapReason,
  type ClosuresDoc,
  type SeriesCase,
  type SeriesDoc,
  type SeriesMeasure,
} from './economics-data.ts';

// ---- fixtures ---------------------------------------------------------------
// A small series file with the shape of derived/economics/series.yaml: the case
// line and two comparison towns, three measures (a count, a share in percent,
// a business count), and one combined-case measure with no combined line.

const pt = (year: number, value: number | null, extra: Record<string, unknown> = {}) => ({
  year,
  value,
  moe: null,
  gap_reason: value === null ? 'No number held for this year.' : null,
  ...extra,
});

function measure(
  id: string,
  over: Partial<SeriesMeasure> & { caseLine?: string; values?: (number | null)[]; unit?: SeriesMeasure['unit']; group?: string } = {},
): SeriesMeasure {
  const caseLine = over.caseLine ?? 'town/a';
  const values = over.values ?? [10, 12, 15];
  const years = [2000, 2010, 2020];
  const m: SeriesMeasure = {
    title: `Title of ${id}`,
    group: over.group ?? 'people',
    unit: over.unit ?? 'count',
    unit_label: over.unit_label ?? 'people',
    precision: 'exact',
    survey: false,
    x_range: { first: 2000, last: 2020 },
    source_keys: ['warehouse/census/decennial-town.yaml'],
    notes: ['Note that is not shown.'],
    case_line: caseLine,
    lines: {
      [caseLine]: years.map((y, i) => pt(y, values[i] ?? null)),
      'town/x': years.map((y, i) => pt(y, 20 + i)),
      'town/y': years.map((y, i) => pt(y, 30 + i)),
    },
    parts: {},
    comparison_median: years.map((y, i) => ({ year: y, value: 25 + i, n: 2 })),
    changes: [
      {
        subject: caseLine,
        label: 'Alpha',
        y0: 2010,
        y1: 2020,
        case_change: 3,
        comparison_median_change: 1,
        comparison_n: 2,
        difference: 2,
        kind: 'change',
        reading: 'Alpha gained about 3 people between 2010 and 2020. The towns that kept their schools gained about 1 over the same years.',
      },
    ],
    reading: 'Alpha gained about 3 people between 2010 and 2020. The towns that kept their schools gained about 1 over the same years.',
    has_values: { case: values.some((v) => v !== null), comparison_towns: 2 },
  };
  return { ...m, ...stripHelpers(over) };
}

function stripHelpers(over: Record<string, unknown>) {
  const { caseLine: _c, values: _v, ...rest } = over;
  return rest;
}

function measures(caseLine = 'town/a', allNull = false): Record<string, SeriesMeasure> {
  const vals: (number | null)[] = allNull ? [null, null, null] : [10, 12, 15];
  const base = {
    population: measure('population', { caseLine, values: vals }),
    under18_share: measure('under18_share', { caseLine, unit: 'share', unit_label: 'percentage points', values: allNull ? vals : [20.5, 18, 15.25] }),
    poverty_rate: measure('poverty_rate', { caseLine, unit: 'rate', unit_label: 'percentage points', group: 'money', values: [8, 9, 10] }),
    sos_formed: measure('sos_formed', { caseLine, unit: 'count', unit_label: 'new registrations a year', group: 'businesses', values: [3, 5, 4] }),
    tax_homestead_rel: measure('tax_homestead_rel', { caseLine, unit: 'index', unit_label: 'index points', group: 'taxes', values: [1, 1.1, 1.2] }),
  };
  return base;
}

function seriesCase(slug: string, label: string, over: Partial<SeriesCase> = {}): SeriesCase {
  const entity = `town/${slug}`;
  return {
    town: entity,
    case_id: entity,
    label,
    towns: [entity],
    status: 'approved',
    names: { [entity]: label, 'town/x': 'Xton', 'town/y': 'Yville' },
    comparisons: ['town/x', 'town/y'],
    comparison_details: [
      { entity: 'town/x', name: 'Xton', rank: 1, distance: 0.5, selection: 'distance', school_evidence: { status: 'documented' }, pool_check: { warning: false, ratio_2000: 1.1, ratio_2020: 1.2 } },
      { entity: 'town/y', name: 'Yville', rank: 2, distance: 0.75, selection: 'distance', school_evidence: { status: 'documented' }, pool_check: { warning: false, ratio_2000: 0.9, ratio_2020: 0.8 } },
    ],
    removed: [],
    pool_check_warnings: [],
    comparison_window: { first_year: 2009, last_year: 2018 },
    events: [
      { kind: 'closure_vote', year: 2009, label: 'Vote to close the school' },
      { kind: 'last_year_open', year: 2010, school_year: '2009-10', label: 'Last school year the school was open' },
    ],
    window: { before_start: 2000, closure: 2010, closure_vote: 2009, merger_effective: null, town_alone_end: 2020, town_alone_last_year: 2020, latest_data_year: 2020 },
    measures: measures(entity),
    ...over,
  };
}

const GROUPS = [
  { id: 'people', title: 'People' },
  { id: 'money', title: 'Money in town' },
  { id: 'businesses', title: 'Businesses' },
  { id: 'taxes', title: 'School taxes' },
];
const ORDER = ['population', 'under18_share', 'poverty_rate', 'sos_formed', 'tax_homestead_rel'];

function seriesDoc(cases: SeriesCase[]): SeriesDoc {
  return { schema_version: '1.0', method: { k_min: 3, first_year: 2000 }, groups: GROUPS, measure_order: ORDER, cases };
}

const closure = (slug: string, status: string, extra: Record<string, unknown> = {}) => ({
  town: `town/${slug}`,
  school: `${slug} School`,
  closure_vote: { year: 2009, citation: { url: 'https://example.gov/a', title: 'A plan', page: '1', retrieved: '2026-12-05' } },
  last_year_open: '2009-10',
  last_year_open_citation: { url: 'https://example.gov/b', title: 'B plan', page: null, retrieved: '2026-12-05' },
  merger: null,
  status,
  ...extra,
});

function closuresDoc(slugs: Record<string, string>): ClosuresDoc {
  return {
    schema_version: '1.0',
    cases: Object.entries(slugs).map(([slug, status]) => closure(slug, status)),
    recent_closures: [
      { town: 'town/ripton', school: 'Ripton Elementary School', year: 2025, citation: { url: 'https://example.gov/r', title: 'T', page: null, retrieved: '2026-12-05' }, notes: 'A story that must not be published.' },
      { town: 'town/holland', school: 'Holland Elementary School', year: 2019, citation: { url: 'https://example.gov/h', title: 'T', page: null, retrieved: '2026-12-05' }, notes: 'Another story.' },
    ],
  };
}

const THREE = { alpha: 'approved', bravo: 'approved', charlie: 'approved' };
const threeCases = () => [seriesCase('charlie', 'Charlie'), seriesCase('alpha', 'Alpha'), seriesCase('bravo', 'Bravo')];

// ---- the launch gate (Review Focus 4) ---------------------------------------

describe('buildEconomics launch gate', () => {
  it('needs three approved cases', () => {
    expect(GATE_MIN_CASES).toBe(3);
  });

  it('is not published with exactly two approved complete cases (and emits nothing)', () => {
    const pub = buildEconomics(seriesDoc(threeCases().slice(0, 2)), closuresDoc({ charlie: 'approved', alpha: 'approved' }));
    expect(pub.published).toBe(false);
    expect(pub.cases).toEqual([]);
    expect(pub.recent_closures).toEqual([]);
    expect(pub.sources).toEqual([]);
    expect(pub.gate.approved).toBe(2);
    expect(pub.gate.needed).toBe(3);
  });

  it('is published with three approved complete cases', () => {
    const pub = buildEconomics(seriesDoc(threeCases()), closuresDoc(THREE));
    expect(pub.published).toBe(true);
    expect(pub.cases).toHaveLength(3);
  });

  it('is not published when one of the three has a measure with no number in its own line', () => {
    const broken = seriesCase('bravo', 'Bravo', { measures: measures('town/bravo', true) });
    const pub = buildEconomics(seriesDoc([seriesCase('alpha', 'Alpha'), broken, seriesCase('charlie', 'Charlie')]), closuresDoc(THREE));
    expect(pub.published).toBe(false);
    expect(pub.gate.incomplete).toEqual([{ case: 'bravo', measures: ['population', 'under18_share'] }]);
    expect(pub.cases).toEqual([]);
  });

  it('does not trust the has_values flag over the numbers, or the numbers over the flag', () => {
    const flagOff = seriesCase('bravo', 'Bravo');
    flagOff.measures['population']!.has_values.case = false;
    expect(buildEconomics(seriesDoc([seriesCase('alpha', 'Alpha'), flagOff, seriesCase('charlie', 'Charlie')]), closuresDoc(THREE)).published).toBe(false);

    const flagOn = seriesCase('bravo', 'Bravo', { measures: measures('town/bravo', true) });
    for (const m of Object.values(flagOn.measures)) m.has_values.case = true;
    expect(buildEconomics(seriesDoc([seriesCase('alpha', 'Alpha'), flagOn, seriesCase('charlie', 'Charlie')]), closuresDoc(THREE)).published).toBe(false);
  });

  it('counts a combined case with no combined line when any part has a number', () => {
    const combined = seriesCase('alpha', 'Alpha');
    const g = measure('gini', { unit: 'index', unit_label: 'Gini points', group: 'money', values: [0.4, 0.4, 0.4] });
    combined.measures['gini'] = { ...g, case_line: null, parts: { 'town/a': g.lines['town/a']!, 'town/a2': g.lines['town/a']! }, lines: { 'town/x': g.lines['town/x']!, 'town/y': g.lines['town/y']! } };
    const doc = seriesDoc([combined, seriesCase('bravo', 'Bravo'), seriesCase('charlie', 'Charlie')]);
    doc.measure_order = [...ORDER, 'gini'];
    for (const c of doc.cases.slice(1)) c.measures['gini'] = measure('gini', { unit: 'index', unit_label: 'Gini points', group: 'money', caseLine: c.town });
    expect(buildEconomics(doc, closuresDoc(THREE)).published).toBe(true);

    for (const p of Object.values(combined.measures['gini']!.parts)) for (const x of p) x.value = null;
    combined.measures['gini']!.has_values.case = false;
    expect(buildEconomics(doc, closuresDoc(THREE)).published).toBe(false);
  });

  it('never puts a rejected case in cases, and does not count it toward the gate', () => {
    const guild = seriesCase('guildhall', 'Guildhall');
    const reg = { ...THREE, guildhall: 'rejected' };
    // Even if a stale series file still lists it as approved, the registry says rejected.
    const pub = buildEconomics(seriesDoc([...threeCases(), guild]), closuresDoc(reg));
    expect(pub.published).toBe(true);
    expect(pub.cases.map((c) => c.slug)).not.toContain('guildhall');
    expect(pub.cases).toHaveLength(3);

    const two = buildEconomics(seriesDoc([seriesCase('alpha', 'Alpha'), seriesCase('bravo', 'Bravo'), guild]), closuresDoc({ alpha: 'approved', bravo: 'approved', guildhall: 'rejected' }));
    expect(two.published).toBe(false);
    expect(two.gate.approved).toBe(2);
  });

  it('does not count a proposed case, or a series case the registry does not know', () => {
    const pub = buildEconomics(seriesDoc(threeCases()), closuresDoc({ alpha: 'approved', bravo: 'approved', charlie: 'proposed' }));
    expect(pub.published).toBe(false);
    const unknown = buildEconomics(seriesDoc(threeCases()), closuresDoc({ alpha: 'approved', bravo: 'approved' }));
    expect(unknown.published).toBe(false);
  });

  it('does not count a series case whose own status is not approved', () => {
    const cs = threeCases();
    cs[0]!.status = 'proposed';
    expect(buildEconomics(seriesDoc(cs), closuresDoc(THREE)).published).toBe(false);
  });
});

// ---- what is published ------------------------------------------------------

describe('buildEconomics output', () => {
  const pub = buildEconomics(seriesDoc(threeCases()), closuresDoc(THREE), { townNames: { 'town/holland': 'Holland', 'town/ripton': 'Ripton' } });

  it('lists cases in alphabetical order of their label, with the town slug as slug', () => {
    expect(pub.cases.map((c) => c.label)).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(pub.cases.map((c) => c.slug)).toEqual(['alpha', 'bravo', 'charlie']);
  });

  it('lists only the recent closures (town, school, year) with no narrative, oldest first', () => {
    expect(pub.recent_closures).toEqual([
      { slug: 'holland', name: 'Holland', school: 'Holland Elementary School', year: 2019 },
      { slug: 'ripton', name: 'Ripton', school: 'Ripton Elementary School', year: 2025 },
    ]);
    expect(JSON.stringify(pub)).not.toContain('story');
  });

  it('groups measures under the four headings in series order', () => {
    const c = pub.cases[0]!;
    expect(c.groups.map((g) => g.title)).toEqual(['People', 'Money in town', 'Businesses', 'School taxes']);
    expect(c.groups[0]!.measures.map((m) => m.id)).toEqual(['population', 'under18_share']);
  });

  it('turns percent shares into fractions for the chart, margins too, and keeps points for changes', () => {
    const m = pub.cases[0]!.groups[0]!.measures.find((x) => x.id === 'under18_share')!;
    expect(m.unit).toBe('share');
    expect(m.lines['town/alpha']![0]!.value).toBeCloseTo(0.205, 10);
    expect(m.change_unit).toBe('points');
  });

  it('draws the poverty rate (a percent) as a share', () => {
    const m = pub.cases[0]!.groups[1]!.measures[0]!;
    expect(m.id).toBe('poverty_rate');
    expect(m.unit).toBe('share');
    expect(m.lines['town/alpha']![0]!.value).toBeCloseTo(0.08, 10);
  });

  it('keeps business measures as counts (never a share) and tax as an index', () => {
    const c = pub.cases[0]!;
    const biz = c.groups.find((g) => g.id === 'businesses')!.measures;
    expect(biz.every((m) => m.unit === 'count')).toBe(true);
    expect(c.groups.find((g) => g.id === 'taxes')!.measures[0]!.unit).toBe('index');
  });

  it('writes no percent sign into any business measure, reading or change text', () => {
    const text = JSON.stringify(pub.cases.flatMap((c) => c.groups.filter((g) => g.id === 'businesses')));
    expect(text).not.toContain('%');
  });

  it('carries the readings, changes, years used, and the median with no n field needed', () => {
    const m = pub.cases[0]!.groups[0]!.measures[0]!;
    expect(m.reading).toMatch(/gained about 3 people/);
    expect(m.changes[0]).toMatchObject({ y0: 2010, y1: 2020, case_change: 3, comparison_median_change: 1, kind: 'change' });
    expect(m.median.map((p) => p.year)).toEqual([2000, 2010, 2020]);
    expect(m.median[0]).toEqual({ year: 2000, value: 25, moe: null });
  });

  it('names the comparison towns with their distance and rank', () => {
    const c = pub.cases[0]!;
    expect(c.comparisons.map((x) => [x.name, x.distance, x.rank])).toEqual([
      ['Xton', 0.5, 1],
      ['Yville', 0.75, 2],
    ]);
  });

  it('carries a removed town through by name, with no reason text and no replacement', () => {
    const removed = {
      entity: 'town/big', name: 'Bigton', rank: 6, distance: 1.7, selection: 'user_removal' as const, picked_by: 'user_override' as const,
      replaces: 'town/near', reason: 'internal wording', decided_by: 'user', decided_on: '2026-12-05',
      pool_check: { warning: true, ratio_2000: 4.4, ratio_2020: 3.4 },
    };
    const out = buildEconomics(seriesDoc([seriesCase('alpha', 'Alpha', { removed: [removed] }), seriesCase('bravo', 'Bravo'), seriesCase('charlie', 'Charlie')]), closuresDoc(THREE), { townNames: { 'town/near': 'Nearville' } });
    const [alpha, beta] = out.cases;
    expect(alpha!.removed).toEqual([
      { entity: 'town/big', name: 'Bigton', rank: 6, distance: 1.7, picked_by: 'user_override', replaces_name: 'Nearville', decided_on: '2026-12-05', size_warning: true, ratio_2000: 4.4, ratio_2020: 3.4 },
    ]);
    expect(alpha!.comparisons.map((x) => x.entity)).toEqual(['town/x', 'town/y']);
    expect(beta!.removed).toEqual([]);
  });

  it('gives the dates from the registry, with the document each came from', () => {
    const c = pub.cases[0]!;
    expect(c.dates.closure_vote).toMatchObject({ year: 2009, date: null });
    expect(c.dates.last_year_open).toBe('2009-10');
    expect(c.dates.merger_vote).toBeNull();
    expect(c.dates.merger_effective_fy).toBeNull();
    expect(c.dates.citations.map((x) => x.url)).toEqual(['https://example.gov/a', 'https://example.gov/b']);
  });

  it('puts gap reasons in plain words, with no closing period', () => {
    expect(plainGapReason('The Secretary of State file covers ended counts for 2010 to 2025 only. Formed from 1999: LLCs and more words.')).toBe(
      'We count registrations ended only from 2010 to 2025',
    );
    expect(plainGapReason('ACS five-year estimates held here run from the period ending 2009 to the one ending 2024.')).toBe(
      'Survey estimates are held only for the five-year periods that end 2009 through 2024',
    );
    expect(plainGapReason('Granville: No statewide base rate is held for FY2021: the reports end. More.; Hancock: No statewide base rate is held for FY2021: the reports end. More.')).toBe(
      "We do not hold the state's base rate for these years, so there is no tax index",
    );
    expect(plainGapReason('Read three times (two page-image reads) with the same digits, but the report fails: 738,8xx.')).toMatch(/do not add up/);
    expect(plainGapReason('Something else. And more.')).toBe('Something else');
    expect(plainGapReason('Granville: One thing.; Hancock: Another thing.')).toBe('Granville: One thing; Hancock: Another thing');
    expect(plainGapReason('Outside the years ZIP Code Business Patterns covers (1994 to 2023).')).toBe('ZIP Code Business Patterns covers only 1994 to 2023');
    expect(plainGapReason('No income brackets for Granville, Hancock in the 2001 period, and brackets are never mixed across periods.')).toBe('No income-range counts for this period, and we never mix periods');
    expect(plainGapReason('ZIP Code Business Patterns has no row for ZIP 05746 in 2017. A ZIP with no row is not counted as zero establishments.')).toBe('ZIP Code Business Patterns has no row for ZIP 05746 that year');
    expect(plainGapReason(null)).toBeUndefined();
    expect(plainGapReason('The AOE workbook edu-data-per-pupil-spending-fy2018.xlsx has no town-school-district row for these towns that year (x).')).toMatch(/^The Agency of Education file has no row/);
  });

  it('draws a Gini index as a plain number, not as an index against the state', () => {
    const doc = seriesDoc(threeCases());
    for (const c of doc.cases) c.measures['gini'] = measure('gini', { caseLine: c.town, unit: 'index', unit_label: 'Gini points', group: 'money', values: [0.4, 0.41, 0.42] });
    doc.measure_order = [...ORDER, 'gini'];
    const gini = buildEconomics(doc, closuresDoc(THREE)).cases[0]!.groups.flatMap((g) => g.measures).find((x) => x.id === 'gini')!;
    expect(gini.unit).toBe('rate');
    expect(gini.change_unit).toBe('index');
  });

  it('cleans a citation: no quoted phrase, no page the title already names', () => {
    const c = closuresDoc(THREE);
    c.cases[0]!.last_year_open_citation = { url: 'https://example.gov/b', title: 'Town Plan (2012), Section VII (\"all students go elsewhere\")', page: 'Section VII', retrieved: '2026-12-05' };
    c.cases[0]!.closure_vote.citation = { url: 'https://example.gov/a', title: 'A plan', page: '1', retrieved: '2026-12-05' };
    const alpha = buildEconomics(seriesDoc(threeCases()), c).cases.find((x) => x.slug === 'alpha')!;
    expect(alpha.dates.citations[0]).toMatchObject({ title: 'A plan', page: 'page 1' });
    expect(alpha.dates.citations[1]).toMatchObject({ title: 'Town Plan (2012), Section VII', page: null });
    expect(JSON.stringify(alpha.dates)).not.toContain('all students');
  });

  it('is the same every time it runs', () => {
    const a = JSON.stringify(buildEconomics(seriesDoc(threeCases()), closuresDoc(THREE)));
    const b = JSON.stringify(buildEconomics(seriesDoc([...threeCases()].reverse()), closuresDoc(THREE)));
    expect(a).toBe(b);
  });
});
