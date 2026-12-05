import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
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

  it('has one case per registry case, each with 3 to 5 comparisons', () => {
    const closures = parseYaml(readFileSync(PATHS.schoolClosures, 'utf8')) as { cases: Array<{ town: string }> };
    expect(doc['cases'].map((c: any) => c.case_id)).toEqual(closures.cases.map((c) => c.town));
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

  it('is ranked by distance, with every pool-check town listed', () => {
    for (const c of doc['cases']) {
      const all = [...c.comparisons, ...c.reserves];
      const d = all.map((m: any) => m.distance);
      expect(d).toEqual([...d].sort((a, b) => a - b));
      expect(c.pool_checks.towns.map((t: any) => t.entity)).toEqual(all.map((m: any) => m.entity));
    }
  });

  it('rejects a sixth comparison, a bad status and a null evidence with no reason', () => {
    const six = clone(doc);
    six.cases[0].comparisons.push(clone(six.cases[0].comparisons[0]));
    six.cases[0].comparisons.push(clone(six.cases[0].comparisons[0]));
    expect(validateAgainst('econ-comparisons', six).length).toBeGreaterThan(0);

    const badStatus = clone(doc);
    badStatus.cases[0].status = 'maybe';
    expect(validateAgainst('econ-comparisons', badStatus).length).toBeGreaterThan(0);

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

describe('derived/economics/provenance.yaml', () => {
  const prov = load('provenance.yaml');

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
