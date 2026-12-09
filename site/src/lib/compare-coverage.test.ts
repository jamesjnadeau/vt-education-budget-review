import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CompareCoverage } from '../../../tools/src/compare/types.ts';
import { BANNED_CLAIM_WORDS } from './compare.ts';
import {
  COVERAGE_WORDS,
  countsLine,
  groupCountText,
  latestYearSentence,
  schoolYearLabel,
  schoolYearsText,
  coverageReport,
  comparisonFileYears,
  datasetSections,
} from './compare-coverage.ts';

const empty: CompareCoverage = {
  latest_file_year: 0,
  not_in_registry: [],
  open_without_latest_row: [],
  closed_with_latest_row: [],
  no_operator: [],
  outside_committees: [],
  skipped_rows: 0,
  conflicting_school_years: 0,
  unknown_collections: [],
  datasets: [],
};

const sample: CompareCoverage = {
  latest_file_year: 2026,
  not_in_registry: [{ id: 'PS028', name: 'BELVIDERE CENTRAL SCHOOL', years: [2004, 2005, 2006, 2009] }],
  open_without_latest_row: [{ id: 'PI001', name: 'HANOVER HIGH SCHOOL' }],
  closed_with_latest_row: [{ id: 'PS079', name: 'Currier Memorial Union School', closed: '2026-06-30' }],
  no_operator: [
    { id: 'PS002', name: 'ADDISON CENTRAL SCHOOL', file_year: 2020, count: 61, su: 'su/addison-northwest', counted_in_group: 1 },
    { id: 'PS035', name: 'BLACK RIVER US #39', file_year: 2020, count: 105, su: 'su/two-rivers', counted_in_group: null },
  ],
  outside_committees: [{ id: 'PS176', name: 'Marion W. Cross School', operator: 'town/norwich', count: 289 }],
  skipped_rows: 0,
  conflicting_school_years: 0,
  unknown_collections: [],
  datasets: [],
};

const names = new Map([['town/norwich', 'NORWICH']]);

describe('schoolYearLabel / schoolYearsText', () => {
  it('turns a file year into the school year it ends', () => {
    expect(schoolYearLabel(2020)).toBe('2019-20');
    expect(schoolYearLabel(2000)).toBe('1999-00');
  });
  it('joins runs of years into ranges', () => {
    expect(schoolYearsText([2004])).toBe('2003-04');
    expect(schoolYearsText([2004, 2005, 2006])).toBe('2003-04 to 2005-06');
    expect(schoolYearsText([2004, 2005, 2006, 2009])).toBe('2003-04 to 2005-06, 2008-09');
    expect(schoolYearsText([2004, 2006])).toBe('2003-04, 2005-06');
    expect(schoolYearsText([])).toBe('');
  });
});

describe('groupCountText', () => {
  it('says which group counted the school, or that none did', () => {
    expect(groupCountText(19)).toBe('Counted in group 19 only');
    expect(groupCountText(null)).toBe('Not counted in any group');
  });
});

describe('latestYearSentence', () => {
  it('names the latest school year', () => {
    expect(latestYearSentence(2026)).toBe('The latest year in the state file is 2025-26.');
  });
  it('is silent when there is no year, never printing 0', () => {
    expect(latestYearSentence(0)).toBeNull();
  });
});

describe('countsLine', () => {
  it('prints the three counts, with "none" for no new kinds of rows', () => {
    expect(countsLine(sample)).toBe(
      'Rows we could not read: 0. School years with rows that disagree: 0. New kinds of rows we have not seen before: none.',
    );
  });
  it('lists new kinds of rows', () => {
    expect(countsLine({ ...sample, skipped_rows: 3, conflicting_school_years: 2, unknown_collections: ['DC#99_X', 'DC#98_Y'] })).toBe(
      'Rows we could not read: 3. School years with rows that disagree: 2. New kinds of rows we have not seen before: DC#99_X, DC#98_Y.',
    );
  });
});

