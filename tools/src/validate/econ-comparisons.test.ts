import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { PATHS, REPO_ROOT } from '../paths.ts';
import { checkDerivedProvenance } from './rules.ts';
import { validateAgainst } from './schemas.ts';

const DIR = join(PATHS.derived, 'economics');
const load = (name: string) => parseYaml(readFileSync(join(DIR, name), 'utf8')) as Record<string, any>;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

describe('derived/economics/comparisons.yaml', () => {
  const doc = load('comparisons.yaml');

  it('passes its schema', () => {
    expect(validateAgainst('econ-comparisons', doc)).toEqual([]);
  });

  it('has one case per registry case the user has not rejected, each with 3 to 5 comparisons', () => {
    const closures = parseYaml(readFileSync(PATHS.schoolClosures, 'utf8')) as {
      cases: Array<{ town: string; status: string }>;
    };
    const kept = closures.cases.filter((c) => c.status !== 'rejected').map((c) => c.town);
    expect(doc['cases'].map((c: any) => c.case_id)).toEqual(kept);
    for (const c of doc['cases']) {
      expect(c.comparisons.length).toBeGreaterThanOrEqual(3);
      expect(c.comparisons.length).toBeLessThanOrEqual(5);
    }
  });

  it('never proposes a town that is itself a closure case or a recent closure', () => {
    const closures = parseYaml(readFileSync(PATHS.schoolClosures, 'utf8')) as {
      cases: Array<{ town: string; joined_with?: string[] }>;
      recent_closures: Array<{ town: string }>;
    };
    const banned = new Set([
      ...closures.cases.flatMap((c) => [c.town, ...(c.joined_with ?? [])]),
      ...closures.recent_closures.map((r) => r.town),
    ]);
    for (const c of doc['cases']) {
      for (const m of [...c.comparisons, ...c.reserves]) expect(banned.has(m.entity)).toBe(false);
    }
  });

  it('is ranked by distance within comparisons and within reserves, with every pool-check town listed', () => {
    for (const c of doc['cases']) {
      for (const group of [c.comparisons, c.reserves]) {
        const d = group.map((m: any) => m.distance);
        expect(d).toEqual([...d].sort((a, b) => a - b));
      }
      const all = [...c.comparisons, ...c.reserves];
      expect(c.pool_checks.towns.map((t: any) => t.entity)).toEqual(all.map((m: any) => m.entity));
      expect(c.pool_checks.towns.map((t: any) => t.group)).toEqual([
        ...c.comparisons.map(() => 'comparison'),
        ...c.reserves.map(() => 'reserve'),
      ]);
    }
  });

  it('drops Guildhall (rejected) but keeps its town out of every pool', () => {
    expect(doc['cases'].map((c: any) => c.case_id)).not.toContain('town/guildhall');
    for (const c of doc['cases']) {
      for (const m of [...c.comparisons, ...c.reserves]) expect(m.entity).not.toBe('town/guildhall');
    }
    const morgan = doc['cases'].find((c: any) => c.case_id === 'town/morgan');
    const why = morgan.pool_exclusions.find((e: any) => e.entity === 'town/guildhall');
    expect(why.reason).toMatch(/Guildhall.*dropped/);
  });

  it('has the three cases approved by the user on 2026-12-05, matching the registry', () => {
    const closures = parseYaml(readFileSync(PATHS.schoolClosures, 'utf8')) as {
      cases: Array<{ town: string; status: string; approved_by?: string; approved_on?: string }>;
    };
    expect(doc['cases'].map((c: any) => [c.case_id, c.status, c.approved_by, c.approved_on])).toEqual([
      ['town/plymouth', 'approved', 'user', '2026-12-05'],
      ['town/morgan', 'approved', 'user', '2026-12-05'],
      ['town/granville', 'approved', 'user', '2026-12-05'],
    ]);
    for (const c of doc['cases']) {
      const reg = closures.cases.find((r) => r.town === c.case_id)!;
      expect([c.status, c.approved_by, c.approved_on]).toEqual([reg.status, reg.approved_by, reg.approved_on]);
    }
  });

  it('swaps Londonderry for Ludlow at the user\'s request and keeps the size warning', () => {
    const plymouth = doc['cases'].find((c: any) => c.case_id === 'town/plymouth');
    const names = plymouth.comparisons.map((m: any) => m.entity);
    expect(names).toContain('town/ludlow');
    expect(names).not.toContain('town/londonderry');
    const ludlow = plymouth.comparisons.find((m: any) => m.entity === 'town/ludlow');
    expect(ludlow.selection).toBe('user_override');
    expect(ludlow.replaces).toBe('town/londonderry');
    expect(ludlow.decided_by).toBe('user');
    expect(ludlow.decided_on).toBe('2026-12-05');
    expect(ludlow.reason).toMatch(/ski-town/);
    const londonderry = plymouth.reserves.find((m: any) => m.entity === 'town/londonderry');
    expect(londonderry.displaced_by).toBe('town/ludlow');
    expect(londonderry.selection).toBe('distance');
    const check = plymouth.pool_checks.towns.find((t: any) => t.entity === 'town/ludlow');
    expect(check.group).toBe('comparison');
    expect(check.ratio_2000).toBeGreaterThan(3);
    expect(check.within_factor_3_2000).toBe(false);
    expect(plymouth.pool_checks.warnings).toContain('town/ludlow');
    // no other pick in the whole file is an override
    const overrides = doc['cases'].flatMap((c: any) => [...c.comparisons, ...c.reserves]).filter((m: any) => m.selection !== 'distance');
    expect(overrides.map((m: any) => m.entity)).toEqual(['town/ludlow']);
  });

  it('keeps Whiting in Granville-Hancock with school evidence for every year of the window, flagged as unverified for 2018', () => {
    const gh = doc['cases'].find((c: any) => c.case_id === 'town/granville');
    const whiting = gh.comparisons.find((m: any) => m.entity === 'town/whiting');
    expect(whiting.school_evidence).not.toBeNull();
    expect(whiting.school_evidence_note).toBeNull();
    const years = Object.keys(whiting.school_evidence.elementary_enrollment).map(Number);
    expect(years).toEqual(Array.from({ length: 10 }, (_, i) => 2009 + i));
    const unverified = whiting.school_evidence.schools.filter((s: any) => s.placement_basis === 'user_statement');
    expect(unverified.map((s: any) => [s.ps_id, s.verified, s.source])).toEqual([['PS412', false, 'user statement 2026-12-05']]);
    expect(unverified[0].shared_with).toEqual(['town/leicester', 'town/sudbury']);
  });

  it('rejects a sixth comparison, a bad status and a null evidence with no reason', () => {
    const six = clone(doc);
    six.cases[0].comparisons.push(clone(six.cases[0].comparisons[0]));
    six.cases[0].comparisons.push(clone(six.cases[0].comparisons[0]));
    expect(validateAgainst('econ-comparisons', six).length).toBeGreaterThan(0);

    const badStatus = clone(doc);
    badStatus.cases[0].status = 'maybe';
    expect(validateAgainst('econ-comparisons', badStatus).length).toBeGreaterThan(0);

    // a rejected case never has an entry
    const rejected = clone(doc);
    rejected.cases[0].status = 'rejected';
    delete rejected.cases[0].approved_by;
    delete rejected.cases[0].approved_on;
    expect(validateAgainst('econ-comparisons', rejected).length).toBeGreaterThan(0);

    const noReason = clone(doc);
    noReason.cases[0].comparisons[0].school_evidence = null;
    noReason.cases[0].comparisons[0].school_evidence_note = null;
    expect(validateAgainst('econ-comparisons', noReason).length).toBeGreaterThan(0);

    const both = clone(doc);
    const withEvidence = both.cases[0].comparisons.find((m: any) => m.school_evidence);
    withEvidence.school_evidence_note = 'there is also a reason, which cannot be';
    expect(validateAgainst('econ-comparisons', both).length).toBeGreaterThan(0);
  });
});

