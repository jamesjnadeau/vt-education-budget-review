import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CasePage, EconomicsPublication, MeasurePage } from './economics.ts';
import { andList, casesAlphabetical, changeRows, economicsPaths, formatChange, howManyWords, isBusinessMeasure, METHOD_SLUG, numberWord, unitText, voteText, voteWhen } from './economics-pages.ts';

const HERE = new URL('.', import.meta.url).pathname;
const SITE = join(HERE, '..', '..');

function measure(id: string, over: Partial<MeasurePage> = {}): MeasurePage {
  return {
    id,
    title: id,
    unit: 'count',
    unit_label: 'businesses',
    change_unit: 'count',
    precision: 'records',
    survey: false,
    source_keys: [],
    case_line: 'town/a',
    rough: false,
    lines: {},
    parts: {},
    median: [],
    changes: [
      {
        label: 'Alpha',
        entity: 'town/a',
        y0: 2010,
        y1: 2018,
        case_change: -2,
        comparison_median_change: 6.5,
        comparison_n: 4,
        difference: -8.5,
        kind: 'change',
        reading: 'Alpha lost about 2 businesses between 2010 and 2018. The towns that kept their schools gained about 6.5 over the same years.',
      },
    ],
    reading: 'Alpha lost about 2 businesses between 2010 and 2018.',
    ...over,
  };
}

function casePage(slug: string, label: string): CasePage {
  return {
    slug,
    entity: `town/${slug}`,
    label,
    school: 'A School',
    towns: [{ entity: `town/${slug}`, name: label }],
    combined: false,
    names: {},
    dates: { closure_vote: { year: 2009, date: null }, last_year_open: '2009-10', merger_vote: null, merger_effective_fy: null, citations: [] },
    events: [],
    window: { closure: 2010, merger_effective: null, town_alone_last_year: 2025, latest_data_year: 2025, comparison_first_year: 2009, comparison_last_year: 2018 },
    comparisons: [],
    removed: [],
    groups: [],
  };
}

const pub = (published: boolean, cases: CasePage[]): Pick<EconomicsPublication, 'published' | 'cases'> => ({ published, cases });
const THREE = [casePage('plymouth', 'Plymouth'), casePage('granville', 'Granville-Hancock'), casePage('morgan', 'Morgan')];

describe('economicsPaths (the launch gate for routes)', () => {
  it('builds no route at all when the section is not published', () => {
    expect(economicsPaths(pub(false, []))).toEqual([]);
    // Even if a publication carried cases, an unpublished one builds nothing.
    expect(economicsPaths(pub(false, THREE))).toEqual([]);
  });

  it('builds the overview, the method page and one page per case when published', () => {
    const routes = economicsPaths(pub(true, THREE));
    expect(routes.map((r) => r.params.page)).toEqual([undefined, 'method', 'granville', 'morgan', 'plymouth']);
    expect(routes[0]!.props).toEqual({ kind: 'overview' });
    expect(routes[1]!.props).toEqual({ kind: 'method' });
    expect(routes[2]!.props).toEqual({ kind: 'case', slug: 'granville' });
  });

  it('refuses a case called "method", which would hide the method page', () => {
    expect(() => economicsPaths(pub(true, [casePage(METHOD_SLUG, 'Method')]))).toThrow(/method page/);
  });
});

describe('overview order', () => {
  it('lists the cases A to Z by label, whatever order they arrive in', () => {
    const labels = casesAlphabetical({ cases: [THREE[0]!, THREE[2]!, THREE[1]!] }).map((c) => c.label);
    expect(labels).toEqual(['Granville-Hancock', 'Morgan', 'Plymouth']);
    expect(casesAlphabetical({ cases: [...THREE].reverse() }).map((c) => c.label)).toEqual(labels);
  });
});