describe('coverageReport', () => {
  it('makes one section per list, with the count in the heading, in the brief order', () => {
    const r = coverageReport(sample, names);
    expect(r.nothing).toBeNull();
    expect(r.sections.map((s) => s.key)).toEqual([
      'not_in_registry',
      'open_without_latest_row',
      'closed_with_latest_row',
      'no_operator',
      'outside_committees',
    ]);
    expect(r.sections.map((s) => s.heading)).toEqual([
      'Schools in the state file that are not on our list (1)',
      'Open schools with no count in the latest year (1)',
      'Closed schools that still have a count in the latest year (1)',
      'Schools with no district on our list (2)',
      'Schools whose district is on no committee (1)',
    ]);
  });

  it('carries the explanatory text, one plain sentence for every list', () => {
    const r = coverageReport(sample, names, [2020, 2026]);
    const text = (k: string) => r.sections.find((s) => s.key === k)!.intro;
    expect(text('not_in_registry')).toBe(
      'None of these schools has a count in the years shown, so they change no number on the compare pages.',
    );
    expect(text('open_without_latest_row')).toBe(
      "These schools are open now, but the state's file has no count for them in 2025-26.",
    );
    expect(text('closed_with_latest_row')).toBe(
      'These schools closed after the count was taken. Their pupils still count for that year.',
    );
    expect(text('no_operator')).toBe(
      "We do not have a district for these schools yet, so they sit in no district's column. A school like this is added to a group total only when every district of its supervisory union that is on a committee list is in that one group.",
    );
    expect(text('outside_committees')).toBe(
      'These districts are not on any committee list, so their schools are on no compare page.',
    );
  });

  it('drops the year from the open-schools sentence when the latest year is not known', () => {
    const r = coverageReport({ ...sample, latest_file_year: 0 }, names, []);
    expect(r.sections.find((s) => s.key === 'open_without_latest_row')!.intro).toBe(
      "These schools are open now, but the state's file has no count for them.",
    );
  });

  describe('the "not on our list" sentence stays true', () => {
    const old =
      'These are older schools. Their pupils are left out of the years shown, and the districts near them are marked "may leave out closed schools".';
    const none =
      'None of these schools has a count in the years shown, so they change no number on the compare pages.';
    const intro = (cov: CompareCoverage, years: readonly number[]) =>
      coverageReport(cov, names, years).sections.find((s) => s.key === 'not_in_registry')!.intro;

    it('says none have a count when no school has a year among the comparison years', () => {
      expect(intro(sample, [2020, 2026])).toBe(none);
    });
    it('falls back to the marks sentence when one school has a comparison year', () => {
      const withYear = { ...sample, not_in_registry: [...sample.not_in_registry, { id: 'PS999', name: 'X', years: [2019, 2020] }] };
      expect(intro(withYear, [2020, 2026])).toBe(old);
    });
    it('falls back when the latest year is one of its years', () => {
      const withLatest = { ...sample, not_in_registry: [{ id: 'PS999', name: 'X', years: [2026] }] };
      expect(intro(withLatest, [2020])).toBe(old);
    });
    it('falls back when the comparison years are not known (cannot claim it)', () => {
      expect(intro(sample, [])).toBe(old);
    });
    it('says none have a count when the list is empty only if the years are known', () => {
      expect(intro({ ...sample, not_in_registry: [] }, [2020, 2026])).toBe(none);
    });
  });

  it('gives each section a heading id for its table to point at', () => {
    const r = coverageReport(sample, names, [2020, 2026]);
    expect(r.sections.map((s) => s.headingId)).toEqual([
      'coverage-not_in_registry',
      'coverage-open_without_latest_row',
      'coverage-closed_with_latest_row',
      'coverage-no_operator',
      'coverage-outside_committees',
    ]);
    expect(new Set(r.sections.map((s) => s.headingId)).size).toBe(5);
  });

  it('builds table rows exactly from the data, names untouched', () => {
    const r = coverageReport(sample, names);
    const rows = (k: string) => r.sections.find((s) => s.key === k)!.rows;
    expect(rows('not_in_registry')).toEqual([['PS028', 'BELVIDERE CENTRAL SCHOOL', '2003-04 to 2005-06, 2008-09']]);
    expect(rows('open_without_latest_row')).toEqual([['PI001', 'HANOVER HIGH SCHOOL']]);
    expect(rows('closed_with_latest_row')).toEqual([['PS079', 'Currier Memorial Union School', '2026-06-30']]);
    expect(rows('no_operator')).toEqual([
      ['PS002', 'ADDISON CENTRAL SCHOOL', '2019-20', '61', 'Counted in group 1 only'],
      ['PS035', 'BLACK RIVER US #39', '2019-20', '105', 'Not counted in any group'],
    ]);
    expect(rows('outside_committees')).toEqual([['PS176', 'Marion W. Cross School', 'Norwich', '289']]);
  });

  it('falls back to the plain slug name when a district is not in the lookup', () => {
    const r = coverageReport(sample, new Map());
    expect(r.sections.find((s) => s.key === 'outside_committees')!.rows[0]![2]).toBe('Norwich');
  });

  it('skips empty sections except the first', () => {
    const r = coverageReport({ ...sample, open_without_latest_row: [], no_operator: [], not_in_registry: [] }, names);
    expect(r.sections.map((s) => s.key)).toEqual(['not_in_registry', 'closed_with_latest_row', 'outside_committees']);
    expect(r.sections[0]!.heading).toBe('Schools in the state file that are not on our list (0)');
    expect(r.sections[0]!.rows).toEqual([]);
  });

  it('says "Nothing to report." once when every list is empty, with no bare heading', () => {
    const r = coverageReport(empty, names);
    expect(r.nothing).toBe('Nothing to report.');
    expect(r.sections).toEqual([]);
  });

  it('handles the no-committees document without printing a 0 year', () => {
    const r = coverageReport(empty, names);
    const everything = JSON.stringify([r, latestYearSentence(empty.latest_file_year), countsLine(empty)]);
    expect(everything).not.toMatch(/\b0 to\b|year in the state file is/);
    expect(countsLine(empty)).toContain('Rows we could not read: 0.');
  });
});

