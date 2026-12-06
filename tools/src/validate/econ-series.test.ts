import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
import { derivedSchemaFor } from './derived-routing.ts';
import { validateAgainst } from './schemas.ts';

const DIR = join(PATHS.derived, 'economics');
const doc = parseYaml(readFileSync(join(DIR, 'series.yaml'), 'utf8')) as Record<string, any>;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

const measureWhere = (c: any, kind: string): string =>
  Object.entries<any>(c.measures).find(([, m]) => m.changes[0].kind === kind)![0];

describe('derived/economics/series.yaml', () => {
  it('is routed to the econ-series schema and passes it', () => {
    expect(derivedSchemaFor('derived/economics/series.yaml')).toEqual({ schema: 'econ-series' });
    expect(validateAgainst('econ-series', doc)).toEqual([]);
  });

  it('has exactly the cases approved in comparisons.yaml, in that order', () => {
    const cmp = parseYaml(readFileSync(join(DIR, 'comparisons.yaml'), 'utf8')) as {
      cases: Array<{ case_id: string; status: string }>;
    };
    const approved = cmp.cases.filter((c) => c.status === 'approved').map((c) => c.case_id);
    expect(doc['cases'].map((c: any) => c.town)).toEqual(approved);
    expect(approved).toEqual(['town/plymouth', 'town/morgan', 'town/granville']);
  });

  it('has every measure in every case, and at least one value per measure for the case itself', () => {
    for (const c of doc['cases']) {
      expect(Object.keys(c.measures)).toEqual(doc['measure_order']);
      for (const [id, m] of Object.entries<any>(c.measures)) {
        expect(m.has_values.case, `${c.label} ${id}`).toBe(true);
      }
    }
  });

  it('never has a null value without a reason, nor a value with one', () => {
    for (const c of doc['cases']) {
      for (const m of Object.values<any>(c.measures)) {
        for (const line of [...Object.values<any[]>(m.lines), ...Object.values<any[]>(m.parts)]) {
          for (const p of line) {
            if (p.value === null) expect(p.gap_reason).toEqual(expect.any(String));
            else expect(p.gap_reason).toBeNull();
          }
        }
      }
    }
  });

  it('never puts a percent sign in a reading', () => {
    for (const c of doc['cases']) {
      for (const m of Object.values<any>(c.measures)) {
        expect(m.reading).not.toContain('%');
        for (const ch of m.changes) expect(ch.reading).not.toContain('%');
      }
    }
  });

  it('has four comparisons for Plymouth and Granville-Hancock, five for Morgan, and names the removed towns', () => {
    const by = (id: string) => doc['cases'].find((c: any) => c.town === id);
    expect(by('town/plymouth').comparisons).toEqual(['town/grafton', 'town/windham', 'town/cavendish', 'town/rochester']);
    expect(by('town/granville').comparisons).toEqual(['town/tinmouth', 'town/whiting', 'town/stockbridge', 'town/middletown-springs']);
    expect(by('town/morgan').comparisons).toHaveLength(5);
    expect(by('town/plymouth').removed.map((r: any) => [r.entity, r.name, r.selection])).toEqual([['town/ludlow', 'Ludlow', 'user_removal']]);
    expect(by('town/granville').removed.map((r: any) => [r.entity, r.name, r.selection])).toEqual([['town/bethel', 'Bethel', 'user_removal']]);
    expect(by('town/morgan').removed).toEqual([]);
    for (const c of doc['cases']) {
      const gone = c.removed.map((r: any) => r.entity);
      for (const m of Object.values<any>(c.measures)) {
        for (const g of gone) expect(Object.keys(m.lines)).not.toContain(g);
        for (const p of m.comparison_median) expect(p.n).toBeLessThanOrEqual(c.comparisons.length);
        for (const ch of m.changes) expect(ch.comparison_n).toBeLessThanOrEqual(c.comparisons.length);
      }
    }
  });

  it('has no size warning left in Plymouth, and carries the unverified Whiting school flag through', () => {
    const plymouth = doc['cases'].find((c: any) => c.town === 'town/plymouth');
    expect(plymouth.pool_check_warnings).toEqual([]);
    const gh = doc['cases'].find((c: any) => c.town === 'town/granville');
    const whiting = gh.comparison_details.find((d: any) => d.entity === 'town/whiting');
    expect(whiting.school_evidence.status).toBe('user_statement_unverified');
  });

  it('keeps Granville-Hancock combined where it can be and separate where it cannot', () => {
    const gh = doc['cases'].find((c: any) => c.town === 'town/granville');
    expect(gh.towns).toEqual(['town/granville', 'town/hancock']);
    expect(gh.measures['gini'].case_line).toBeNull();
    expect(Object.keys(gh.measures['gini'].parts)).toEqual(['town/granville', 'town/hancock']);
    expect(gh.measures['median_income'].case_line).toBe('town/granville');
    const median = gh.measures['median_income'].lines['town/granville'].find((p: any) => p.year === 2012);
    expect(Math.round(median.value)).toBe(48158);
    expect(median).toMatchObject({ method: 'bracket_interpolation', rough: true, moe: null });
  });
});

