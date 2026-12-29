import { describe, expect, it } from 'vitest';

import {
  combinerLinkFields,
  combinerOpeningStep,
  decodeCombiner,
  encodeCombiner,
  linkFigureNote,
  shareCombinerUrl,
  unknownDistrictNote,
  type CombinerShareState,
} from './combiner-share.ts';
import { clampOpeningStep } from './combiner-groups.ts';
import { COPY } from './combiner-lower-limit.ts';
import { COMBINER_STEP_SET } from './combiner-steps.ts';
import type { CombinerData } from './combiner-view.ts';

const KNOWN = new Set(['town/burlington', 'town/winooski', 'town/south-burlington', 'ud/maple-run-57']);

const BLANK_EXTRAS = {
  statePlaced: '',
  poverty: '',
  el: '',
  school: '',
  enrollment: '',
  schoolIn: '',
  avg: '',
  povertyEstimate: false,
  elEstimate: false,
} as const;

const BASE: CombinerShareState = {
  year: 2026,
  districts: ['town/burlington', 'town/winooski'],
  factor: '1',
  act84: '0',
  density: '',
  ...BLANK_EXTRAS,
};

describe('combiner share link', () => {
  it('round-trips every field', () => {
    const state: CombinerShareState = {
      year: 2026,
      districts: ['town/burlington', 'town/winooski', 'ud/maple-run-57'],
      factor: '0.95',
      act84: '0.05',
      density: '42.5',
      statePlaced: '3',
      poverty: '410',
      el: '96',
      school: 'Fletcher Elementary',
      enrollment: '80',
      schoolIn: 'ud/maple-run-57',
      avg: '13500',
      povertyEstimate: false,
      elEstimate: false,
    };
    const decoded = decodeCombiner(encodeCombiner(state), KNOWN);
    expect(decoded.state).toEqual(state);
    expect(decoded.unknown).toEqual([]);
    expect(decoded.ignoredYear).toBeNull();
  });

  it('accepts the five fields the brief names, without the optional ones', () => {
    const query = encodeCombiner({ year: 2026, districts: ['town/burlington'], factor: '1', act84: '0', density: '30' });
    expect(decodeCombiner(query, KNOWN).state).toEqual({
      ...BASE,
      districts: ['town/burlington'],
      density: '30',
    });
  });

  it('leaves a blank factor (and every other blank) out of the URL', () => {
    const params = new URLSearchParams(encodeCombiner({ ...BASE, factor: '', act84: '  ' }));
    expect(params.has('factor')).toBe(false);
    expect(params.has('act84')).toBe(false);
    expect(params.has('density')).toBe(false);
    expect(params.has('poverty')).toBe(false);
    expect([...params.keys()]).toEqual(['y', 'd']);
  });

  it('puts an unknown district slug in `unknown`, not in `districts`, and does not throw', () => {
    const decoded = decodeCombiner('y=2026&d=town/burlington,ud/nope,town/winooski', KNOWN);
    expect(decoded.state.districts).toEqual(['town/burlington', 'town/winooski']);
    expect(decoded.unknown).toEqual(['ud/nope']);
  });

  it('ignores an unsupported year, and flags it instead of throwing', () => {
    const decoded = decodeCombiner('y=2027&d=town/burlington', KNOWN);
    expect(decoded.state.year).toBe(2026);
    expect(decoded.ignoredYear).toBe('2027');

    const garbled = decodeCombiner('y=next-year', KNOWN);
    expect(garbled.state.year).toBe(2026);
    expect(garbled.ignoredYear).toBe('next-year');
  });

  it('ignores unrelated params such as utm_source', () => {
    const decoded = decodeCombiner('utm_source=newsletter&d=town/burlington,town/winooski&factor=1&act84=0', KNOWN);
    expect(decoded.state).toEqual(BASE);
    expect(decoded.unknown).toEqual([]);
  });

  it('drops repeated and empty slugs and tolerates a mangled query', () => {
    const decoded = decodeCombiner('?d=town/burlington,,town/burlington, town/winooski&%%%=1', KNOWN);
    expect(decoded.state.districts).toEqual(['town/burlington', 'town/winooski']);
    expect(() => decodeCombiner('%E0%A4%A', KNOWN)).not.toThrow();
  });

  it('builds a URL that is just the base when nothing is set', () => {
    const empty: CombinerShareState = { ...BASE, districts: [], factor: '', act84: '' };
    expect(shareCombinerUrl('https://example.org/combiner/', empty)).toBe(
      'https://example.org/combiner/?y=2026',
    );
    expect(shareCombinerUrl('https://example.org/combiner/', BASE)).toMatch(/^https:\/\/example\.org\/combiner\/\?y=2026&d=/);
  });
});

