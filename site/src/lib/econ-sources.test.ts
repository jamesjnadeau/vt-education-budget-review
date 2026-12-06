import { describe, expect, it } from 'vitest';
import { resolveSources } from './econ-sources.ts';
import type { Source } from './sources.ts';

const s: Source = { publisher: 'US Census Bureau', document: 'Decennial 2020', date: 'May 1, 2021', url: 'https://example.gov/x' };

describe('resolveSources', () => {
  it('splits keys into those with a source entry and those without, once each', () => {
    const r = resolveSources(['a.yaml', 'b.yaml', 'a.yaml'], { 'a.yaml': s });
    expect(r.known).toEqual([{ key: 'a.yaml', source: s }]);
    expect(r.unknown).toEqual(['b.yaml']);
  });
  it('handles no keys', () => {
    expect(resolveSources([], {})).toEqual({ known: [], unknown: [] });
  });
});