describe('econ-comparisons schema: approvals and overrides', () => {
  const doc = load('comparisons.yaml');
  const plymouth = () => clone(doc).cases[0];
  const wrap = (c: any) => {
    const d = clone(doc);
    d.cases[0] = c;
    return d;
  };

  it('requires approved_by and approved_on on an approved case, and forbids them otherwise', () => {
    const noApprover = plymouth();
    delete noApprover.approved_by;
    expect(validateAgainst('econ-comparisons', wrap(noApprover)).length).toBeGreaterThan(0);
    const noDate = plymouth();
    delete noDate.approved_on;
    expect(validateAgainst('econ-comparisons', wrap(noDate)).length).toBeGreaterThan(0);
    const proposed = plymouth();
    proposed.status = 'proposed';
    expect(validateAgainst('econ-comparisons', wrap(proposed)).length).toBeGreaterThan(0);
    delete proposed.approved_by;
    delete proposed.approved_on;
    expect(validateAgainst('econ-comparisons', wrap(proposed))).toEqual([]);
    const badApprover = plymouth();
    badApprover.approved_by = 'agent';
    expect(validateAgainst('econ-comparisons', wrap(badApprover)).length).toBeGreaterThan(0);
  });

  it('requires a user_override to say what it replaces, why, and who decided when', () => {
    for (const field of ['replaces', 'reason', 'decided_by', 'decided_on']) {
      const c = plymouth();
      const m = c.comparisons.find((x: any) => x.selection === 'user_override');
      delete m[field];
      expect(validateAgainst('econ-comparisons', wrap(c)).length, field).toBeGreaterThan(0);
    }
  });

  it('does not allow override fields on a pick made by distance, nor an unknown selection', () => {
    const c = plymouth();
    c.comparisons[0].reason = 'because';
    expect(validateAgainst('econ-comparisons', wrap(c)).length).toBeGreaterThan(0);
    const d = plymouth();
    d.comparisons[0].selection = 'hunch';
    expect(validateAgainst('econ-comparisons', wrap(d)).length).toBeGreaterThan(0);
    const e = plymouth();
    delete e.comparisons[0].selection;
    expect(validateAgainst('econ-comparisons', wrap(e)).length).toBeGreaterThan(0);
  });

  it('requires a user_statement school to say its source, that it is unverified, and a note', () => {
    const find = (c: any) => {
      for (const group of ['comparisons', 'reserves']) {
        for (const m of c[group]) {
          const s = m.school_evidence?.schools.find((x: any) => x.placement_basis === 'user_statement');
          if (s) return s;
        }
      }
    };
    const granville = () => clone(doc).cases.find((c: any) => c.case_id === 'town/granville');
    const withGranville = (c: any) => {
      const d = clone(doc);
      d.cases[d.cases.findIndex((x: any) => x.case_id === 'town/granville')] = c;
      return d;
    };
    expect(find(granville())).toBeDefined();
    for (const field of ['source', 'verified', 'note']) {
      const c = granville();
      delete find(c)[field];
      expect(validateAgainst('econ-comparisons', withGranville(c)).length, field).toBeGreaterThan(0);
    }
    const stray = granville();
    for (const group of ['comparisons', 'reserves']) {
      for (const m of stray[group]) {
        const s = m.school_evidence?.schools.find((x: any) => x.placement_basis === 'town_plan');
        if (s) s.verified = true;
      }
    }
    expect(validateAgainst('econ-comparisons', withGranville(stray)).length).toBeGreaterThan(0);
  });
});

describe('derived/economics/provenance.yaml', () => {
  const prov = load('provenance.yaml');

  it('pins the user decisions file and the method records the same hash', () => {
    const ref = 'analysis/economics/src/econ/data/town-decisions.yaml';
    const input = prov['derivation'].inputs.find((i: any) => i.ref === ref);
    expect(input).toBeDefined();
    const actual = createHash('sha256').update(readFileSync(join(REPO_ROOT, ref))).digest('hex');
    expect(input.pin).toBe(actual);
    expect(load('comparisons.yaml')['method'].decisions).toMatchObject({ file: ref, sha256: actual, applied: 1 });
  });

  it('passes the provenance schema and the derived-provenance checks', () => {
    expect(validateAgainst('provenance', prov)).toEqual([]);
    expect(checkDerivedProvenance(prov, 'derived/economics/provenance.yaml')).toEqual([]);
  });

  it('records the sha256 of the output it sits beside', () => {
    const d = prov['derivation'];
    expect(d.output_file).toBe('comparisons.yaml');
    const actual = createHash('sha256').update(readFileSync(join(DIR, d.output_file))).digest('hex');
    expect(d.output_sha256).toBe(actual);
  });
});