describe('writing a change in words', () => {
  it('says up and down, with the unit', () => {
    expect(formatChange('count', 'people', 21)).toBe('up 21 people');
    expect(formatChange('count', 'businesses', -2)).toBe('down 2 businesses');
    expect(formatChange('count', 'businesses', 1)).toBe('up 1 business');
    expect(formatChange('count', 'people', 1)).toBe('up 1 person');
    expect(formatChange('count', 'new registrations a year', 7.5)).toBe('up 7.5 new registrations a year');
    expect(formatChange('dollars', 'per pupil', 6755.66)).toBe('up $6,756 per pupil');
    expect(formatChange('dollars', '$', -1627.4)).toBe('down $1,627');
    expect(formatChange('index', 'index points', 0.4968)).toBe('up 0.50 index points');
    expect(formatChange('points', 'percentage points', -4.057)).toBe('down 4.1 percentage points');
  });
  it('says no change for a change that rounds to zero', () => {
    expect(formatChange('count', 'jobs', 0)).toBe('no change');
    expect(formatChange('index', 'index points', 0.001)).toBe('no change');
  });
  it('writes a small count in words, and how many comparison towns the cases have', () => {
    expect([3, 4, 5, 0, 11].map(numberWord)).toEqual(['three', 'four', 'five', 'no', '11']);
    expect(howManyWords([5, 5, 5])).toBe('five');
    expect(howManyWords([4, 5, 4])).toBe('four or five');
    expect(howManyWords([3, 5, 4])).toBe('three to five');
  });
  it('lists names with and', () => {
    expect(andList(['A'])).toBe('A');
    expect(andList(['A', 'B'])).toBe('A and B');
    expect(andList(['A', 'B', 'C'])).toBe('A, B and C');
  });
});

describe('changeRows', () => {
  it('shows the town and the comparison median side by side, with the years used', () => {
    const rows = changeRows(measure('zbp_establishments'));
    expect(rows).toEqual([{ label: 'Alpha', years: '2010 to 2018', town: 'down 2 businesses', comparison: 'up 6.5 businesses', sure: true }]);
  });
  it('shows nothing for a change with not enough years', () => {
    const m = measure('sos_ended', { changes: [{ ...measure('x').changes[0]!, kind: 'not_enough', y0: null, case_change: null, comparison_median_change: null, difference: null }] });
    expect(changeRows(m)).toEqual([]);
  });
  it('marks a change inside the margin of error as not sure', () => {
    const m = measure('median_income', { unit: 'dollars', change_unit: 'dollars', unit_label: '$', changes: [{ ...measure('x').changes[0]!, kind: 'cant_tell', case_change: 12500, comparison_median_change: 7245 }] });
    expect(changeRows(m)).toEqual([{ label: 'Alpha', years: '2010 to 2018', town: 'up $12,500', comparison: 'up $7,245', sure: false }]);
  });
  it('never writes a percent sign beside a business measure', () => {
    for (const id of ['zbp_establishments', 'dol_establishments', 'dol_employment_private', 'sos_formed', 'sos_ended_administrative', 'sos_assumed_formed']) {
      expect(isBusinessMeasure(id)).toBe(true);
      const m = measure(id, { unit_label: 'new registrations a year' });
      expect(JSON.stringify(changeRows(m))).not.toContain('%');
    }
    expect(isBusinessMeasure('under18_share')).toBe(false);
  });
});

describe('unitText', () => {
  it('says what each kind of number is, in words', () => {
    expect(unitText({ id: 'under18_share', unit: 'share', unit_label: 'percentage points' })).toBe('Percent of all residents.');
    expect(unitText({ id: 'seasonal_share_acs', unit: 'share', unit_label: 'percentage points' })).toBe('Percent of all homes.');
    expect(unitText({ id: 'poverty_rate', unit: 'share', unit_label: 'percentage points' })).toMatch(/poverty line/);
    expect(unitText({ id: 'gini', unit: 'rate', unit_label: 'Gini points' })).toMatch(/^Gini index: 0 means/);
    expect(unitText({ id: 'dol_employment', unit: 'count', unit_label: 'jobs' })).toBe('Number of jobs.');
    expect(unitText({ id: 'tax_homestead_rel', unit: 'index', unit_label: 'index points' })).toMatch(/1\.00 means the same as the state/);
  });
  it('writes no percent sign for a count', () => {
    for (const id of ['sos_formed', 'zbp_establishments', 'dol_employment_private']) expect(unitText({ id, unit: 'count', unit_label: 'x' })).not.toContain('%');
  });
});

describe('voteText', () => {
  it('writes a full date, or the year alone when no date is on file', () => {
    expect(voteText({ year: 2012, date: '2012-03-05' })).toBe('March 5, 2012');
    expect(voteText({ year: 2009, date: null })).toBe('2009');
    expect(voteWhen({ year: 2012, date: '2012-03-05' })).toBe('on March 5, 2012');
    expect(voteWhen({ year: 2009, date: null })).toBe('in 2009');
  });
});