describe('comparisonFileYears', () => {
  it('turns the fall years of the rows into the file years the pages show, with no repeats', () => {
    const groups = [
      { rows: [{ fall_year: null }, { fall_year: 2025 }, { fall_year: 2019 }] },
      { rows: [{ fall_year: 2025 }, { fall_year: 2019 }] },
    ];
    expect(comparisonFileYears(groups)).toEqual([2020, 2026]);
  });
  it('is empty when no row has a year', () => {
    expect(comparisonFileYears([{ rows: [{ fall_year: null }] }])).toEqual([]);
    expect(comparisonFileYears([])).toEqual([]);
  });
});

describe('wording', () => {
  it('never uses a banned claim word', () => {
    const all = [
      ...Object.values(COVERAGE_WORDS).flatMap((v) => (typeof v === 'string' ? [v] : [])),
      ...coverageReport(sample, names, [2020, 2026]).sections.flatMap((s) => [s.heading, s.intro ?? '', ...s.columns]),
      countsLine(sample),
      latestYearSentence(2026) ?? '',
    ];
    for (const text of all) expect(text).not.toMatch(BANNED_CLAIM_WORDS);
    for (const text of all) expect(text).not.toMatch(/undefined|null|NaN|\[object/);
  });
});

describe('real data', () => {
  const real = JSON.parse(
    readFileSync(new URL('../generated/group-compare-coverage.json', import.meta.url), 'utf8'),
  ) as CompareCoverage;
  it('shows every list the file holds, with its real count', () => {
    const r = coverageReport(real, new Map());
    const counts = Object.fromEntries(r.sections.map((s) => [s.key, s.rows.length]));
    expect(counts).toEqual({
      not_in_registry: real.not_in_registry.length,
      open_without_latest_row: real.open_without_latest_row.length,
      closed_with_latest_row: real.closed_with_latest_row.length,
      no_operator: real.no_operator.length,
      outside_committees: real.outside_committees.length,
    });
    for (const s of r.sections) expect(s.heading).toMatch(new RegExp(`\\(${s.rows.length}\\)$`));
  });

  it('the "none of these has a count" sentence is used only when it is true for the real data', () => {
    const doc = JSON.parse(readFileSync(new URL('../generated/group-compare.json', import.meta.url), 'utf8')) as {
      groups: { rows: { fall_year: number | null }[] }[];
    };
    const years = comparisonFileYears(doc.groups);
    expect(years.length).toBeGreaterThan(0);
    const shown = new Set([...years, real.latest_file_year]);
    const anyShown = real.not_in_registry.some((s) => s.years.some((y) => shown.has(y)));
    const intro = coverageReport(real, new Map(), years).sections.find((s) => s.key === 'not_in_registry')!.intro!;
    expect(intro.startsWith('None of these schools has a count')).toBe(!anyShown);
    expect(real.not_in_registry.length).toBe(33);
  });
});

describe('datasetSections (one section per stage 2 file)', () => {
  const withSets: CompareCoverage = {
    ...sample,
    datasets: [
      {
        dataset: 'Chronic Absenteeism',
        latest_file_year: 2026,
        earlier_file_year: 2019,
        schools_latest: 283,
        withheld_latest: 68,
        not_in_registry: [{ id: 'PS393', name: 'HARWOOD UNION MIDDLE UHS', years: [2018, 2019] }],
      },
      {
        dataset: 'Student Information',
        latest_file_year: 2026,
        earlier_file_year: 2019,
        schools_latest: 282,
        withheld_latest: 2,
        not_in_registry: [],
      },
    ],
  };

  it('heads each section with the dataset and gives the brief\'s sentence', () => {
    const out = datasetSections(withSets);
    expect(out.map((s) => s.heading)).toEqual(['Chronic Absenteeism', 'Student Information']);
    expect(out[0]!.text).toBe('Latest year: 2025-26. Schools: 283. Schools with a hidden figure: 68.');
    expect(out[1]!.text).toBe('Latest year: 2025-26. Schools: 282. Schools with a hidden figure: 2.');
  });

  it('carries the not-on-our-list table only when it has rows', () => {
    const out = datasetSections(withSets);
    expect(out[0]!.rows).toEqual([['PS393', 'HARWOOD UNION MIDDLE UHS', '2017-18, 2018-19']]);
    expect(out[0]!.columns).toEqual(['School ID', 'School', 'School years in the state file']);
    expect(out[1]!.rows).toEqual([]);
    expect(new Set(out.map((s) => s.headingId)).size).toBe(2);
  });

  it('says so when the file gives a school no name, rather than printing "null"', () => {
    const cov = { ...withSets, datasets: [{ ...withSets.datasets[0]!, not_in_registry: [{ id: 'PS028', name: 'null', years: [2004] }] }] };
    expect(datasetSections(cov)[0]!.rows[0]![1]).toBe('No name in the file');
  });

  it('is empty when there are no stage 2 files', () => {
    expect(datasetSections(empty)).toEqual([]);
  });

  it('never uses a banned claim word', () => {
    for (const s of datasetSections(withSets)) {
      for (const t of [s.heading, s.text, s.tableTitle, ...s.columns]) expect(t).not.toMatch(BANNED_CLAIM_WORDS);
    }
  });
});
