/**
 * The scenario <-> URL translation for the what-if tool's shareable links.
 *
 * The what-if form is entirely made of values a reader is supposing about a
 * district, so a link that reproduces those values must round-trip exactly and
 * must never assert a value the sharer left blank. This logic is pure so it can
 * be tested without a DOM; the island is thin glue over it (cf. statewide-average).
 */

import { describe, expect, it } from 'vitest';

import {
  LOWER_LIMIT_PARAM,
  SHARE_DISTRICT_ID,
  SHARE_FIELDS,
  decodeEstimated,
  decodeScenario,
  encodeScenario,
  shareUrl,
  withoutDistrict,
  type Scenario,
} from './share-link.ts';
import { openingStep } from './wizard/state.ts';
import { WIZARD_STEPS } from './wizard/steps.ts';

describe('SHARE_FIELDS', () => {
  it('leads with the parameter-mode selector', () => {
    expect(SHARE_FIELDS[0]).toEqual({ id: 'parameter-mode', param: 'mode' });
  });

  it('has unique ids and unique params', () => {
    const ids = SHARE_FIELDS.map((f) => f.id);
    const params = SHARE_FIELDS.map((f) => f.param);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(params).size).toBe(params.length);
  });
});

describe('encodeScenario', () => {
  it('emits one param per non-empty field, in registry order, using param names', () => {
    const scenario: Scenario = { spending: '3370000', 'parameter-mode': '2027', cla: '0.8' };
    // parameter-mode is first in SHARE_FIELDS, so mode leads regardless of insertion order.
    expect(encodeScenario(scenario)).toBe('mode=2027&spending=3370000&cla=0.8');
  });

  it('omits empty and whitespace-only values', () => {
    const scenario: Scenario = { spending: '3370000', cla: '', density: '   ' };
    expect(encodeScenario(scenario)).toBe('spending=3370000');
  });

  it('url-encodes text field values', () => {
    expect(encodeScenario({ 'small-school-name': 'Maple & Oak' })).toBe('school=Maple+%26+Oak');
  });

  it('returns an empty string for an empty scenario', () => {
    expect(encodeScenario({})).toBe('');
  });

  it('carries an extra small-school row as school_n and enrollment_n', () => {
    expect(encodeScenario({ 'small-school-name-2': 'B', 'small-school-enrollment-2': '60' })).toBe('school_2=B&enrollment_2=60');
  });

  it('writes nothing for an empty extra small-school row', () => {
    expect(encodeScenario({ 'small-school-name-2': '', 'small-school-enrollment-2': '  ', 'small-school-name-10': '' })).toBe('');
  });

  it('lists rows 2..10 right after row 1, in row order', () => {
    const ids = SHARE_FIELDS.map((f) => f.id);
    const at = ids.indexOf('small-school-enrollment');
    const want = Array.from({ length: 9 }, (_, i) => [`small-school-name-${i + 2}`, `small-school-enrollment-${i + 2}`]).flat();
    expect(ids.slice(at + 1, at + 1 + 18)).toEqual(want);
    expect(SHARE_FIELDS.find((f) => f.id === 'small-school-name-10')?.param).toBe('school_10');
    expect(SHARE_FIELDS.find((f) => f.id === 'small-school-enrollment-10')?.param).toBe('enrollment_10');
    expect(ids).not.toContain('small-school-name-11');
  });
});

describe('decodeScenario', () => {
  it('maps extra small-school params back to their row ids', () => {
    expect(decodeScenario('school=A&enrollment=80&school_3=C')).toEqual({
      'small-school-name': 'A',
      'small-school-enrollment': '80',
      'small-school-name-3': 'C',
    });
  });

  it('maps recognized params back to their DOM ids', () => {
    expect(decodeScenario('mode=2027&spending=3370000&cla=0.8')).toEqual({
      'parameter-mode': '2027',
      spending: '3370000',
      cla: '0.8',
    });
  });

  it('accepts a leading question mark', () => {
    expect(decodeScenario('?spending=3370000')).toEqual({ spending: '3370000' });
  });

  it('ignores unknown params', () => {
    expect(decodeScenario('spending=3370000&utm_source=twitter&junk=1')).toEqual({
      spending: '3370000',
    });
  });

  it('ignores empty param values', () => {
    expect(decodeScenario('spending=&cla=0.8')).toEqual({ cla: '0.8' });
  });

  it('decodes url-encoded text back to its original value', () => {
    expect(decodeScenario('school=Maple+%26+Oak')).toEqual({ 'small-school-name': 'Maple & Oak' });
  });

  it('returns an empty scenario for an empty query', () => {
    expect(decodeScenario('')).toEqual({});
  });
});

describe('round trip', () => {
  it('encode then decode yields the original non-empty values', () => {
    const scenario: Scenario = {
      'parameter-mode': 'example',
      'prek-1': '10',
      'small-school-name': 'A & B School',
      spending: '3370000',
      cla: '0.8',
      'capital-reserve': '50000',
      'bond-exclusion': '25000',
    };
    expect(decodeScenario(encodeScenario(scenario))).toEqual(scenario);
  });

  it('encodes Act 183 excess-spending fields with correct param names', () => {
    const scenario: Scenario = {
      'capital-reserve': '50000',
      'bond-exclusion': '25000',
    };
    expect(encodeScenario(scenario)).toBe('capital_reserve=50000&bond_exclusion=25000');
  });
});

