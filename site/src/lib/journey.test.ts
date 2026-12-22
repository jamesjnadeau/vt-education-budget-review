import { describe, expect, it } from 'vitest';
import { buildJourney, SPLIT_TOWN_NOTES, type JourneyInputs } from './journey.ts';
import type { Cell, TownYear } from './residents.ts';
import type { Reassignment } from './groupings.ts';

/**
 * A small hand-made world: 3 towns in one district in one union, one town
 * alone (its own district), one town with a null rate, one with a null
 * population, one with a hidden ADM band, one closed town, and two unions so
 * we can place a town with no committee. Every number is exact and asserted.
 */

const bands = (v: number): Record<string, Cell> => ({
  prekindergarten: { value: v },
  kindergarten_through_5: { value: v },
  grades_6_through_8: { value: v },
  grades_9_through_12: { value: v },
});

const sy25 = (bands_: Record<string, Cell>, row: TownYear['row'] = 'published'): TownYear =>
  ({ row, bands: bands_ }) as TownYear;

type TownRec = {
  published_homestead_rate: number | null;
  population_2020: number | null;
  population_2025: number | null;
  county?: string | null;
};

function mkRegistry(): JourneyInputs['registry'] {
  const E = (slug: string, name: string, type: string, extra: Record<string, unknown> = {}) => ({
    slug,
    name,
    type,
    effective_to: null,
    reporting_only: false,
    supervisory_union: null,
    operated_by: null,
    ...extra,
  });
  return [
    E('town/shared-a', 'Shared A', 'town', { operated_by: 'ud/big-district', supervisory_union: 'su/big-union' }),
    E('town/shared-b', 'Shared B', 'town', { operated_by: 'ud/big-district', supervisory_union: 'su/big-union' }),
    E('town/shared-c', 'Shared C', 'town', { operated_by: 'ud/big-district', supervisory_union: 'su/big-union' }),
    E('town/alone', 'Alone', 'town', { operated_by: null, supervisory_union: 'su/other' }),
    E('town/norate', 'NoRate', 'town', { operated_by: 'ud/big-district', supervisory_union: 'su/big-union' }),
    E('town/nopop', 'NoPop', 'town', { operated_by: 'ud/big-district', supervisory_union: 'su/big-union' }),
    E('town/hiddendm', 'HiddenAdm', 'town', { operated_by: 'ud/big-district', supervisory_union: 'su/big-union' }),
    E('town/closed', 'Closed', 'town', { effective_to: '2026-07-29', operated_by: 'ud/big-district', supervisory_union: 'su/big-union' }),
    E('ud/big-district', 'Big District', 'ud', { member_towns: ['town/shared-a', 'town/shared-b', 'town/shared-c', 'town/norate', 'town/nopop', 'town/hiddendm'] }),
    E('su/big-union', 'Big Union', 'su', {}),
    E('su/other', 'Other Union', 'su', {}),
  ];
}

