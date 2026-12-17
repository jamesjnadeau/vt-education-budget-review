import { describe, expect, it } from 'vitest';

import { mergeParameterSets } from './merge.ts';
import type { Citation, Parameter, ParameterSet, PublishedInput } from '../types.ts';

const CITATION: Citation = {
  statute: 'SYNTHETIC TEST FIXTURE',
  session_law: null,
  source_url: null,
  quote: null,
  verified: true,
  verified_date: '2000-01-01',
  verified_by: 'test',
};

function param(key: string, value: number): Parameter {
  return {
    key,
    value,
    unit: 'ratio',
    description: `the ${key}`,
    citation: CITATION,
    applies_to: null,
    range: null,
    contingent: false,
    is_law: true,
    structural_note: null,
  };
}

function input(key: string, value: number): PublishedInput {
  return { key, value, unit: 'usd_per_pupil', description: `the ${key}`, citation: CITATION };
}

function set(
  fiscalYear: number,
  keys: Record<string, number>,
  inputs: Record<string, number> = {},
  note: string | null = null,
): ParameterSet {
  return {
    fiscal_year: fiscalYear,
    status: 'draft',
    note,
    parameters: new Map(Object.entries(keys).map(([k, v]) => [k, param(k, v)])),
    inputs: new Map(Object.entries(inputs).map(([k, v]) => [k, input(k, v)])),
  };
}

describe('mergeParameterSets', () => {
  it('keeps the keys of both sets when they share none', () => {
    const merged = mergeParameterSets(set(2027, { 'tax.a': 1 }), set(2030, { 'foundation_formula.b': 2 }));
    expect([...merged.parameters.keys()].sort()).toEqual(['foundation_formula.b', 'tax.a']);
    expect(merged.parameters.get('tax.a')?.value).toBe(1);
    expect(merged.parameters.get('foundation_formula.b')?.value).toBe(2);
  });

  it('throws an error naming the key when both sets define foundation.base_amount', () => {
    const base = set(2027, { 'foundation.base_amount': 6800, 'tax.a': 1 });
    const extra = set(2030, { 'foundation.base_amount': 15033 });
    expect(() => mergeParameterSets(base, extra)).toThrow(/foundation\.base_amount/);
    expect(() => mergeParameterSets(base, extra)).toThrow(Error);
  });

  it("keeps the base set's fiscal_year, status and note", () => {
    const base = { ...set(2027, { 'tax.a': 1 }, {}, 'base note'), status: 'verified' as const };
    const extra = set(2030, { 'foundation_formula.b': 2 }, {}, 'extra note');
    const merged = mergeParameterSets(base, extra);
    expect(merged.fiscal_year).toBe(2027);
    expect(merged.status).toBe('verified');
    expect(merged.note).toBe('base note');
  });

  it('merges inputs the same way and throws on a shared input key', () => {
    const merged = mergeParameterSets(
      set(2027, { 'tax.a': 1 }, { statewide_average_per_pupil: 20000 }),
      set(2030, { 'foundation_formula.b': 2 }, { other_input: 5 }),
    );
    expect([...merged.inputs.keys()].sort()).toEqual(['other_input', 'statewide_average_per_pupil']);
    expect(() =>
      mergeParameterSets(
        set(2027, { 'tax.a': 1 }, { statewide_average_per_pupil: 1 }),
        set(2030, { 'foundation_formula.b': 2 }, { statewide_average_per_pupil: 2 }),
      ),
    ).toThrow(/statewide_average_per_pupil/);
  });

  it('does not change either input set', () => {
    const base = set(2027, { 'tax.a': 1 });
    const extra = set(2030, { 'foundation_formula.b': 2 });
    mergeParameterSets(base, extra);
    expect([...base.parameters.keys()]).toEqual(['tax.a']);
    expect([...extra.parameters.keys()]).toEqual(['foundation_formula.b']);
  });
});