describe('shareUrl', () => {
  it('appends the query to the base url', () => {
    expect(shareUrl('https://example.org/model', { spending: '3370000' })).toBe(
      'https://example.org/model?spending=3370000',
    );
  });

  it('returns the bare base url when the scenario is empty', () => {
    expect(shareUrl('https://example.org/model', {})).toBe('https://example.org/model');
  });
});

describe('estimated fields', () => {
  it('lists fields filled from a suggestion in the est param, only when they carry a value', () => {
    const query = encodeScenario({ 'g68-2': '22.5', spending: '28719000' }, new Set(['spending', 'g68-2', 'prek-1']));
    expect(query).toBe('g68_2=22.5&spending=28719000&est=g68_2%2Cspending');
  });

  it('decodes the est param back to DOM ids, dropping unknown names and fields with no value', () => {
    expect(decodeEstimated('?g68_2=22.5&spending=1&est=g68_2,spending,prek1,bogus')).toEqual(new Set(['g68-2', 'spending']));
    expect(decodeEstimated('spending=1')).toEqual(new Set());
  });

  it('leaves the est param out of the scenario itself', () => {
    expect(decodeScenario('spending=1&est=spending')).toEqual({ spending: '1' });
  });

  it('lists lower-limit fields in est_low instead of est', () => {
    const query = encodeScenario({ 'g912-2': '1203.6', spending: '5' }, new Set(['g912-2', 'spending']), new Set(['g912-2']));
    expect(query).toBe('g912_2=1203.6&spending=5&est=spending&est_low=g912_2');
    expect(decodeEstimated(query)).toEqual(new Set(['spending']));
    expect(decodeEstimated(query, LOWER_LIMIT_PARAM)).toEqual(new Set(['g912-2']));
  });

  it('round-trips through shareUrl', () => {
    const url = shareUrl('https://example.org/model', { spending: '5' }, new Set(['spending']));
    expect(decodeEstimated(new URL(url).search)).toEqual(new Set(['spending']));
  });

  it('round-trips an estimated extra small-school enrollment', () => {
    const query = encodeScenario({ 'small-school-enrollment-2': '60' }, new Set(['small-school-enrollment-2']));
    expect(query).toBe('enrollment_2=60&est=enrollment_2');
    expect(decodeEstimated(query)).toEqual(new Set(['small-school-enrollment-2']));
    expect(decodeEstimated('est=enrollment_2')).toEqual(new Set());
  });
});

// Plan 2026-12-20-model-matches-state, Task 9 (owner's decision Q3): a shared link carries the
// loaded district, so it can show the State's figures the sharer saw.
describe('the district in a shared link', () => {
  it('is the second shared field: DOM id load-entity, param district', () => {
    expect(SHARE_FIELDS[1]).toEqual({ id: 'load-entity', param: 'district' });
    expect(SHARE_DISTRICT_ID).toBe('load-entity');
  });

  it('encodes after the mode and decodes back', () => {
    const scenario: Scenario = { 'parameter-mode': '2026', 'load-entity': 'town/milton', econ: '622.31' };
    const query = encodeScenario(scenario);
    expect(query).toBe('mode=2026&district=town%2Fmilton&econ=622.31');
    expect(decodeScenario(query)).toEqual(scenario);
    expect(decodeScenario(new URL(shareUrl('https://example.org/model/', scenario)).search)).toEqual(scenario);
  });

  it('round-trips an FY2027 link, an su/ slug, a slug the build does not know and the adjusted option', () => {
    const cases: Scenario[] = [
      { 'parameter-mode': '2027', 'load-entity': 'town/milton', spending: '1' },
      { 'parameter-mode': '2026', 'load-entity': 'su/milton', spending: '1' },
      { 'parameter-mode': '2026', 'load-entity': 'town/nowhere', spending: '1' },
      { 'parameter-mode': '2026-adjusted', 'load-entity': 'ud/a-b_c', 'econ-prior': '548.25' },
    ];
    for (const scenario of cases) {
      expect(decodeScenario(encodeScenario(scenario)), scenario['load-entity']).toEqual(scenario);
    }
  });

  it('round-trips hostile and odd district text exactly, as text', () => {
    const odd = [
      '<script>alert(1)</script>',
      'a&mode=example',
      'x=y&econ=1',
      '__proto__',
      'constructor',
      'town/milton#step-3',
      'town/milton?x=1',
      '%2F',
      'a+b c',
      'ünïcödé/区',
      ' town/milton ',
      'town/milton\nmode=2027',
    ];
    for (const district of odd) {
      const scenario: Scenario = { 'parameter-mode': '2026', 'load-entity': district, econ: '1' };
      const query = encodeScenario(scenario);
      expect(decodeScenario(query), JSON.stringify(district)).toEqual(scenario);
      // The district never leaks into another field, and adds no param of its own.
      expect([...new URLSearchParams(query).keys()], JSON.stringify(district)).toEqual(['mode', 'district', 'econ']);
    }
  });

  it('leaves a blank or whitespace district out, and drops an empty one on decode', () => {
    expect(encodeScenario({ 'parameter-mode': '2026', 'load-entity': '' })).toBe('mode=2026');
    expect(encodeScenario({ 'parameter-mode': '2026', 'load-entity': '   ' })).toBe('mode=2026');
    expect(decodeScenario('mode=2026&district=')).toEqual({ 'parameter-mode': '2026' });
    expect(decodeScenario('mode=2026&district=%20%20')).toEqual({ 'parameter-mode': '2026' });
  });

  it('takes the first of two district params, as every other field does', () => {
    expect(decodeScenario('district=town%2Fa&district=town%2Fb')).toEqual({ 'load-entity': 'town/a' });
  });

  it('withoutDistrict drops only the district, and leaves the scenario it was given alone', () => {
    const scenario: Scenario = { 'parameter-mode': '2026', 'load-entity': 'town/milton', econ: '1' };
    expect(withoutDistrict(scenario)).toEqual({ 'parameter-mode': '2026', econ: '1' });
    expect(scenario['load-entity']).toBe('town/milton');
    expect(withoutDistrict({ econ: '1' })).toEqual({ econ: '1' });
    expect(withoutDistrict({})).toEqual({});
  });

  it('does not move the step a link opens at: a district alone opens at Start, with card boxes at the compare step', () => {
    const ids = WIZARD_STEPS.map((s) => s.id);
    expect(openingStep('?district=town%2Fmilton', '', ids)).toBe(0);
    expect(openingStep('?mode=2026&district=town%2Fmilton', '', ids)).toBe(0);
    expect(openingStep('?district=town%2Fmilton&fy2025_spending=12000000', '', ids)).toBe(7);
    expect(openingStep('?mode=2026&district=town%2Fmilton&econ=622.31', '', ids)).toBe(ids.indexOf('result'));
    expect(openingStep('?mode=2026&district=town%2Fmilton', '#step-3', ids)).toBe(2);
  });
});

