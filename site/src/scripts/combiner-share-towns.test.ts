import { describe, expect, it } from 'vitest';

import { combinerLinkFields, decodeCombiner, encodeCombiner, linkTicks, linkTowns, type CombinerShareInput } from './combiner-share.ts';
import { initialTicks, type PickerTown } from './wizard/town-picker.ts';

const KNOWN = new Set(['town/burlington', 'town/winooski', 'ud/a']);
const base: CombinerShareInput = { year: 2026, districts: ['ud/a', 'town/burlington'], factor: '1', act84: '0', density: '' };
const TOWNS: PickerTown[] = [
  { slug: 'town/a', label: 'A', cla: 1, reason: null },
  { slug: 'town/b', label: 'B', cla: 1, reason: null },
  { slug: 'town/c', label: 'C', cla: null, reason: 'no common level of appraisal' },
  { slug: 'town/d', label: 'D', cla: 1, reason: null },
];

describe('the ticked towns in a combiner link (t)', () => {
  it('an old link decodes as before', () => {
    const { state } = decodeCombiner('?y=2026&d=town/burlington,town/winooski', KNOWN);
    expect('towns' in state).toBe(false);
  });

  it('encodes the ticked towns short, after d', () => {
    const params = new URLSearchParams(encodeCombiner({ ...base, towns: ['town/fairfax', 'town/georgia'] }));
    expect([...params.keys()].slice(0, 3)).toEqual(['y', 'd', 't']);
    expect(params.get('t')).toBe('fairfax,georgia');
  });

  it('writes no t when the state has no towns', () => {
    expect(new URLSearchParams(encodeCombiner(base)).has('t')).toBe(false);
    expect(new URLSearchParams(encodeCombiner({ ...base, towns: [] })).has('t')).toBe(false);
  });

  it('decodes t back to slugs, skipping blanks', () => {
    expect(decodeCombiner('?t=fairfax,,georgia%20', KNOWN).state.towns).toEqual(['town/fairfax', 'town/georgia']);
    expect('towns' in decodeCombiner('?t=', KNOWN).state).toBe(false);
    expect('towns' in decodeCombiner('?t=,%20,', KNOWN).state).toBe(false);
  });

  it('round-trips the towns', () => {
    const towns = ['town/a', 'town/d'];
    expect(decodeCombiner(encodeCombiner({ ...base, towns }), KNOWN).state.towns).toEqual(towns);
  });

  it('writes no t for the default view', () => {
    expect(linkTowns(initialTicks(TOWNS), TOWNS)).toBeUndefined();
    expect(linkTowns(new Set(['town/a', 'town/d']), TOWNS)).toEqual(['town/a', 'town/d']);
    expect(linkTowns(new Set(['town/d', 'town/a']), TOWNS)).toEqual(['town/a', 'town/d']);
  });

  it('linkTicks', () => {
    expect(linkTicks(undefined, TOWNS)).toEqual(initialTicks(TOWNS));
    expect(linkTicks(['town/a'], TOWNS)).toEqual(new Set(['town/a']));
    expect(linkTicks(['town/a', 'town/c', 'town/nope'], TOWNS)).toEqual(new Set(['town/a']));
    expect(linkTicks(['town/c', 'town/nope'], TOWNS)).toEqual(initialTicks(TOWNS));
  });

  it('counts t among the fields a link carries', () => {
    expect(combinerLinkFields('?y=2026&d=ud/a&t=x')).toEqual(['y', 'd', 't']);
  });
});