function mkInputs(): JourneyInputs {
  const registry = mkRegistry();
  const towns: Record<string, TownRec> = {
    'town/shared-a': { published_homestead_rate: 1.0, population_2020: 100, population_2025: 110, county: 'Addison' },
    'town/shared-b': { published_homestead_rate: 2.0, population_2020: 200, population_2025: 210, county: 'Addison' },
    'town/shared-c': { published_homestead_rate: 3.0, population_2020: 300, population_2025: 310, county: 'Addison' },
    'town/alone': { published_homestead_rate: 4.0, population_2020: 400, population_2025: 410, county: 'Rutland' },
    'town/norate': { published_homestead_rate: null, population_2020: 500, population_2025: 510, county: 'Addison' },
    'town/nopop': { published_homestead_rate: 5.0, population_2020: null, population_2025: null, county: 'Addison' },
    'town/hiddendm': { published_homestead_rate: 6.0, population_2020: 600, population_2025: 610, county: 'Addison' },
  };
  const subgroupsTowns: Record<string, Record<string, TownYear>> = {
    'town/shared-a': { SY25: sy25({ ...bands(40), grades_9_through_12: { value: 20 } }) },
    'town/shared-b': { SY25: sy25(bands(10)) },
    'town/shared-c': { SY25: sy25(bands(10)) },
    'town/alone': { SY25: sy25(bands(10)) },
    'town/norate': { SY25: sy25(bands(10)) },
    'town/nopop': { SY25: sy25(bands(10)) },
    'town/hiddendm': {
      SY25: sy25({
        prekindergarten: { value: 10 },
        kindergarten_through_5: { value: 10 },
        grades_6_through_8: { value: 10 },
        grades_9_through_12: { status: 'suppressed', low: 0, high: 10, exclusive_low: true },
      }),
    },
  };
  // One committee holding ud/big-district; town/alone has no district so no committee.
  const reassignment = {
    roster_published: true,
    by: 'Facilitators',
    status: 'announced_provisional',
    as_of: '2026-09-18',
    committee_count: 1,
    district_count: 6,
    requests_granted: 0,
    comment_deadline: null,
    finalize_target: null,
    roster_as_of: '2026-11-12',
    sources: [],
    known_changes: [],
    committees: [
      {
        number: 7,
        slug: 'committee-7',
        name: 'Committee Seven',
        name_as_written: 'Committee Seven',
        verified: true,
        roster: [
          { name_as_written: 'Big District', maps_to: ['ud/big-district'], kind: 'district', adm_as_published: 100 },
        ],
      },
    ],
  } as unknown as Reassignment;

  return {
    registry,
    combiner: { towns },
    subgroups: { towns: subgroupsTowns },
    groupings: {
      reassignment,
      groupings: [{ number: 7, members: ['ud/big-district'] }],
    },
  };
}


describe('people series (2025 estimate, 2020 count beside it)', () => {
  const j = buildJourney(mkInputs());

  it('people is the 2025 estimate and people2020 is the 2020 count', () => {
    expect(j.towns['shared-a']?.people).toEqual({ kind: 'value', value: 110 });
    expect(j.towns['shared-a']?.people2020).toEqual({ kind: 'value', value: 100 });
    expect(j.towns['shared-a']?.peopleNote).toBeNull();
  });

  it('a town with no 2025 estimate is blank with a plain reason', () => {
    expect((j.towns['nopop']?.peopleScale as { reason: string }).reason).toBe(
      'there is no population estimate for this place, so there is nothing to compare.',
    );
    const p = j.towns['nopop']?.people;
    expect(p?.kind).toBe('blank');
    expect((p as { reason: string }).reason).toBe('Our Census file has no separate figure for this place.');
  });

  it('a town with a 2025 estimate but no 2020 count keeps people and blanks people2020', () => {
    const inputs = mkInputs();
    inputs.combiner.towns['town/nopop'] = { published_homestead_rate: 5.0, population_2020: null, population_2025: 77, county: 'Addison' };
    const t = buildJourney(inputs).towns['nopop'];
    expect(t?.people).toEqual({ kind: 'value', value: 77 });
    expect(t?.people2020.kind).toBe('blank');
  });

  it('SPLIT_TOWN_NOTES covers Essex Town and Essex Junction', () => {
    expect(Object.keys(SPLIT_TOWN_NOTES).sort()).toEqual(['town/essex-junction', 'town/essex-town']);
    for (const note of Object.values(SPLIT_TOWN_NOTES)) expect(note).toMatch(/2022/);
  });

  const pair = (slugA: string, slugB: string) => {
    const E = (slug: string, name: string, type: string, extra: Record<string, unknown> = {}) => ({
      slug, name, type, effective_to: null, reporting_only: false, supervisory_union: null, operated_by: null, ...extra,
    });
    return {
      registry: [
        E(`town/${slugA}`, 'Town A', 'town', { operated_by: 'ud/d', supervisory_union: 'su/s' }),
        E(`town/${slugB}`, 'Town B', 'town', { operated_by: 'ud/d', supervisory_union: 'su/s' }),
        E('ud/d', 'District D', 'ud'),
        E('su/s', 'Union S', 'su'),
      ],
      combiner: {
        towns: {
          [`town/${slugA}`]: { published_homestead_rate: 1, population_2020: 100, population_2025: 60 },
          [`town/${slugB}`]: { published_homestead_rate: 2, population_2020: 200, population_2025: 210 },
        },
      },
      subgroups: { towns: { [`town/${slugA}`]: { SY25: sy25(bands(5)) }, [`town/${slugB}`]: { SY25: sy25(bands(5)) } } },
      groupings: { reassignment: { roster_published: true, committees: [] } as unknown as Reassignment, groupings: [] },
    } as JourneyInputs;
  };

  it('a group of plain towns totals both series', () => {
    const d = buildJourney(pair('aa', 'bb')).districts['d'];
    expect(d?.people).toEqual({ kind: 'value', value: 270 });
    expect(d?.people2020).toEqual({ kind: 'value', value: 300 });
  });

  it('a town in the notes map carries its note, and its group hides the 2020 total', () => {
    const jj = buildJourney(pair('essex-town', 'bb'));
    expect(jj.towns['essex-town']?.peopleNote).toBe(SPLIT_TOWN_NOTES['town/essex-town']);
    expect(jj.towns['bb']?.peopleNote).toBeNull();
    expect(jj.districts['d']?.people).toEqual({ kind: 'value', value: 270 });
    expect(jj.districts['d']?.people2020.kind).toBe('blank');
  });
});