describe('the foundation card boxes', () => {
  const card: Scenario = {
    'parameter-mode': 'example',
    spending: '14000000',
    'fy2025-spending': '12000000',
    'foundation-rate': '1.1',
    'foundation-yield': '10000',
  };

  it('are the three shared fields before the AIR card boxes', () => {
    expect(SHARE_FIELDS.slice(-9, -6)).toEqual([
      { id: 'fy2025-spending', param: 'fy2025_spending' },
      { id: 'foundation-rate', param: 'foundation_rate' },
      { id: 'foundation-yield', param: 'foundation_yield' },
    ]);
  });

  it('are followed by the six AIR card boxes, the last shared fields', () => {
    expect(SHARE_FIELDS.slice(-6)).toEqual([
      { id: 'air-sped-low', param: 'air_sped_low' },
      { id: 'air-sped-medium', param: 'air_sped_medium' },
      { id: 'air-sped-high', param: 'air_sped_high' },
      { id: 'air-sped-very-high', param: 'air_sped_very_high' },
      { id: 'air-cte-standard', param: 'air_cte_standard' },
      { id: 'air-cte-high', param: 'air_cte_high' },
    ]);
  });

  it('carry the AIR boxes through a link, and a blank AIR box stays out of it', () => {
    const air = { 'air-sped-low': '12.5', 'air-cte-high': '3' };
    const query = encodeScenario(air);
    expect(query).toBe('air_sped_low=12.5&air_cte_high=3');
    expect(decodeScenario(query)).toEqual(air);
    expect(encodeScenario({ 'air-sped-low': '', 'air-cte-standard': '2' })).toBe('air_cte_standard=2');
  });

  it('round-trip through a link', () => {
    const query = encodeScenario(card);
    expect(query).toBe(
      'mode=example&spending=14000000&fy2025_spending=12000000&foundation_rate=1.1&foundation_yield=10000',
    );
    expect(decodeScenario(query)).toEqual(card);
    expect(decodeScenario(new URL(shareUrl('https://example.org/model/', card)).search)).toEqual(card);
  });

  it('leave a blank card box out of the link', () => {
    expect(encodeScenario({ ...card, 'foundation-yield': '' })).not.toContain('foundation_yield');
  });

  it('keep an estimate mark on a card box', () => {
    const query = encodeScenario(card, new Set(['foundation-rate']));
    expect(decodeEstimated(query)).toEqual(new Set(['foundation-rate']));
  });

  it('decode a link that carries only the FY2025 box', () => {
    expect(decodeScenario('?fy2025_spending=12000000')).toEqual({ 'fy2025-spending': '12000000' });
  });

  it('open at the compare step (step 8, after Result) for a link with only a card box', () => {
    const ids = WIZARD_STEPS.map((s) => s.id);
    for (const query of ['?fy2025_spending=12000000', '?foundation_rate=1.1', '?foundation_yield=10000']) {
      expect(openingStep(query, '', ids), query).toBe(7);
    }
    expect(ids[7]).toBe('compare');
  });
});