// The pages never say a closure caused something or had an effect. Read the
// page and component source, where the words are written.
describe('page copy', () => {
  const dirs = [join(SITE, 'src', 'pages', 'economics'), join(SITE, 'src', 'components')];
  const files = dirs.flatMap((d) => (existsSync(d) ? readdirSync(d).filter((f) => /^(\[\.\.\.page\]|Econ[A-Za-z]*)\.astro$/.test(f)).map((f) => join(d, f)) : []));

  it('finds the economics page and component files', () => {
    expect(files.some((f) => f.endsWith('[...page].astro'))).toBe(true);
    expect(files.some((f) => f.endsWith('EconCase.astro'))).toBe(true);
  });

  it.each(files.map((f) => [f.slice(SITE.length + 1), f]))('%s never says "effect" or "cause"', (_name, file) => {
    const text = readFileSync(file as string, 'utf8')
      // Only what a visitor can read: drop the frontmatter fence and comments.
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/<!--[\s\S]*?-->/g, '');
    expect(text).not.toMatch(/\b(effects?|affects?|caus(?:e|es|ed|ing|al|ation))\b/i);
  });
});

// Checked against the built site when it has been built.
describe('built output', () => {
  const dist = join(SITE, 'dist');
  const generated = join(SITE, 'src', 'generated', 'economics.json');
  const built = existsSync(join(dist, 'index.html')) && existsSync(generated);

  it.skipIf(!built)('has /economics/ only when the section is published', () => {
    const published = (JSON.parse(readFileSync(generated, 'utf8')) as { published: boolean }).published;
    expect(existsSync(join(dist, 'economics', 'index.html'))).toBe(published);
  });

  it.skipIf(!built)('shows the Economics link in the header and footer only when the section is published', () => {
    const published = (JSON.parse(readFileSync(generated, 'utf8')) as { published: boolean }).published;
    const home = readFileSync(join(dist, 'index.html'), 'utf8');
    const links = [...home.matchAll(/<a href="\/economics\/">Economics<\/a>/g)].length;
    expect(links).toBe(published ? 2 : 0);
  });

  it.skipIf(!built || !existsSync(join(dist, 'economics')))('names a removed town only where the page says it was taken out', () => {
    const cases = (JSON.parse(readFileSync(generated, 'utf8')) as { cases: CasePage[] }).cases;
    const gone = cases.flatMap((c) => c.removed.map((r) => ({ name: r.name, slug: c.slug })));
    expect(gone.map((g) => g.name).sort()).toEqual(['Bethel', 'Ludlow']);
    const pages = readdirSync(join(dist, 'economics'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    expect(pages.sort()).toEqual(['granville', 'method', 'morgan', 'plymouth']);
    const text = (page: string | null) =>
      readFileSync(join(dist, 'economics', ...(page ? [page] : []), 'index.html'), 'utf8')
        .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
        .replace(/<[^>]+>/g, ' ');
    for (const page of [null, 'morgan', 'granville', 'plymouth', 'method']) {
      const t = text(page);
      for (const g of gone) {
        const mentioned = new RegExp(`\\b${g.name}\\b`).test(t);
        // The method page says it for every removal; a town's own page says it only for the town that lost one.
        expect(mentioned, `${page ?? 'overview'} ${g.name}`).toBe(page === 'method' || page === g.slug);
      }
    }
  });

  it.skipIf(!built || !existsSync(join(dist, 'economics')))('writes no percent sign inside a business chart', () => {
    const pages = readdirSync(join(dist, 'economics'), { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'method');
    expect(pages.length).toBeGreaterThan(0);
    for (const d of pages) {
      const html = readFileSync(join(dist, 'economics', d.name, 'index.html'), 'utf8');
      const figures = [...html.matchAll(/<figure class="econ-series[^>]*data-measure="((?:sos|zbp|dol)_[a-z_]+)"[\s\S]*?<\/figure>/g)];
      expect(figures.length, d.name).toBeGreaterThan(5);
      for (const f of figures) expect(f[0], `${d.name} ${f[1]}`).not.toContain('%');
    }
  });
});