describe('the note about figures a link filled in', () => {
  const PUBLISHED = 13_497;
  const LINK_NOTE_LEAD =
    'Whoever made the link chose these. Each one came from that person, unless its line says it was filled from the State’s counts. ' +
    'All of them are estimates, and the result depends heavily on them. Check them, or change them, before you rely on the result.';
  const note = (query: string) => linkFigureNote(decodeCombiner(query, KNOWN).state, PUBLISHED);

  it('lists each figure the link filled and says it came from whoever made the link', () => {
    const got = note('y=2026&d=town/burlington,town/winooski&factor=0.95&act84=0.05&density=60&state_placed=2&poverty=200&el=5');
    expect(got?.items).toEqual([
      'Spending factor: 0.95.',
      'Pooled Act 84 decrease: 0.05 dollars per $100.',
      'Population density: 60 people per square mile.',
      'State-placed students: 2.',
      'Students from lower-income homes: 200.',
      'English learners: 5.',
    ]);
    expect(got?.lead).toMatch(/whoever made the link/i);
    expect(got?.lead).toBe(LINK_NOTE_LEAD);
  });

  it('never says a figure filled from the State’s counts is not from the State: the lead names those lines', () => {
    const got = linkFigureNote(
      { ...decodeCombiner('d=town/burlington&poverty_est=1&school=Oak&enrollment=40', KNOWN).state, schoolEstimates: [1] },
      PUBLISHED,
    );
    expect(got?.items).toEqual([
      'A small school’s average enrollment: 40, filled from the State’s October 1 counts as an estimate.',
      'Students from lower-income homes: filled from the State’s town-level counts as an estimate.',
      'A small school: Oak.',
    ]);
    expect(got?.lead).toBe(LINK_NOTE_LEAD);
    expect(got?.lead).not.toMatch(/not from the State/);
    expect(got?.lead).toContain('filled from the State’s counts');
    expect(got?.lead).not.toContain("'");
  });

  it('flags a statewide average that differs from the published one, and skips one that matches', () => {
    expect(note('d=town/burlington&avg=14000')?.items).toEqual([
      'Statewide average spending per weighted student: $14,000. This is not the State’s published figure, which is $13,497.',
    ]);
    expect(note('d=town/burlington&avg=13497')).toBeNull();
    expect(linkFigureNote(decodeCombiner('avg=14000', KNOWN).state, null)?.items).toEqual([
      'Statewide average spending per weighted student: $14,000.',
    ]);
  });

  it('says nothing for a link that only carries districts and the page’s own starting values', () => {
    expect(note('y=2026&d=town/burlington,town/winooski&factor=1&act84=0')).toBeNull();
    expect(note('')).toBeNull();
  });

  it('names a small school and its enrollment, and cuts long text short', () => {
    const got = note(`school=${'x'.repeat(200)}&enrollment=80`);
    expect(got?.items).toContain('A small school’s average enrollment: 80.');
    const school = got?.items.find((i) => i.startsWith('A small school:')) ?? '';
    expect(school.length).toBeLessThan(60);
    expect(school).toMatch(/…\.$/);
  });
});

