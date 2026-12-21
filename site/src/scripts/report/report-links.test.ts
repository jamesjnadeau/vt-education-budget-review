import { describe, expect, it } from 'vitest';

import { decodeCombiner, encodeCombiner, type CombinerShareInput } from '../combiner-share.ts';
import { decodeEstimated, decodeScenario, encodeScenario, LOWER_LIMIT_PARAM } from '../share-link.ts';
import { REPORT_PARAMS, backLink, combinerReportUrl, decodeReportExtras, foundationReportUrl } from './report-links.ts';

const KNOWN = new Set(['ud/a', 'town/b']);
const state: CombinerShareInput = { year: 2026, districts: ['ud/a', 'town/b'], factor: '0.95', act84: '0', density: '', towns: ['town/c'] };
const scenario = { 'parameter-mode': '2027', econ: '30', el: '5', 'statewide-avg': '15000' };

describe('report links', () => {
  it('names the three report-only params', () => {
    expect(REPORT_PARAMS).toEqual({ status: 'ps', district: 'district', filled: 'filled' });
  });

  it('the combiner report URL is the share query plus ps, and decodes as the share link', () => {
    const url = combinerReportUrl('https://x/combiner/report/', state, 'v');
    expect(url.startsWith('https://x/combiner/report/?')).toBe(true);
    const query = url.split('?')[1] ?? '';
    expect(query).toBe(`${encodeCombiner(state)}&ps=v`);
    expect(decodeCombiner(query, KNOWN).state).toEqual(decodeCombiner(encodeCombiner(state), KNOWN).state);
    expect(decodeReportExtras(query)).toEqual({ token: 'v', district: null, filled: new Set() });
  });

  it('the combiner back link drops ps and /report/', () => {
    expect(backLink('https://x/combiner/report/?y=2026&d=a,b&t=c&ps=v')).toBe('https://x/combiner/?y=2026&d=a,b&t=c');
    expect(backLink('https://x/combiner/report/?ps=v')).toBe('https://x/combiner/');
    expect(backLink(combinerReportUrl('https://x/combiner/report/', state, 'd'))).toBe(`https://x/combiner/?${encodeCombiner(state)}`);
  });

  it('the foundation report URL round-trips, and the wizard ignores the report params', () => {
    // Fix round 1 (I1): the district comes from the page's scenario (load-entity), as in its share link.
    const url = foundationReportUrl('https://x/model/foundation/report/', { ...scenario, 'load-entity': 'ud/a' }, new Set(['econ']), new Set(['el']), {
      token: 'v',
      filled: new Set(['statewide-avg', 'nope']),
    });
    const query = url.split('?')[1] ?? '';
    // Task 9: `district` is also the share field for load-entity, so the wizard reads it as the district.
    expect(decodeScenario(query)).toEqual({ ...scenario, 'load-entity': 'ud/a' });
    expect(decodeEstimated(query)).toEqual(new Set(['econ']));
    expect(decodeEstimated(query, LOWER_LIMIT_PARAM)).toEqual(new Set(['el']));
    expect(decodeReportExtras(query)).toEqual({ token: 'v', district: 'ud/a', filled: new Set(['statewide-avg']) });
    const back = backLink(`${url}#step-3`);
    expect(back.startsWith('https://x/model/foundation/?')).toBe(true);
    expect(back).not.toContain('#');
    // Task 9: the back link keeps the district and drops ps and filled.
    expect(back).not.toMatch(/[?&](ps|filled)=/);
    expect(back).toMatch(/[?&]district=ud%2Fa(&|$)/);
    expect(back).toContain('est=econ');
    expect(back).toContain('est_low=el');
    expect(decodeScenario(back.split('?')[1] ?? '')).toEqual({ ...scenario, 'load-entity': 'ud/a' });
  });

  it('the back link keeps the district and every other share param byte for byte; only ps and filled go', () => {
    expect(backLink('https://x/model/foundation/report/?mode=2026&district=town%2Fmilton&econ=622.31&ps=v&filled=econ')).toBe(
      'https://x/model/foundation/?mode=2026&district=town%2Fmilton&econ=622.31',
    );
    expect(backLink('https://x/model/foundation/report/?district=su%2Fmilton&ps=v')).toBe('https://x/model/foundation/?district=su%2Fmilton');
  });

  it('a page scenario that carries its district gives one district param, in the share position', () => {
    const withDistrict = { ...scenario, 'load-entity': 'town/milton' };
    const url = foundationReportUrl('https://x/model/foundation/report/', withDistrict, new Set(), new Set(), {
      token: 'v',
      filled: new Set(),
    });
    const query = url.split('?')[1] ?? '';
    expect(query.match(/district=/g)).toHaveLength(1);
    expect(query.startsWith('mode=2027&district=town%2Fmilton&')).toBe(true);
    expect(decodeScenario(query)).toEqual(withDistrict);
  });

  it('the report link is the share link plus ps and filled: a scenario without its district gives a link without one', () => {
    const shareQuery = encodeScenario(scenario, new Set(['econ']), new Set());
    const url = foundationReportUrl('https://x/model/foundation/report/', scenario, new Set(['econ']), new Set(), {
      token: 'v',
      filled: new Set(['econ']),
    });
    expect(url).toBe(`https://x/model/foundation/report/?${shareQuery}&ps=v&filled=econ`);
    expect(url).not.toContain('district=');
    expect(decodeReportExtras(url.split('?')[1] ?? '').district).toBeNull();
  });

  it('writes no district or filled param when there is none', () => {
    const url = foundationReportUrl('https://x/model/foundation/report/', scenario, new Set(), new Set(), { token: 'd', filled: new Set() });
    expect(url).not.toContain('district=');
    expect(url).not.toContain('filled=');
  });

  it('decodes filled back to box ids, dropping unknown names', () => {
    expect(decodeReportExtras('?filled=econ,nope').filled).toEqual(new Set(['econ']));
    expect(decodeReportExtras('?ps=%20&district=').token).toBeNull();
  });
});