describe('buildJourney', () => {
  const j = buildJourney(mkInputs());
  const town = (k: string) => {
    const t = j.towns[k];
    if (!t) throw new Error(`fixture town ${k} missing`);
    return t;
  };

  it('excludes closed towns from towns and townList', () => {
    expect(j.towns['closed']).toBeUndefined();
    expect(j.townList.map((t) => t.slug)).not.toContain('closed');
  });

  it('builds the correct step chains', () => {
    // alone has no district, so town->union->grouping (but no committee for alone)
    expect(town('alone').steps.map((s) => s.id)).toEqual(['town', 'union']);
    expect(town('shared-a').steps.map((s) => s.id)).toEqual(['town', 'district', 'union', 'grouping']);
    expect(town('shared-a').next?.id).toBe('district');
  });

  it('marks a null rate as a missing-input blank and excludes it from scale', () => {
    const t = town('norate');
    expect(t.rate).toEqual({ kind: 'blank', why: 'missing_input', reason: expect.any(String) });
    expect(t.rateScale.kind).toBe('blank');
    // the others' rateScale.of counts only towns with a rate (7 total - norate - closed)
    const a = town('shared-a').rateScale;
    expect(a.kind).toBe('value');
    if (a.kind === 'value') expect(a.value.of).toBe(6);
  });

  it('turns a hidden ADM band into a range and blanks the student scale; excludes it from others', () => {
    const t = town('hiddendm');
    expect(t.students.kind).toBe('sum');
    if (t.students.kind === 'sum') expect(t.students.sum.kind).toBe('range');
    expect(t.studentsScale.kind).toBe('blank');
    const a = town('shared-a').studentsScale;
    expect(a.kind).toBe('value');
    if (a.kind === 'value') expect(a.value.of).toBe(6); // 6 exact towns, hidden excluded
  });

  it('marks a null population as a missing-input blank', () => {
    expect(town('nopop').people.kind).toBe('blank');
    expect(town('shared-a').peopleScale.kind).toBe('value');
  });

  it('builds district rate ranges from member towns', () => {
    const d = j.districts['big-district'];
    expect(d?.members.map((m) => m.town).sort()).toEqual([
      'hiddendm',
      'nopop',
      'norate',
      'shared-a',
      'shared-b',
      'shared-c',
    ]);
    expect(d?.rateRange).toEqual({
      kind: 'value',
      value: { low: 1, high: 6, covers: 5, of: 6 },
    });
  });

  it('gives a town with no committee no grouping step', () => {
    const t = town('alone');
    expect(t.committeeNumber).toBeNull();
    expect(t.steps.map((s) => s.id)).toEqual(['town', 'union']);
    // the union for alone has no grouping to point on to
    expect(j.unions['other']?.next).toBeNull();
  });

  it('places a town with its own district on the committee holding that district', () => {
    // shared-a's district ud/big-district is on committee 7
    expect(town('shared-a').committeeNumber).toBe(7);
    expect(town('shared-a').steps.map((s) => s.id)).toContain('grouping');
  });

  it('builds a union page for the union the town belongs to', () => {
    const u = j.unions['big-union'];
    expect(u?.members).toHaveLength(6);
    // union rateRange min/max across member rates (norate excluded)
    expect(u?.rateRange).toEqual({ kind: 'value', value: { low: 1, high: 6, covers: 5, of: 6 } });
  });

  it('exposes a town list of every non-closed town', () => {
    expect(j.townList.map((t) => t.slug)).toEqual(
      expect.arrayContaining(['shared-a', 'shared-b', 'shared-c', 'alone', 'norate', 'nopop', 'hiddendm']),
    );
  });

  it('orders towns with a published rate lowest first for the rate dots', () => {
    // norate (null) and closed are left out; every other town appears exactly once
    expect(j.rateOrder).toEqual([
      { slug: 'shared-a', name: expect.any(String), rate: 1 },
      { slug: 'shared-b', name: expect.any(String), rate: 2 },
      { slug: 'shared-c', name: expect.any(String), rate: 3 },
      { slug: 'alone', name: expect.any(String), rate: 4 },
      { slug: 'nopop', name: expect.any(String), rate: 5 },
      { slug: 'hiddendm', name: expect.any(String), rate: 6 },
    ]);
    // same count the page's rateScale compares against
    expect(town('shared-a').rateScale).toMatchObject({ kind: 'value', value: { of: j.rateOrder.length } });
  });

  it('computes state and county comparators: median rate, mean students/people, nulls excluded', () => {
    // State: published rates among the 6 non-null of 7 active towns -> median 3.5
    expect(j.towns['shared-a']?.comparators.rate.state).toEqual({ value: 3.5, over: 6 });
    // County Addison: rates 1,2,3,5,6 (norate null) -> median 3
    expect(j.towns['shared-b']?.comparators.rate.county).toEqual({ value: 3, over: 5 });
    // State students: exact counts 140,40,40,40,40,40 -> mean 56.67 (hiddendm excluded)
    expect(j.towns['shared-a']?.comparators.students.state?.value).toBeCloseTo(56.667, 1);
    expect(j.towns['shared-a']?.comparators.students.state?.over).toBe(6);
    // County Addison students mean: 60
    expect(j.towns['shared-a']?.comparators.students.county?.value).toBeCloseTo(60, 2);
    // 2025 series. State people mean 360; county Addison people mean 350
    expect(j.towns['shared-a']?.comparators.people.state).toMatchObject({ value: 360, over: 6 });
    expect(j.towns['shared-a']?.comparators.people.county).toMatchObject({ value: 350, over: 5 });
    // a town with no county gets state-only comparators
    expect(j.towns.alone?.county).toBe('Rutland');
    expect(j.towns.alone?.comparators.rate.county).not.toBeNull();
    // a null-rate town's county rate comparator is still computed from peers
    expect(j.towns.norate?.comparators.rate.county).toEqual({ value: 3, over: 5 });
  });

  it('lists a union split across two committees and follows each town to its own', () => {
    const two = {
      registry: [
        { slug: 'town/x', name: 'Town X', type: 'town', effective_to: null, reporting_only: false, supervisory_union: 'su/split', operated_by: 'ud/d1' },
        { slug: 'town/y', name: 'Town Y', type: 'town', effective_to: null, reporting_only: false, supervisory_union: 'su/split', operated_by: 'ud/d2' },
        { slug: 'ud/d1', name: 'District One', type: 'ud', effective_to: null, reporting_only: false, supervisory_union: null, operated_by: null },
        { slug: 'ud/d2', name: 'District Two', type: 'ud', effective_to: null, reporting_only: false, supervisory_union: null, operated_by: null },
        { slug: 'su/split', name: 'Split Union', type: 'su', effective_to: null, reporting_only: false, supervisory_union: null, operated_by: null },
      ],
      combiner: {
        towns: {
          'town/x': { published_homestead_rate: 1, population_2020: 10, population_2025: 20 },
          'town/y': { published_homestead_rate: 2, population_2020: 20, population_2025: 30 },
        },
      },
      subgroups: {
        towns: {
          'town/x': { SY25: sy25(bands(5)) },
          'town/y': { SY25: sy25(bands(5)) },
        },
      },
      groupings: {
        reassignment: {
          roster_published: true,
          committees: [
            { number: 7, slug: 'c7', name: 'Seven', name_as_written: 'Seven', verified: true, roster: [{ name_as_written: 'District One', maps_to: ['ud/d1'], kind: 'district', adm_as_published: 5 }] },
            { number: 9, slug: 'c9', name: 'Nine', name_as_written: 'Nine', verified: true, roster: [{ name_as_written: 'District Two', maps_to: ['ud/d2'], kind: 'district', adm_as_published: 5 }] },
          ],
        } as unknown as Reassignment,
        groupings: [
          { number: 7, members: ['ud/d1'] },
          { number: 9, members: ['ud/d2'] },
        ],
      },
    } as JourneyInputs;

    const j2 = buildJourney(two);
    expect(j2.unions['split']?.split?.map((s) => s.number).sort()).toEqual([7, 9]);
    expect(j2.towns['x']?.committeeNumber).toBe(7);
    expect(j2.towns['y']?.committeeNumber).toBe(9);
    // one town per district -> no district step, straight to union then grouping
    expect(j2.towns['x']?.steps.map((s) => s.id)).toEqual(['town', 'union', 'grouping']);
    expect(j2.towns['x']?.steps[2]?.href).toBe('/my/2026/grouping/7/');
  });

  it('does not route a union to a single grouping when a member district is unassigned', () => {
    // C1 regression: a union where one town's district is on committee 7 but
    // another's is on no committee must not offer "your group" as the next step —
    // that would send the unassigned town's resident somewhere their district is not.
    const mixed = {
      registry: [
        { slug: 'town/p', name: 'Town P', type: 'town', effective_to: null, reporting_only: false, supervisory_union: 'su/mix', operated_by: 'ud/z1' },
        { slug: 'town/q', name: 'Town Q', type: 'town', effective_to: null, reporting_only: false, supervisory_union: 'su/mix', operated_by: null },
        { slug: 'ud/z1', name: 'District Z1', type: 'ud', effective_to: null, reporting_only: false, supervisory_union: null, operated_by: null },
        { slug: 'su/mix', name: 'Mixed Union', type: 'su', effective_to: null, reporting_only: false, supervisory_union: null, operated_by: null },
      ],
      combiner: {
        towns: {
          'town/p': { published_homestead_rate: 1, population_2020: 10, population_2025: 20 },
          'town/q': { published_homestead_rate: 2, population_2020: 20, population_2025: 30 },
        },
      },
      subgroups: {
        towns: { 'town/p': { SY25: sy25(bands(5)) }, 'town/q': { SY25: sy25(bands(5)) } },
      },
      groupings: {
        reassignment: {
          roster_published: true,
          committees: [
            { number: 7, slug: 'c7', name: 'Seven', name_as_written: 'Seven', verified: true, roster: [{ name_as_written: 'District Z1', maps_to: ['ud/z1'], kind: 'district', adm_as_published: 5 }] },
          ],
        } as unknown as Reassignment,
        groupings: [{ number: 7, members: ['ud/z1'] }],
      },
    } as JourneyInputs;

    const j3 = buildJourney(mixed);
    const u = j3.unions['mix'];
    expect(u?.next).toBeNull();
    expect(u?.steps.map((s) => s.id)).toEqual(['union']);
    expect(u?.unassignedTowns?.map((t) => t.town)).toEqual(['q']);
    // the assigned town still gets its own grouping step; the unassigned one does not
    expect(j3.towns['p']?.committeeNumber).toBe(7);
    expect(j3.towns['q']?.committeeNumber).toBeNull();
    expect(j3.towns['q']?.steps.map((s) => s.id)).toEqual(['town', 'union']);
  });
});