describe('the note about districts a link names that the page does not know', () => {
  it('is null when every district is known', () => {
    expect(unknownDistrictNote([])).toBeNull();
  });

  it('names one or a few in full', () => {
    expect(unknownDistrictNote(['ud/nope'])).toEqual({
      title: 'This link names a district this page does not know. It was left out.',
      lead: '',
      items: ['ud/nope'],
    });
    expect(unknownDistrictNote(['a', 'b', 'c'])?.items).toEqual(['a', 'b', 'c']);
  });

  it('gives a count and at most three names, each cut short', () => {
    const many = Array.from({ length: 50 }, (_, i) => `ud/${'z'.repeat(100)}-${i}`);
    const got = unknownDistrictNote(many);
    expect(got?.title).toBe('This link names 50 districts this page does not know. They were left out.');
    expect(got?.items).toHaveLength(3);
    for (const name of got?.items ?? []) expect(name.length).toBeLessThanOrEqual(40);
    expect(got?.lead).toBe('The first 3 are below, and 47 more are not shown.');
  });

  it('works on a decoded link', () => {
    const decoded = decodeCombiner('d=town/burlington,ud/one,ud/two,ud/three,ud/four', KNOWN);
    expect(unknownDistrictNote(decoded.unknown)?.lead).toBe('The first 3 are below, and 1 more is not shown.');
  });
});

