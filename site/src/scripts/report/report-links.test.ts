import { describe, expect, it } from 'vitest';

import { decodeCombiner, encodeCombiner, type CombinerShareInput } from '../combiner-share.ts';
import { decodeEstimated, decodeScenario, LOWER_LIMIT_PARAM } from '../share-link.ts';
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
    const url = foundationReportUrl('https://x/model/foundation/report/', scenario, new Set(['econ']), new Set(['el']), {
      token: 'v',
      district: 'ud/a',
      filled: new Set(['statewide-avg', 'nope']),
    });
    const query = url.split('?')[1] ?? '';
    expect(decodeScenario(query)).toEqual(scenario);
    expect(decodeEstimated(query)).toEqual(new Set(['econ']));
    expect(decodeEstimated(query, LOWER_LIMIT_PARAM)).toEqual(new Set(['el']));
    expect(decodeReportExtras(query)).toEqual({ token: 'v', district: 'ud/a', filled: new Set(['statewide-avg']) });
    const back = backLink(`${url}#step-3`);
    expect(back.startsWith('https://x/model/foundation/?')).toBe(true);
    expect(back).not.toContain('#');
    expect(back).not.toMatch(/[?&](ps|district|filled)=/);
    expect(back).toContain('est=econ');
    expect(back).toContain('est_low=el');
    expect(decodeScenario(back.split('?')[1] ?? '')).toEqual(scenario);
  });

  it('writes no district or filled param when there is none', () => {
    const url = foundationReportUrl('https://x/model/foundation/report/', scenario, new Set(), new Set(), { token: 'd', district: null, filled: new Set() });
    expect(url).not.toContain('district=');
    expect(url).not.toContain('filled=');
  });

  it('decodes filled back to box ids, dropping unknown names', () => {
    expect(decodeReportExtras('?filled=econ,nope').filled).toEqual(new Set(['econ']));
    expect(decodeReportExtras('?ps=%20&district=').token).toBeNull();
  });
});