describe('buildJourney for a chosen fiscal year', () => {
  const R = (rate: number | null, students?: number) =>
    students === undefined ? { homestead_rate: rate } : { homestead_rate: rate, students };
  const SOURCE = { publisher: 'Tax', title: 'T', published_date: '2023-08-25', document_page: 'https://tax.vermont.gov/x' };

  function withYears(): JourneyInputs {
    const inputs = mkInputs();
    // FY2025 reads the town file's SY24 count: half of SY25's for shared-b, nothing else delivered.
    inputs.subgroups.years = [
      { school_year: 'SY24', count_year: '2023-2024', fiscal_year: 2025, preliminary: false },
      { school_year: 'SY25', count_year: '2024-2025', fiscal_year: 2026, preliminary: false },
    ];
    inputs.subgroups.towns['town/shared-b'] = {
      ...inputs.subgroups.towns['town/shared-b'],
      SY24: sy25(bands(5)),
    };
    inputs.years = {
      years: [
        {
          fiscal_year: 2023,
          rate_source: null,
          students_source: null,
          towns: { 'town/shared-a': R(1.5) },
        },
        {
          fiscal_year: 2024,
          rate_source: SOURCE,
          students_source: { kind: 'resident_district_report', count_year: '2022-2023', title: 'ADM-24', preliminary: false },
          // Rates in the opposite order to FY2026, and no rate at all for shared-c.
          towns: {
            'town/shared-a': R(3.0, 30),
            'town/shared-b': R(2.0, 10.5),
            'town/shared-c': R(null, 59.5),
            'town/alone': R(1.0, 7),
          },
        },
        {
          fiscal_year: 2025,
          rate_source: SOURCE,
          students_source: { kind: 'town_file', count_year: '2023-2024', title: null, preliminary: false },
          towns: { 'town/shared-b': R(2.5) },
        },
        {
          fiscal_year: 2026,
          rate_source: SOURCE,
          students_source: { kind: 'town_file', count_year: '2024-2025', title: null, preliminary: false },
          towns: { 'town/shared-a': R(1.0), 'town/shared-b': R(2.0) },
        },
      ],
    };
    return inputs;
  }

  it('ranks towns by common level of appraisal, lowest first, leaving out towns without one', () => {
    const inputs = withYears();
    const year = inputs.years!.years.find((y) => y.fiscal_year === 2024)!;
    year.towns['town/shared-a'] = { ...year.towns['town/shared-a']!, cla: 0.9 };
    year.towns['town/shared-b'] = { ...year.towns['town/shared-b']!, cla: 0.7 };
    year.towns['town/alone'] = { ...year.towns['town/alone']!, cla: 1.1 };
    const j = buildJourney(inputs, 2024);
    expect(j.claOrder.map((t) => [t.slug, t.cla])).toEqual([['shared-b', 0.7], ['shared-a', 0.9], ['alone', 1.1]]);
    expect(j.towns['shared-a']?.claScale).toMatchObject({ kind: 'value', value: { of: 3 } });
    expect(j.towns['shared-c']?.claScale.kind).toBe('blank');
  });

  it('reads each year its own rates, order and comparison', () => {
    const y24 = buildJourney(withYears(), 2024);
    const y26 = buildJourney(withYears(), 2026);
    expect(y24.year).toBe(2024);
    expect(y24.towns['shared-a']?.rate).toEqual({ kind: 'value', value: 3.0 });
    expect(y26.towns['shared-a']?.rate).toEqual({ kind: 'value', value: 1.0 });
    expect(y24.rateOrder.map((t) => t.slug)).toEqual(['alone', 'shared-b', 'shared-a']);
    expect(y26.rateOrder.map((t) => t.slug)).toEqual(['shared-a', 'shared-b']);
    // A town with no rate that year is a blank with a reason and is left out of the comparison.
    expect(y24.towns['shared-c']?.rate.kind).toBe('blank');
    expect(y24.towns['shared-c']?.rateScale.kind).toBe('blank');
    const a = y24.towns['shared-a']?.rateScale;
    expect(a?.kind === 'value' && a.value.of).toBe(3);
  });

  it('carries the year through every step address', () => {
    const y24 = buildJourney(withYears(), 2024);
    expect(y24.towns['shared-a']?.steps.map((s) => s.href)).toEqual([
      '/my/2024/town/shared-a/',
      '/my/2024/district/big-district/',
      '/my/2024/union/big-union/',
      '/my/2024/grouping/7/',
    ]);
    expect(y24.districts['big-district']?.next?.href).toBe('/my/2024/union/big-union/');
    expect(y24.unions['big-union']?.next?.href).toBe('/my/2024/grouping/7/');
  });

  it('takes exact students and shares from the resident district report', () => {
    const y24 = buildJourney(withYears(), 2024);
    expect(y24.studentsSource?.kind).toBe('resident_district_report');
    expect(y24.towns['shared-a']?.students).toEqual({ kind: 'sum', sum: { kind: 'exact', value: 30 } });
    // district: 30 + 10.5 + 59.5 = 100 across the towns the report lists
    expect(y24.districts['big-district']?.students).toEqual({ kind: 'sum', sum: { kind: 'exact', value: 100 } });
    expect(y24.towns['shared-a']?.shares.district?.students).toEqual({ kind: 'value', value: 0.3 });
    // A town the report does not list has no students counted, never a number from another year.
    expect(y24.towns['norate']?.students.kind).toBe('blank');
  });

  it('reads the town file school year that belongs to the fiscal year', () => {
    const y25 = buildJourney(withYears(), 2025);
    expect(y25.studentsSource).toEqual({ kind: 'town_file', count_year: '2023-2024', title: null, preliminary: false });
    expect(y25.towns['shared-b']?.students).toEqual({ kind: 'sum', sum: { kind: 'exact', value: 20 } });
    expect(y25.towns['shared-a']?.students.kind).toBe('blank');
    const y26 = buildJourney(withYears(), 2026);
    expect(y26.towns['shared-b']?.students).toEqual({ kind: 'sum', sum: { kind: 'exact', value: 40 } });
  });

  it('says the count is not on file when a year has no student source', () => {
    const y23 = buildJourney(withYears(), 2023);
    expect(y23.studentsSource).toBeNull();
    expect(y23.towns['shared-a']?.students).toEqual({
      kind: 'blank',
      why: 'not_computable',
      reason: "the state's student count for this year is not on file here.",
    });
    expect(y23.towns['shared-a']?.studentsScale.kind).toBe('blank');
    expect(y23.towns['shared-a']?.rate).toEqual({ kind: 'value', value: 1.5 });
  });

  it('keeps people the same in every year', () => {
    expect(buildJourney(withYears(), 2024).towns['shared-a']?.people).toEqual(
      buildJourney(withYears(), 2026).towns['shared-a']?.people,
    );
  });

  it('refuses a year the years file does not hold', () => {
    expect(() => buildJourney(withYears(), 2019)).toThrow(/2019/);
  });
});