describe('the new formula step’s three boxes in the link', () => {
  /** A link from before these boxes, taken from the tests above, and the state it has always decoded to. */
  const OLD_LINK = 'y=2026&d=town/burlington,town/winooski&factor=0.95&act84=0.05&density=60&state_placed=2&poverty=200&el=5';
  const OLD_STATE: CombinerShareState = {
    ...BASE,
    factor: '0.95',
    act84: '0.05',
    density: '60',
    statePlaced: '2',
    poverty: '200',
    el: '5',
  };

  it('round-trips the statewide rate, the yield and the FY2025 spending', () => {
    const state: CombinerShareState = { ...BASE, frate: '0.9', fyield: '11500', fy2025: '25000000' };
    const query = encodeCombiner(state);
    const params = new URLSearchParams(query);
    expect(params.get('frate')).toBe('0.9');
    expect(params.get('fyield')).toBe('11500');
    expect(params.get('fy2025')).toBe('25000000');
    expect(decodeCombiner(query, KNOWN).state).toEqual(state);
  });

  it('leaves a blank one out of the URL, and trims what it keeps', () => {
    const params = new URLSearchParams(encodeCombiner({ ...BASE, frate: ' 0.9 ', fyield: '  ', fy2025: '' }));
    expect(params.get('frate')).toBe('0.9');
    expect(params.has('fyield')).toBe(false);
    expect(params.has('fy2025')).toBe(false);
  });

  it('decodes an old link exactly as before: the three boxes read as blank', () => {
    const decoded = decodeCombiner(OLD_LINK, KNOWN);
    expect(decoded.state).toEqual(OLD_STATE);
    expect(Object.keys(decoded.state)).toEqual(Object.keys(OLD_STATE));
    expect(decoded.state.frate ?? '').toBe('');
    expect(decoded.state.fyield ?? '').toBe('');
    expect(decoded.state.fy2025 ?? '').toBe('');
    // ...and an old state encodes to the same link it always did.
    expect(encodeCombiner(OLD_STATE)).toBe(OLD_LINK.replace(/\//g, '%2F').replace(/,/g, '%2C'));
  });

  it('decodes a blank or spaces-only box as blank', () => {
    const s = decodeCombiner('d=town/burlington&frate=&fyield=%20%20&fy2025=7', KNOWN).state;
    expect(s.frate ?? '').toBe('');
    expect(s.fyield ?? '').toBe('');
    expect(s.fy2025).toBe('7');
  });
});

describe('the fields a link carries, for the opening step', () => {
  it('lists each of the combiner’s own params that has a value, in link order', () => {
    expect(
      combinerLinkFields(
        '?y=2026&d=ud/a,ud/b&factor=1&act84=0&density=3&state_placed=1&poverty=2&el=3&school=S&enrollment=4' +
          '&school_in=ud/a&avg=13000&poverty_est=1&el_est=1&frate=0.9&fyield=11000&fy2025=5',
      ),
    ).toEqual([
      'y', 'd', 'factor', 'act84', 'density', 'state_placed', 'poverty', 'el', 'school', 'enrollment',
      'school_in', 'avg', 'poverty_est', 'el_est', 'frate', 'fyield', 'fy2025',
    ]);
  });

  it('skips params that are not the combiner’s, and blank ones', () => {
    expect(combinerLinkFields('utm_source=x&fbclid=y')).toEqual([]);
    expect(combinerLinkFields('d=&factor=%20&frate=0.9')).toEqual(['frate']);
    expect(combinerLinkFields('')).toEqual([]);
  });
});

describe('the step a combiner link opens at', () => {
  const ids = COMBINER_STEP_SET.ids;
  const at = (search: string, hash = '') => ids[combinerOpeningStep(search, hash, ids)];

  it('opens at Start with no params, a tracking param, a blank district list, or only the year', () => {
    expect(at('')).toBe('start');
    expect(at('?utm_source=x')).toBe('start');
    expect(at('?d=')).toBe('start');
    expect(at('?y=2026')).toBe('start');
    expect(at('?y=2026&d=&utm_source=x')).toBe('start');
  });

  it('opens at Result when the link picks districts or fills a box', () => {
    expect(at('?d=ud/a,ud/b')).toBe('result');
    expect(at('?y=2026&factor=0.9')).toBe('result');
    expect(at('?poverty_est=1')).toBe('result');
    expect(at('?d=ud/a,ud/b&frate=0.9')).toBe('result');
  });

  it('opens at the new formula step when the link fills only its boxes', () => {
    expect(at('?frate=0.9')).toBe('compare');
    expect(at('?y=2026&fyield=11000&fy2025=5')).toBe('compare');
  });

  it('lets a valid #step-N win', () => {
    expect(at('?d=ud/a,ud/b', '#step-3')).toBe('students');
    expect(at('', '#step-9')).toBe('compare');
    expect(at('?d=ud/a,ud/b', '#step-10')).toBe('result');
  });
});

describe('estimate flags', () => {
  it('round-trips both flags and leaves the filled number out of the link', () => {
    const state: CombinerShareState = { ...BASE, poverty: '410', el: '96', povertyEstimate: true, elEstimate: true };
    const query = encodeCombiner(state);
    expect(query).toContain('poverty_est=1');
    expect(query).toContain('el_est=1');
    expect(query).not.toContain('poverty=');
    expect(query).not.toContain('el=');
    const back = decodeCombiner(query, KNOWN).state;
    expect(back.povertyEstimate).toBe(true);
    expect(back.elEstimate).toBe(true);
  });

  it('leaves the params out when false, so old links are unchanged', () => {
    const query = encodeCombiner({ ...BASE, poverty: '410' });
    expect(query).not.toContain('_est');
    expect(query).toContain('poverty=410');
    const old = decodeCombiner('y=2026&d=town/burlington&poverty=5', KNOWN).state;
    expect(old.povertyEstimate).toBe(false);
    expect(old.elEstimate).toBe(false);
  });

  it('reads only exactly 1 as true', () => {
    const s = decodeCombiner('d=town/burlington&poverty_est=2&el_est=true', KNOWN).state;
    expect(s.povertyEstimate).toBe(false);
    expect(s.elEstimate).toBe(false);
  });

  it('notes estimate-filled figures only when flagged, and not as the sharer’s entries', () => {
    const flagged = linkFigureNote(decodeCombiner('d=town/burlington&poverty_est=1', KNOWN).state, 13_497);
    expect(flagged?.items.join(' ')).toMatch(/Students from lower-income homes: filled from the State’s town-level counts as an estimate/);
    expect(flagged?.items.join(' ')).not.toMatch(/English learners/);
    expect(linkFigureNote(decodeCombiner('d=town/burlington', KNOWN).state, 13_497)).toBeNull();
  });
});

describe('the lower-limit switch in the link', () => {
  const ids = COMBINER_STEP_SET.ids;
  const NO_DATA: CombinerData = { fiscal_year: 2026, districts: {}, towns: {}, sus: {}, groupings: [] };

  it('writes lower=1 only when the switch is on, after the estimate flags and before the compare fields', () => {
    const on = encodeCombiner({
      ...BASE,
      poverty: '410',
      povertyEstimate: true,
      elEstimate: true,
      frate: '0.9',
      lowerLimits: true,
    });
    expect(on).toBe(
      'y=2026&d=town%2Fburlington%2Ctown%2Fwinooski&factor=1&act84=0&poverty_est=1&el_est=1&lower=1&frate=0.9',
    );
    expect(encodeCombiner({ ...BASE, lowerLimits: true })).toBe(
      'y=2026&d=town%2Fburlington%2Ctown%2Fwinooski&factor=1&act84=0&lower=1',
    );
  });

  it('leaves lower out when the switch is off or absent', () => {
    expect(encodeCombiner({ ...BASE, lowerLimits: false })).not.toContain('lower');
    expect(encodeCombiner(BASE)).not.toContain('lower');
    expect(encodeCombiner({ ...BASE, lowerLimits: false })).toBe(encodeCombiner(BASE));
  });

  it('decodes lower=1 to lowerLimits: true and round-trips it', () => {
    const decoded = decodeCombiner('?y=2026&d=town/burlington,town/winooski&lower=1', KNOWN);
    expect(decoded.state.lowerLimits).toBe(true);
    const state: CombinerShareState = { ...BASE, lowerLimits: true, frate: '0.9' };
    expect(decodeCombiner(encodeCombiner(state), KNOWN).state).toEqual(state);
  });

  it('decodes an old link to exactly the object it always did, with no lowerLimits key', () => {
    const full = decodeCombiner(
      'y=2026&d=town/burlington,town/winooski&factor=1&act84=0.05&poverty_est=1&frate=1.2',
      KNOWN,
    );
    expect(full).toEqual({
      state: {
        year: 2026,
        districts: ['town/burlington', 'town/winooski'],
        factor: '1',
        act84: '0.05',
        density: '',
        statePlaced: '',
        poverty: '',
        el: '',
        school: '',
        enrollment: '',
        schoolIn: '',
        avg: '',
        povertyEstimate: true,
        elEstimate: false,
        frate: '1.2',
      },
      unknown: [],
      ignoredYear: null,
    });
    expect('lowerLimits' in full.state).toBe(false);
    const bare = decodeCombiner('?y=2026&d=town/burlington,town/winooski', KNOWN);
    expect(bare).toEqual({
      state: {
        year: 2026,
        districts: ['town/burlington', 'town/winooski'],
        factor: '',
        act84: '',
        density: '',
        statePlaced: '',
        poverty: '',
        el: '',
        school: '',
        enrollment: '',
        schoolIn: '',
        avg: '',
        povertyEstimate: false,
        elEstimate: false,
      },
      unknown: [],
      ignoredYear: null,
    });
    expect(Object.keys(bare.state)).not.toContain('lowerLimits');
  });

  it('sets the key only for exactly lower=1', () => {
    for (const q of ['lower=0', 'lower=true', 'lower=', 'lower=2', 'lower=11', 'lower']) {
      const state = decodeCombiner(`?y=2026&d=town/burlington&${q}`, KNOWN).state;
      expect(Object.keys(state), q).not.toContain('lowerLimits');
    }
    expect(decodeCombiner('?lower=%201%20', KNOWN).state.lowerLimits).toBe(true);
  });

  it('counts lower=1 as a link field, in link order, and lower=0 or a blank lower as none', () => {
    expect(combinerLinkFields('?lower=1')).toEqual(['lower']);
    expect(combinerLinkFields('?y=2026&d=ud/a&poverty_est=1&el_est=1&lower=1&frate=0.9')).toEqual([
      'y', 'd', 'poverty_est', 'el_est', 'lower', 'frate',
    ]);
    expect(combinerLinkFields('?lower=')).toEqual([]);
  });

  it('opens a ?lower=1 link at Result, then at step 2 when no district can be combined', () => {
    const index = combinerOpeningStep('?lower=1', '', ids);
    expect(index).toBe(ids.indexOf('result'));
    expect(clampOpeningStep(index, [], NO_DATA, 'lower_limits')).toBe(1);
    expect(ids[clampOpeningStep(index, [], NO_DATA, 'lower_limits')]).toBe('districts');
    // The year alone still opens at Start, and an old link with districts opens at Result as before.
    expect(combinerOpeningStep('?y=2026', '', ids)).toBe(0);
    expect(combinerOpeningStep('?d=ud/a,ud/b', '', ids)).toBe(ids.indexOf('result'));
  });

  it('adds the link note when the switch is on, and only that when nothing else was filled', () => {
    const note = linkFigureNote({ ...BASE, lowerLimits: true }, 13_497);
    expect(note?.items).toEqual([COPY.linkNote]);
    expect(linkFigureNote({ ...BASE, lowerLimits: false }, 13_497)).toBeNull();
    expect(linkFigureNote(BASE, 13_497)).toBeNull();
    const withOthers = linkFigureNote({ ...BASE, density: '40', lowerLimits: true }, 13_497);
    expect(withOthers?.items).toContain(COPY.linkNote);
    expect(withOthers?.items).toHaveLength(2);
  });
});

describe('several small schools in the link', () => {
  const PUBLISHED = 13_497;

  it('decodes an old one-school link to the same row-1 fields, with no extra rows (no extraSchools key)', () => {
    const decoded = decodeCombiner('?school=A&enrollment=80&school_in=ud%2Fx', KNOWN);
    expect(decoded.state).toEqual({ ...BASE, districts: [], factor: '', act84: '', school: 'A', enrollment: '80', schoolIn: 'ud/x' });
    expect('extraSchools' in decoded.state).toBe(false);
    expect(decoded.state.extraSchools ?? []).toEqual([]);
  });

  it('writes rows 2..10 as school_n, enrollment_n, school_in_n right after row 1, in row order, whatever order they come in', () => {
    const state: CombinerShareState = {
      ...BASE,
      school: 'Hill',
      enrollment: '80',
      schoolIn: 'town/burlington',
      avg: '13000',
      extraSchools: [
        { row: 3, school: 'Pine School', enrollment: '12', schoolIn: 'town/burlington' },
        { row: 2, school: 'Oak', enrollment: '40', schoolIn: 'town/winooski' },
      ],
    };
    const query = encodeCombiner(state);
    expect(query).toBe(
      'y=2026&d=town%2Fburlington%2Ctown%2Fwinooski&factor=1&act84=0' +
        '&school=Hill&enrollment=80&school_in=town%2Fburlington' +
        '&school_2=Oak&enrollment_2=40&school_in_2=town%2Fwinooski' +
        '&school_3=Pine+School&enrollment_3=12&school_in_3=town%2Fburlington' +
        '&avg=13000',
    );
    // Stable: the same rows in row order write the same link.
    expect(encodeCombiner({ ...state, extraSchools: [...(state.extraSchools ?? [])].reverse() })).toBe(query);
    expect(decodeCombiner(query, KNOWN).state).toEqual({
      ...state,
      extraSchools: [
        { row: 2, school: 'Oak', enrollment: '40', schoolIn: 'town/winooski' },
        { row: 3, school: 'Pine School', enrollment: '12', schoolIn: 'town/burlington' },
      ],
    });
  });

  it('leaves blank boxes and blank rows out of the link, trims what it keeps, and skips a row number outside 2..10', () => {
    const query = encodeCombiner({
      ...BASE,
      extraSchools: [
        { row: 2, school: '  ', enrollment: '', schoolIn: '' },
        { row: 4, school: ' Oak ', enrollment: '', schoolIn: '' },
        { row: 1, school: 'Not row 1', enrollment: '5', schoolIn: '' },
        { row: 11, school: 'Too far', enrollment: '5', schoolIn: '' },
        { row: 2.5, school: 'Half', enrollment: '5', schoolIn: '' },
      ],
    });
    expect(query).toBe('y=2026&d=town%2Fburlington%2Ctown%2Fwinooski&factor=1&act84=0&school_4=Oak');
    // No rows at all: the link is the one it always was.
    expect(encodeCombiner({ ...BASE, extraSchools: [] })).toBe(encodeCombiner(BASE));
  });

  it('makes row 3 from a link that has only school_3, and keeps an enrollment-only row', () => {
    expect(decodeCombiner('d=town/burlington&school_3=Pine', KNOWN).state.extraSchools).toEqual([
      { row: 3, school: 'Pine', enrollment: '', schoolIn: '' },
    ]);
    expect(decodeCombiner('d=town/burlington&enrollment_2=%2040%20&school_7=%20', KNOWN).state.extraSchools).toEqual([
      { row: 2, school: '', enrollment: '40', schoolIn: '' },
    ]);
    // school_1, school_11 and school_0 are not row params.
    expect('extraSchools' in decodeCombiner('school_1=A&school_11=B&school_0=C', KNOWN).state).toBe(false);
  });

  it('decodes a school_in_2 that names a district the link did not pick: the plan flags it, not the link', () => {
    const decoded = decodeCombiner('d=town/burlington,town/winooski&school_2=Oak&school_in_2=ud/maple-run-57', KNOWN);
    expect(decoded.state.extraSchools).toEqual([{ row: 2, school: 'Oak', enrollment: '', schoolIn: 'ud/maple-run-57' }]);
    expect(decoded.state.districts).toEqual(['town/burlington', 'town/winooski']);
    expect(decoded.unknown).toEqual([]);
  });

  it('counts the row params as link fields, in link order, so a link with only school_2 opens at Result', () => {
    expect(combinerLinkFields('?school_in_2=ud/a&school=S&enrollment_10=4&avg=1&school_2=T')).toEqual([
      'school', 'school_2', 'school_in_2', 'enrollment_10', 'avg',
    ]);
    const ids = COMBINER_STEP_SET.ids;
    expect(ids[combinerOpeningStep('?school_2=Oak', '', ids)]).toBe('result');
  });

  it('names every school and every enrollment in the note about figures the link filled', () => {
    const got = linkFigureNote(
      decodeCombiner(
        'd=town/burlington&school=Hill&enrollment=80&school_in=town/burlington&school_2=Oak&enrollment_2=40' +
          `&school_in_2=town/winooski&enrollment_3=12&school_4=${'x'.repeat(60)}`,
        KNOWN,
      ).state,
      PUBLISHED,
    );
    expect(got?.items).toEqual([
      'A small school’s average enrollment: 80.',
      'A small school: Hill.',
      'Small school 2: Oak.',
      'Small school 2’s average enrollment: 40.',
      'Small school 3’s average enrollment: 12.',
      `Small school 4: ${'x'.repeat(39)}….`,
    ]);
  });

  it('writes only the first entry for a row that comes twice', () => {
    const query = encodeCombiner({
      ...BASE,
      extraSchools: [
        { row: 2, school: 'Oak', enrollment: '40', schoolIn: 'town/winooski' },
        { row: 2, school: 'Elm', enrollment: '9', schoolIn: 'town/burlington' },
      ],
    });
    expect(query).toBe('y=2026&d=town%2Fburlington%2Ctown%2Fwinooski&factor=1&act84=0&school_2=Oak&enrollment_2=40&school_in_2=town%2Fwinooski');
  });

  it('lists the rows in the link note in row order when the state holds them out of order', () => {
    const got = linkFigureNote(
      {
        ...BASE,
        extraSchools: [
          { row: 5, school: 'Pine', enrollment: '', schoolIn: '' },
          { row: 2, school: 'Oak', enrollment: '40', schoolIn: '' },
          { row: 3, school: '', enrollment: '12', schoolIn: '' },
        ],
      },
      PUBLISHED,
    );
    expect(got?.items).toEqual([
      'Small school 2: Oak.',
      'Small school 2’s average enrollment: 40.',
      'Small school 3’s average enrollment: 12.',
      'Small school 5: Pine.',
    ]);
  });
});
