import { describe, expect, it } from 'vitest';
import { ECON_SOURCE_KEYS, econMethodFacts, econSourceRefs, longDate } from './economics-sources.ts';

// These read the real intake provenance files, so a source line can never name
// an agency or a retrieval date that the repo does not hold.
describe('econSourceRefs', () => {
  const refs = econSourceRefs();

  it('has exactly one source for each key the series file uses', () => {
    expect(refs.map((r) => r.key).sort()).toEqual([...ECON_SOURCE_KEYS].sort());
  });

  it('names the agency, the files, the retrieval date and a link for every source', () => {
    for (const r of refs) {
      expect(r.publisher, r.key).toMatch(/Census Bureau|Vermont (Secretary of State|Department of (Labor|Taxes))/);
      expect(r.document.length, r.key).toBeGreaterThan(20);
      expect(r.date, r.key).toMatch(/^retrieved [A-Z][a-z]+ \d{1,2}, 20\d\d( to [A-Z][a-z]+ \d{1,2}, 20\d\d)?$/);
      expect(r.url, r.key).toMatch(/^https:\/\//);
    }
  });

  it('never carries a census API key in a link', () => {
    for (const r of refs) expect(r.url).not.toMatch(/key=/i);
  });

  it('says where each source comes from', () => {
    const by = Object.fromEntries(refs.map((r) => [r.key, r]));
    expect(by['warehouse/census/pep-town-yearly.yaml']!.document).toContain('sub-est2025_50.csv');
    expect(by['warehouse/business/dol-qcew-town.yaml']!.document).toContain('vtqcew_town_a-g.xlsx');
    expect(by['warehouse/business/sos-town.yaml']!.document).toContain('November 29, 2026');
    expect(by['warehouse/tax-rates-history/fy*.yaml']!.publisher).toContain('Vermont Department of Taxes');
    expect(by['warehouse/tax-rates-history/fy*.yaml']!.publisher).toContain('Vermont Agency of Education');
  });
});

describe('econMethodFacts', () => {
  it('reads the coverage windows the method page states', () => {
    const f = econMethodFacts();
    expect(f.sos.entity.formed).toEqual([1999, 2025]);
    expect(f.sos.entity.ended).toEqual([2010, 2025]);
    expect(f.sos.assumed_name.formed[0]).toBeLessThan(f.sos.assumed_name.ended[0] + 20);
    expect(f.zbp.min_land_share).toBe(0.8);
    expect(f.acs.first_vintage).toBe(2009);
  });
});

describe('longDate', () => {
  it('writes a long date without a time zone', () => {
    expect(longDate('2026-12-05')).toBe('December 5, 2026');
    expect(() => longDate('Dec 5')).toThrow();
  });
});
