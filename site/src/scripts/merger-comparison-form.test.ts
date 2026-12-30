import { FOUNDATION_YEARS, type FoundationYear } from '@vt-budget/model';
import { describe, expect, it } from 'vitest';

import type { CombinerData } from './combiner-view.ts';
import { decodeLink, encodeLink, readBoxes, startForm, type MergerForm } from './merger-comparison-form.ts';
import type { MergerSources } from './merger-comparison.ts';

const data = { groupings: [1, 2, 3, 4, 5, 7].map((number) => ({ number, name: `Group ${number}`, members: [] })) } as unknown as CombinerData;
const sources = { data, baseRate: 1, yield: 8596 } as unknown as MergerSources;
const START = startForm(sources);
const BASE = 'https://example.org/model/merger-comparisons/';
const GROUP_NOTE = 'This link asked for a group we don’t have. Pick one from the list.';
const PART_NOTE = 'Part of this link could not be read, so we used the starting numbers there.';

describe('startForm', () => {
  it('starts at 1, 1, 2034, and the year’s rate and yield', () => {
    expect(START).toEqual({ group: null, suFactor: '1', groupFactor: '1', year: 2034, statewideRate: '1', supplementalYield: '8596' });
  });
  it('leaves a box blank when the build has no figure for it', () => {
    const f = startForm({ ...sources, baseRate: null, yield: null } as MergerSources);
    expect(f.statewideRate).toBe('');
    expect(f.supplementalYield).toBe('');
  });
});

describe('link round trip', () => {
  it('every field comes back', () => {
    for (const year of FOUNDATION_YEARS) {
      const form: MergerForm = { group: 5, suFactor: '0.95', groupFactor: '1.05', year, statewideRate: '1.2', supplementalYield: '9401' };
      const link = encodeLink(BASE, form, START);
      const got = decodeLink(link.slice(link.indexOf('?')), START, data);
      expect(got.form).toEqual(form);
      expect(got.notes).toEqual([]);
      expect(got.fields).toBe(year === 2034 ? 5 : 6);
    }
  });
  it('a start-value form with group 2 gives exactly ?group=2', () => {
    expect(encodeLink(BASE, { ...START, group: 2 }, START)).toBe(`${BASE}?group=2`);
  });
  it('a start-value form with no group gives the bare address', () => {
    expect(encodeLink(BASE, START, START)).toBe(BASE);
  });
  it('writes the parameters in order: group, su, all, year, rate, yield', () => {
    const form: MergerForm = { group: 2, suFactor: '0.9', groupFactor: '0.8', year: 2031, statewideRate: '2', supplementalYield: '7' };
    expect(encodeLink(BASE, form, START)).toBe(`${BASE}?group=2&su=0.9&all=0.8&year=2031&rate=2&yield=7`);
  });
});

describe('decodeLink on a hand-edited or stale link', () => {
  it.each([['?group=6'], ['?group=abc']])('%s gives no group and the group note', (q) => {
    const got = decodeLink(q, START, data);
    expect(got.form.group).toBeNull();
    expect(got.notes).toEqual([GROUP_NOTE]);
  });
  it('an empty group gives no group and no note', () => {
    const got = decodeLink('?group=', START, data);
    expect(got.form.group).toBeNull();
    expect(got.notes).toEqual([]);
  });
  it.each([['?su=-1', 'suFactor'], ['?all=0', 'groupFactor'], ['?year=2040', 'year'], ['?yield=x', 'supplementalYield'], ['?rate=abc', 'statewideRate']] as const)(
    '%s takes the start value and gives one note',
    (q, field) => {
      const got = decodeLink(q, START, data);
      expect(got.form[field as keyof MergerForm]).toBe(START[field as keyof MergerForm]);
      expect(got.notes).toEqual([PART_NOTE]);
    },
  );
  it('several bad values give the part note once', () => {
    const got = decodeLink('?group=2&su=-1&all=0&year=2040&yield=x', START, data);
    expect(got.form).toEqual({ ...START, group: 2 });
    expect(got.notes).toEqual([PART_NOTE]);
  });
  it('a bad group and a bad box give both notes', () => {
    expect(decodeLink('?group=6&su=-1', START, data).notes).toEqual([GROUP_NOTE, PART_NOTE]);
  });
  it('ignores unknown parameters without a note', () => {
    const got = decodeLink('?group=2&utm_source=x&foo=bar', START, data);
    expect(got.form).toEqual({ ...START, group: 2 });
    expect(got.notes).toEqual([]);
    expect(got.fields).toBe(1);
  });
  it('an empty search is the start form', () => {
    expect(decodeLink('', START, data)).toEqual({ form: START, notes: [], fields: 0 });
  });
});

describe('readBoxes', () => {
  const form = (over: Partial<MergerForm>): MergerForm => ({ ...START, ...over });
  it('accepts $8,596 and 0.95', () => {
    const got = readBoxes(form({ supplementalYield: '$8,596', suFactor: '0.95' }));
    expect(got).toEqual({ ok: true, boxes: { suFactor: 0.95, groupFactor: 1, statewideRate: 1, supplementalYield: 8596 } });
  });
  it.each([
    ['suFactor', 'merger-su-factor', 'Spending multiplier if each supervisory union merges'],
    ['groupFactor', 'merger-group-factor', 'Spending multiplier if the whole group merges'],
    ['statewideRate', 'merger-rate', 'State tax rate to assume'],
    ['supplementalYield', 'merger-yield', 'Yield for extra spending'],
  ] as const)('refuses a bad %s and names its box', (field, box, label) => {
    for (const bad of ['', '0', '-1', 'abc']) {
      const got = readBoxes(form({ [field]: bad }));
      expect(got).toEqual({ ok: false, problems: [{ box, text: `Type a number above 0 in the “${label}” box.` }] });
    }
  });
  it('lists every bad box', () => {
    const got = readBoxes(form({ suFactor: '', supplementalYield: 'x' }));
    expect(got.ok).toBe(false);
    if (!got.ok) expect(got.problems.map((p) => p.box)).toEqual(['merger-su-factor', 'merger-yield']);
  });
  it('year type is a foundation year', () => {
    const y: FoundationYear = START.year;
    expect(FOUNDATION_YEARS).toContain(y);
  });
});