describe('econ-series schema', () => {
  const edit = (id: string, change: (m: any) => void) => {
    const d = clone(doc);
    change(d.cases[0].measures[id]);
    return d;
  };
  const changeId = measureWhere(doc['cases'][0], 'change');
  const notEnoughId = measureWhere(doc['cases'][0], 'not_enough');

  it('rejects a null value with no reason', () => {
    const bad = edit(changeId, (m) => {
      const line = m.lines[Object.keys(m.lines)[0]!];
      line[0].value = null;
      line[0].gap_reason = null;
    });
    expect(validateAgainst('econ-series', bad).length).toBeGreaterThan(0);
  });

  it('rejects a value that carries a gap reason', () => {
    const bad = edit(changeId, (m) => {
      const line = m.lines[Object.keys(m.lines)[0]!];
      const i = line.findIndex((p: any) => p.value !== null);
      line[i].gap_reason = 'because';
    });
    expect(validateAgainst('econ-series', bad).length).toBeGreaterThan(0);
  });

  it('rejects a reading that is not one of the three templates, or has a percent sign', () => {
    const wording = edit(changeId, (m) => {
      m.changes[0].reading = 'Plymouth did much worse after closing its school.';
    });
    expect(validateAgainst('econ-series', wording).length).toBeGreaterThan(0);
    const pct = edit(changeId, (m) => {
      m.changes[0].reading =
        'Plymouth gained about 50% between 2010 and 2018. The towns that kept their schools gained about 3 over the same years.';
    });
    expect(validateAgainst('econ-series', pct).length).toBeGreaterThan(0);
  });

  it('rejects a difference on a reading that is not a change, and numbers on a not-enough reading', () => {
    const diff = edit(notEnoughId, (m) => {
      m.changes[0].difference = 1;
    });
    expect(validateAgainst('econ-series', diff).length).toBeGreaterThan(0);
    const num = edit(notEnoughId, (m) => {
      m.changes[0].case_change = 5;
    });
    expect(validateAgainst('econ-series', num).length).toBeGreaterThan(0);
  });

  it('requires the removed list, and what a removal says', () => {
    const noList = clone(doc);
    delete noList.cases[0].removed;
    expect(validateAgainst('econ-series', noList).length).toBeGreaterThan(0);
    const noReason = clone(doc);
    delete noReason.cases[0].removed[0].reason;
    expect(validateAgainst('econ-series', noReason).length).toBeGreaterThan(0);
    const wrongKind = clone(doc);
    wrongKind.cases[0].removed[0].selection = 'distance';
    expect(validateAgainst('econ-series', wrongKind).length).toBeGreaterThan(0);
  });

  it('allows three comparison towns but not two', () => {
    const three = clone(doc);
    three.cases[0].comparisons = three.cases[0].comparisons.slice(0, 3);
    three.cases[0].comparison_details = three.cases[0].comparison_details.slice(0, 3);
    expect(validateAgainst('econ-series', three)).toEqual([]);
    const two = clone(doc);
    two.cases[0].comparisons = two.cases[0].comparisons.slice(0, 2);
    expect(validateAgainst('econ-series', two).length).toBeGreaterThan(0);
  });

  it('rejects a case that is not approved and a sixth comparison town', () => {
    const proposed = clone(doc);
    proposed.cases[0].status = 'proposed';
    expect(validateAgainst('econ-series', proposed).length).toBeGreaterThan(0);
    const six = clone(doc);
    six.cases[0].comparisons.push('town/x', 'town/y');
    expect(validateAgainst('econ-series', six).length).toBeGreaterThan(0);
  });
});
