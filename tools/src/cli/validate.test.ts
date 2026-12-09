import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { RegistryEntity } from '../registry/types.ts';
import { correctionsFindings, isAssessmentManifest } from './validate.ts';

/**
 * The one real entity these tests point at. Its slug and AOE org ID are the
 * ones the committed registry/raw/2026-07-29/ snapshot actually carries, which
 * the premise test below depends on.
 */
const REGISTRY_WITH_ACSU: ReadonlyMap<string, RegistryEntity> = new Map([
  [
    'su/addison-central',
    {
      slug: 'su/addison-central',
      name: 'Addison Central Supervisory District',
      type: 'su',
      aoe_org_id: 'SU003',
      aoe_server_id: 6,
      edfi_id: 9003,
      effective_from: '2026-07-29',
      effective_from_basis: 'first_observed',
      effective_to: null,
      effective_to_basis: 'unknown',
      successor: null,
      successor_basis: null,
      supervisory_union: null,
      operated_by: null,
      reporting_only: false,
      member_towns: [],
      grades: [],
      website: 'http://old.example.invalid/',
      latitude: null,
      longitude: null,
      manual_overrides: [],
      notes: null,
    },
  ],
]);

describe('correctionsFindings', () => {
  let dir: string;
  const registry: ReadonlyMap<string, RegistryEntity> = new Map();

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'validate-corrections-test-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('validates cleanly on a blank, comment-only register', () => {
    // A comment-only document parses to `null` via `parseYaml`, which
    // `readCorrections` treats as an empty register, not malformed. This is
    // the exact regression the review caught: `readData` handed that `null`
    // straight to schemaFindings, which reported "must be object", and to
    // `register.corrections`, which threw `TypeError: Cannot read properties
    // of null` before the validator could print anything.
    const path = join(dir, 'corrections.yaml');
    writeFileSync(path, '# Nothing here yet.\n');
    expect(correctionsFindings(path, registry)).toEqual([]);
  });

  it('validates cleanly on an absent register', () => {
    const path = join(dir, 'does-not-exist.yaml');
    expect(correctionsFindings(path, registry)).toEqual([]);
  });

  it('validates cleanly on an explicit empty corrections list', () => {
    const path = join(dir, 'corrections.yaml');
    writeFileSync(path, 'schema_version: "1.0"\ncorrections: []\n');
    expect(correctionsFindings(path, registry)).toEqual([]);
  });

  it('reports a malformed register as a finding, not an uncaught throw', () => {
    // The typo readCorrections is built to catch: "correction" instead of
    // "corrections". Confirms the CLI wiring turns that throw into a
    // reportable finding rather than crashing the whole validate run.
    const path = join(dir, 'corrections.yaml');
    writeFileSync(path, 'schema_version: "1.0"\ncorrection: []\n');
    const findings = correctionsFindings(path, registry);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.rule).toBe('corrections-unreadable');
    expect(findings[0]?.severity).toBe('error');
    expect(findings[0]?.message).toMatch(/unrecognized key/i);
  });

  it('reports the schema finding -- not corrections-unreadable, and no crash -- when a record is schema-invalid', () => {
    // This is a DIFFERENT path than the malformed-register test above:
    // readCorrections' own shape checks (object, recognized keys, corrections
    // is an array) all pass here, so it returns normally. The record inside
    // is what's invalid -- missing the required `evidence` -- which is
    // exactly the case that exposed the original bug: a `try` wrapping
    // schemaFindings and checkCorrections together let checkCorrections'
    // crash on `c.evidence.class` abort the block before its schema finding
    // could be returned, and reported the whole register as "unreadable"
    // instead of naming the one missing field.
    //
    // The correction must resolve to a REAL registry entity here, unlike the
    // shared empty `registry` used above: checkCorrections stops at
    // correction-unknown-entity before it ever reaches the evidence-tier
    // dereference this test means to exercise, so an empty registry made this
    // test pass against both the broken and the fixed code -- proving
    // nothing. That was caught in review; see the fix report.
    const populatedRegistry = REGISTRY_WITH_ACSU;
    const path = join(dir, 'corrections.yaml');
    writeFileSync(
      path,
      [
        'schema_version: "1.0"',
        'corrections:',
        '  - slug: su/addison-central',
        '    field: website',
        '    aoe_value: http://old.example.invalid/',
        '    aoe_value_observed: "2026-07-29"',
        '    our_value: https://new.example.invalid/',
        '    submitted_by: Tester',
        '    submitted_date: "2026-07-31"',
        '    status: open',
        '    sent_date: null',
        '    note: null',
        '',
      ].join('\n'),
    );
    expect(() => correctionsFindings(path, populatedRegistry)).not.toThrow();
    const findings = correctionsFindings(path, populatedRegistry);
    expect(findings.some((f) => f.rule === 'schema:corrections')).toBe(true);
    expect(findings.map((f) => f.rule)).not.toContain('corrections-unreadable');
  });

  it('checks a claim against the real snapshot it names, with no wiring at the call site', () => {
    // The premise check reads registry/raw/<aoe_value_observed>/. This test
    // deliberately uses correctionsFindings' DEFAULT snapshot reader and the
    // repository's own committed snapshot: everything else about the premise
    // rule is exercised with an injected stub, so without this, removing the
    // reader from the checkCorrections call in validate.ts -- the one line that
    // makes the rule run in `npm run validate` -- would break nothing.
    //
    // registry/raw/2026-07-29/ publishes SU003's website as
    // http://www.acsu.k12.vt.us/. The claim below says AOE published something
    // else on that date, and is therefore false at its premise.
    const path = join(dir, 'corrections.yaml');
    writeFileSync(
      path,
      [
        'schema_version: "1.0"',
        'corrections:',
        '  - slug: su/addison-central',
        '    field: website',
        '    aoe_value: http://old.example.invalid/',
        '    aoe_value_observed: "2026-07-29"',
        '    our_value: https://new.example.invalid/',
        '    evidence:',
        '      class: retrieved_url',
        '      url: https://new.example.invalid/',
        '      retrieved: "2026-07-31"',
        '      observation: Serves the district site.',
        '    submitted_by: Tester',
        '    submitted_date: "2026-07-31"',
        '    status: open',
        '    sent_date: null',
        '    note: null',
        '',
      ].join('\n'),
    );
    const findings = correctionsFindings(path, REGISTRY_WITH_ACSU);
    expect(findings.map((f) => f.rule)).toContain('correction-false-premise');
    expect(findings.find((f) => f.rule === 'correction-false-premise')?.message).toContain(
      'http://www.acsu.k12.vt.us/',
    );
  });
});

describe('isAssessmentManifest', () => {
  it('skips only warehouse/aoe-assessment/sources.json', () => {
    expect(isAssessmentManifest('warehouse/aoe-assessment/sources.json')).toBe(true);
  });

  it('does not skip a budget-shaped file elsewhere in the warehouse, so a bad one is still checked', () => {
    expect(isAssessmentManifest('warehouse/tax-rates/sources.json')).toBe(false);
    expect(isAssessmentManifest('warehouse/su-barre/fy2026.json')).toBe(false);
    expect(isAssessmentManifest('warehouse/sources.json')).toBe(false);
    expect(isAssessmentManifest('warehouse/aoe-assessment/other.json')).toBe(false);
    expect(isAssessmentManifest('warehouse/aoe-assessment-x/sources.json')).toBe(false);
  });
});
