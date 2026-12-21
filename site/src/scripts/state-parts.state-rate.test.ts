/**
 * The Tax Department's published rate beside /model/'s billed rate (`stateRateLine`,
 * `stateDistrictsOf`, `billedByOneStateDistrict` in state-parts.ts; owner's decision 2026-12-21).
 * The line shows only where the town's published rate is the same kind of figure as the page's: a
 * district loaded for FY2026 whose town (its only town, or the picked one) the State bills through
 * that district alone. Synthetic cases pin the words and every case with no line; the real-data
 * checks are in state-parts.real.test.ts.
 */

import { describe, expect, it } from 'vitest';

import type { Mode } from './adjusted-mode.ts';
import type { CombinerData, CombinerDistrict, CombinerTown } from './combiner-view.ts';
import { claSelectOptions, planDistrictInputs } from './district-inputs.ts';
import {
  STATE_RATE_MATCH_WORDS,
  billedByOneStateDistrict,
  sharedTownNote,
  stateDistrictsOf,
  stateRateLine,
  type SharedTownPick,
} from './state-parts.ts';

const PLAIN: Mode = { kind: 'live', year: 2026, adjusted: false };
const ADJUSTED: Mode = { kind: 'live', year: 2026, adjusted: true };
const FY2027: Mode = { kind: 'live', year: 2027, adjusted: false };
const FY2025: Mode = { kind: 'live', year: 2025, adjusted: false };
const EXAMPLE: Mode = { kind: 'example' };

function district(entity: string, towns: string[]): CombinerDistrict {
  return {
    entity,
    label: entity,
    su: null,
    towns,
    adm_years: null,
    spending: null,
    state_placed_fte: null,
    poverty_185_fpl: null,
    english_learners: null,
    act84_decrease: null,
    blockers: [],
  };
}

function town(label: string, rate: number | null, districts: string[], stateDistricts: string[] | null = districts, cla: number | null = 0.9): CombinerTown {
  return { label, cla, cla_source: null, published_homestead_rate: rate, districts, state_districts: stateDistricts };
}

/**
 * Solo: one district, rate 1.4095. Lone: the registry also lists the Dres union (as Norwich and
 * Dresden), the State bills it through its own district alone. Pair: shared. The Uplands union has
 * three towns: Uplands and Hill only it bills, Brook is shared. Bare: the State lists no district.
 * Norate: no published rate.
 */
const DATA: CombinerData = {
  fiscal_year: 2026,
  districts: {
    'town/solo': district('town/solo', ['town/solo']),
    'town/lone': district('town/lone', ['town/lone']),
    'ud/dres': district('ud/dres', ['town/lone']),
    'town/pair': district('town/pair', ['town/pair']),
    'ud/hi': district('ud/hi', ['town/pair', 'town/ub']),
    'ud/u': district('ud/u', ['town/ua', 'town/uh', 'town/ub']),
    'town/bare': district('town/bare', ['town/bare']),
    'town/norate': district('town/norate', ['town/norate']),
  },
  towns: {
    'town/solo': town('Solo', 1.4095, ['town/solo']),
    'town/lone': town('Lone', 1.4095, ['town/lone', 'ud/dres'], ['town/lone']),
    'town/pair': town('Pair', 1.3, ['town/pair', 'ud/hi']),
    'town/ua': town('Uplands', 1.2, ['ud/u'], ['ud/u'], 0.8),
    'town/uh': town('Hill', 1.25, ['ud/u'], ['ud/u'], 0.85),
    'town/ub': town('Brook', 1.1, ['ud/u', 'ud/hi'], ['ud/u', 'ud/hi'], 0.7),
    'town/bare': town('Bare', 1.0, ['town/bare'], null),
    'town/norate': town('Norate', null, ['town/norate']),
  },
  sus: {},
  groupings: [],
};

const pick = (entity: string | null, townPick = -1, mode: Mode = PLAIN, year = 2026): SharedTownPick => ({
  mode,
  loaded: entity === null ? null : { entity, year },
  townPick,
});
const line = (entity: string, billed: number | null, townPick = -1, mode: Mode = PLAIN) => stateRateLine(pick(entity, townPick, mode), billed, DATA);

describe('stateDistrictsOf / billedByOneStateDistrict: the State’s books, not the registry', () => {
  it('reads the State’s list for a town', () => {
    expect(stateDistrictsOf('town/lone', DATA)).toEqual(['town/lone']);
    expect(stateDistrictsOf('town/pair', DATA)).toEqual(['town/pair', 'ud/hi']);
  });
  it('is null for a town the State lists no district for, an unknown town, a name on Object’s prototype, or older data', () => {
    expect(stateDistrictsOf('town/bare', DATA)).toBeNull();
    expect(stateDistrictsOf('town/nowhere', DATA)).toBeNull();
    expect(stateDistrictsOf('constructor', DATA)).toBeNull();
    const { state_districts: _gone, ...older } = DATA.towns['town/solo']!;
    expect(stateDistrictsOf('town/solo', { ...DATA, towns: { 'town/solo': older } })).toBeNull();
  });
  it('one district: the town’s own (Lone, though the registry lists 2), a union for its own towns; not a shared town or the registry’s other district', () => {
    expect(billedByOneStateDistrict('town/lone', 'town/lone', DATA)).toBe(true);
    expect(billedByOneStateDistrict('town/lone', 'ud/dres', DATA)).toBe(false);
    expect(billedByOneStateDistrict('town/ua', 'ud/u', DATA)).toBe(true);
    expect(billedByOneStateDistrict('town/ub', 'ud/u', DATA)).toBe(false);
    expect(billedByOneStateDistrict('town/pair', 'town/pair', DATA)).toBe(false);
    expect(billedByOneStateDistrict('town/bare', 'town/bare', DATA)).toBe(false);
  });
});

describe('stateRateLine: the words', () => {
  it('a one-town district whose rate differs: the published rate only, nothing about why', () => {
    expect(line('town/solo', 1.611976)).toEqual({ text: 'The Tax Department’s published rate for Solo is $1.4095.', published: 1.4095, matches: false });
  });
  it('the same 4-place figure: says it matches', () => {
    expect(line('town/solo', 1.40948)).toEqual({
      text: `The Tax Department’s published rate for Solo is $1.4095. ${STATE_RATE_MATCH_WORDS}`,
      published: 1.4095,
      matches: true,
    });
    expect(STATE_RATE_MATCH_WORDS).toBe('This page’s rate matches it.');
    expect(line('town/solo', 1.40954)?.matches).toBe(true);
  });
  it('0.0001 off is not a match (as Burlington and South Burlington), and the line adds nothing', () => {
    const off = line('town/solo', 1.4096);
    expect(off?.matches).toBe(false);
    expect(off?.text).toBe('The Tax Department’s published rate for Solo is $1.4095.');
  });
  it('no rate on the page (as Ferdinand and Somerset, spending box blank): the published rate, no match', () => {
    expect(line('town/solo', null)).toEqual({ text: 'The Tax Department’s published rate for Solo is $1.4095.', published: 1.4095, matches: false });
    expect(line('town/solo', Number.NaN)?.matches).toBe(false);
  });
  it('a town the registry also lists another district for, which the State bills through its own district alone (as Norwich)', () => {
    expect(line('town/lone', 1.611976)?.text).toBe('The Tax Department’s published rate for Lone is $1.4095.');
    expect(sharedTownNote(pick('town/lone'), DATA)).toBeNull();
  });
  it('a district with more than one town: the picked town’s rate', () => {
    const options = claSelectOptions(planDistrictInputs('ud/u', DATA).cla).map((o) => o.text);
    expect(options).toEqual(['Pick your town', 'Uplands (0.8)', 'Hill (0.85)', 'Brook (0.7)']);
    expect(line('ud/u', 1.2, 1)).toEqual({ text: `The Tax Department’s published rate for Uplands is $1.2000. ${STATE_RATE_MATCH_WORDS}`, published: 1.2, matches: true });
    expect(line('ud/u', 1.2, 2)).toEqual({ text: 'The Tax Department’s published rate for Hill is $1.2500.', published: 1.25, matches: false });
  });
  it('has no straight apostrophe and nothing about the law, savings, a real rate or why the rates differ', () => {
    for (const l of [line('town/solo', 1.6), line('town/solo', 1.4095), line('ud/u', 1.2, 1)]) {
      expect(l?.text).not.toMatch(/'/);
      expect(l?.text).not.toMatch(/\b(law|legal|savings?|real|official|because|loan|bond|exclu\w*)\b/i);
    }
  });
});

describe('stateRateLine: no line', () => {
  it('for a town the State bills through more than one district (it gets the shared-town note)', () => {
    expect(line('town/pair', 1.3)).toBeNull();
    expect(sharedTownNote(pick('town/pair'), DATA)).not.toBeNull();
    expect(line('ud/u', 1.1, 3)).toBeNull();
  });
  it('for the registry’s other district of a town the State bills through one (as Dresden for Norwich)', () => {
    expect(line('ud/dres', 1.4095)).toBeNull();
  });
  it('for a district with more than one town and none picked', () => {
    expect(line('ud/u', 1.2, 0)).toBeNull();
    expect(line('ud/u', 1.2, -1)).toBeNull();
  });
  it('outside FY2026: FY2027, FY2025 and the example; shown in FY2026 adjusted as in FY2026', () => {
    expect(line('town/solo', 1.4095, -1, FY2027)).toBeNull();
    expect(line('town/solo', 1.4095, -1, FY2025)).toBeNull();
    expect(line('town/solo', 1.4095, -1, EXAMPLE)).toBeNull();
    expect(line('town/solo', 1.4095, -1, ADJUSTED)).toEqual(line('town/solo', 1.4095, -1, PLAIN));
  });
  it('with no district loaded, one loaded for another year, or FY2027 data', () => {
    expect(stateRateLine(pick(null), 1.4095, DATA)).toBeNull();
    expect(stateRateLine(pick('town/solo', -1, PLAIN, 2025), 1.4095, DATA)).toBeNull();
    expect(stateRateLine(pick('town/solo', -1, FY2027, 2027), 1.4095, DATA)).toBeNull();
    expect(stateRateLine(pick('town/solo'), 1.4095, { ...DATA, fiscal_year: 2027 })).toBeNull();
  });
  it('for a town the State lists no district for, a town with no published rate, or an unknown district', () => {
    expect(line('town/bare', 1.0)).toBeNull();
    expect(line('town/norate', 1.0)).toBeNull();
    expect(line('ud/nowhere', 1.0, 1)).toBeNull();
  });
});
