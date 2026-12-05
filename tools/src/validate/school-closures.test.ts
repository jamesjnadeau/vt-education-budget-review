import { describe, expect, it } from 'vitest';

import { schoolClosuresFindings } from '../cli/validate.ts';
import { readRegistry } from '../registry/store.ts';
import type { RegistryEntity } from '../registry/types.ts';
import { validateAgainst } from './schemas.ts';

const citation = (over: Record<string, unknown> = {}) => ({
  url: 'https://www.trorc.org/wp-content/uploads/2013/10/pltp061312.pdf',
  title: 'Plymouth Town Plan (2012)',
  page: '41',
  ...over,
});

function validCase(over: Record<string, unknown> = {}) {
  return {
    town: 'town/plymouth',
    school: 'Plymouth Elementary School',
    closure_vote: { year: 2009, citation: citation() },
    last_year_open: '2009-10',
    merger: {
      vote: { year: 2017, citation: citation() },
      effective_fy: 2019,
      citation: citation(),
    },
    status: 'proposed',
    notes: null,
    ...over,
  };
}

function validDoc(over: Record<string, unknown> = {}) {
  return {
    schema_version: '1.0',
    cases: [validCase()],
    recent_closures: [
      { town: 'town/roxbury', school: 'Roxbury Village School', year: 2024, citation: citation() },
    ],
    ...over,
  };
}

describe('school-closures schema', () => {
  it('accepts a valid record', () => {
    expect(validateAgainst('school-closures', validDoc())).toEqual([]);
  });

  it('accepts a case with merger: null and notes text', () => {
    const doc = validDoc({ cases: [validCase({ merger: null, notes: 'Date is from the plan.' })] });
    expect(validateAgainst('school-closures', doc)).toEqual([]);
  });

  it('rejects a closure_vote citation with no url', () => {
    const { url: _omit, ...noUrl } = citation();
    const doc = validDoc({ cases: [validCase({ closure_vote: { year: 2009, citation: noUrl } })] });
    const errors = validateAgainst('school-closures', doc);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.message.includes('url'))).toBe(true);
  });

  it('rejects a citation with no title', () => {
    const { title: _omit, ...noTitle } = citation();
    const doc = validDoc({ cases: [validCase({ closure_vote: { year: 2009, citation: noTitle } })] });
    expect(validateAgainst('school-closures', doc).length).toBeGreaterThan(0);
  });

  it('rejects a status outside proposed | approved | rejected', () => {
    const doc = validDoc({ cases: [validCase({ status: 'maybe' })] });
    expect(validateAgainst('school-closures', doc).length).toBeGreaterThan(0);
  });

  it.each([
    ['proposed', {}],
    ['approved', { approved_by: 'user', approved_on: '2026-12-05' }],
    ['rejected', { status_note: 'dropped by user 2026-12-05: too few town-alone years' }],
  ])('accepts status %s with its fields', (status, extra) => {
    const doc = validDoc({ cases: [validCase({ status, ...extra })] });
    expect(validateAgainst('school-closures', doc)).toEqual([]);
  });

  it('requires approved_by and approved_on on an approved case', () => {
    for (const extra of [{}, { approved_by: 'user' }, { approved_on: '2026-12-05' }]) {
      const doc = validDoc({ cases: [validCase({ status: 'approved', ...extra })] });
      expect(validateAgainst('school-closures', doc).length, JSON.stringify(extra)).toBeGreaterThan(0);
    }
  });

  it('rejects an approver who is not the user and a malformed approval date', () => {
    for (const extra of [
      { approved_by: 'agent', approved_on: '2026-12-05' },
      { approved_by: 'user', approved_on: 'December 5' },
    ]) {
      const doc = validDoc({ cases: [validCase({ status: 'approved', ...extra })] });
      expect(validateAgainst('school-closures', doc).length, JSON.stringify(extra)).toBeGreaterThan(0);
    }
  });

  it('does not allow approval fields on a case that is not approved', () => {
    for (const status of ['proposed', 'rejected']) {
      const doc = validDoc({
        cases: [validCase({ status, status_note: 'x', approved_by: 'user', approved_on: '2026-12-05' })],
      });
      expect(validateAgainst('school-closures', doc).length, status).toBeGreaterThan(0);
    }
  });

  it('requires a status_note on a rejected case, and not an empty one', () => {
    for (const extra of [{}, { status_note: '' }]) {
      const doc = validDoc({ cases: [validCase({ status: 'rejected', ...extra })] });
      expect(validateAgainst('school-closures', doc).length, JSON.stringify(extra)).toBeGreaterThan(0);
    }
  });

  it('rejects an unknown field (additionalProperties: false)', () => {
    const doc = validDoc({ cases: [validCase({ nickname: 'x' })] });
    expect(validateAgainst('school-closures', doc).length).toBeGreaterThan(0);
  });

  it('rejects a last_year_open that is not a school year', () => {
    for (const bad of ['2009', '2009-2010', 2009]) {
      const doc = validDoc({ cases: [validCase({ last_year_open: bad })] });
      expect(validateAgainst('school-closures', doc).length, String(bad)).toBeGreaterThan(0);
    }
  });

  it('rejects a town that is not a town/ slug', () => {
    const doc = validDoc({ cases: [validCase({ town: 'school/plymouth-elementary' })] });
    expect(validateAgainst('school-closures', doc).length).toBeGreaterThan(0);
  });

  it('rejects a merger with no effective_fy', () => {
    const merger = { vote: { year: 2017, citation: citation() }, citation: citation() };
    const doc = validDoc({ cases: [validCase({ merger })] });
    expect(validateAgainst('school-closures', doc).length).toBeGreaterThan(0);
  });

  it('accepts an optional full vote date and rejects a malformed one', () => {
    const ok = validCase({ closure_vote: { year: 2012, date: '2012-03-05', citation: citation() } });
    expect(validateAgainst('school-closures', validDoc({ cases: [ok] }))).toEqual([]);
    const bad = validCase({ closure_vote: { year: 2012, date: 'March 2012', citation: citation() } });
    expect(validateAgainst('school-closures', validDoc({ cases: [bad] })).length).toBeGreaterThan(0);
  });

  it('accepts a merger vote date', () => {
    const merger = {
      vote: { year: 2017, date: '2017-04-18', citation: citation() },
      effective_fy: 2019,
      citation: citation(),
    };
    expect(validateAgainst('school-closures', validDoc({ cases: [validCase({ merger })] }))).toEqual([]);
  });

  it('accepts a case that covers more than one town (joined_with and label)', () => {
    const c = validCase({ joined_with: ['town/hancock'], label: 'Granville-Hancock' });
    expect(validateAgainst('school-closures', validDoc({ cases: [c] }))).toEqual([]);
  });

  it('rejects an empty joined_with, a repeated town in it, and a non-town slug', () => {
    for (const joined of [[], ['town/hancock', 'town/hancock'], ['hancock']]) {
      const doc = validDoc({ cases: [validCase({ joined_with: joined })] });
      expect(validateAgainst('school-closures', doc).length).toBeGreaterThan(0);
    }
  });

  it('rejects a recent closure with no citation', () => {
    const doc = validDoc({
      recent_closures: [{ town: 'town/roxbury', school: 'Roxbury Village School', year: 2024 }],
    });
    expect(validateAgainst('school-closures', doc).length).toBeGreaterThan(0);
  });
});

describe('schoolClosuresFindings (registry references)', () => {
  const registry: ReadonlyMap<string, RegistryEntity> = new Map([
    ['town/plymouth', { slug: 'town/plymouth' } as RegistryEntity],
    ['town/roxbury', { slug: 'town/roxbury' } as RegistryEntity],
  ]);

  it('is clean when every town is in the registry', () => {
    expect(schoolClosuresFindings(validDoc(), 'registry/school-closures.yaml', registry)).toEqual([]);
  });

  it('flags a case town that is not in the registry', () => {
    const doc = validDoc({ cases: [validCase({ town: 'town/nowhere' })] });
    const findings = schoolClosuresFindings(doc, 'registry/school-closures.yaml', registry);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.rule).toBe('registry-reference');
    expect(findings[0]?.message).toMatch(/"town\/nowhere" is not a known registry entity/);
  });

  it('flags a recent_closures town that is not in the registry', () => {
    const doc = validDoc({
      recent_closures: [
        { town: 'town/atlantis', school: 'X School', year: 2021, citation: citation() },
      ],
    });
    const findings = schoolClosuresFindings(doc, 'registry/school-closures.yaml', registry);
    expect(findings.map((f) => f.rule)).toEqual(['registry-reference']);
  });

  it('reports schema errors as findings with the schema rule name', () => {
    const doc = validDoc({ cases: [validCase({ status: 'maybe' })] });
    const findings = schoolClosuresFindings(doc, 'registry/school-closures.yaml', registry);
    expect(findings.some((f) => f.rule === 'schema:school-closures' && f.severity === 'error')).toBe(true);
  });

  it('flags a joined_with town that is not in the registry', () => {
    const doc = validDoc({ cases: [validCase({ joined_with: ['town/atlantis'] })] });
    const findings = schoolClosuresFindings(doc, 'registry/school-closures.yaml', registry);
    expect(findings.map((f) => f.rule)).toEqual(['registry-reference']);
  });

  it('flags a town that is joined into one case and has its own case', () => {
    const reg = new Map(registry).set('town/hancock', { slug: 'town/hancock' } as RegistryEntity);
    const doc = validDoc({
      cases: [
        validCase({ joined_with: ['town/hancock'] }),
        validCase({ town: 'town/hancock', school: 'Other' }),
      ],
    });
    const findings = schoolClosuresFindings(doc, 'registry/school-closures.yaml', reg);
    expect(findings.map((f) => f.rule)).toContain('school-closures-duplicate-town');
  });

  it('flags a case that is joined with itself', () => {
    const doc = validDoc({ cases: [validCase({ joined_with: ['town/plymouth'] })] });
    const findings = schoolClosuresFindings(doc, 'registry/school-closures.yaml', registry);
    expect(findings.map((f) => f.rule)).toContain('school-closures-duplicate-town');
  });

  it('flags the same town listed twice in cases', () => {
    const doc = validDoc({ cases: [validCase(), validCase({ school: 'Other' })] });
    const findings = schoolClosuresFindings(doc, 'registry/school-closures.yaml', registry);
    expect(findings.map((f) => f.rule)).toContain('school-closures-duplicate-town');
  });
});

describe('registry/school-closures.yaml (live file)', () => {
  it('validates against the schema and the real town registry', async () => {
    const { existsSync, readFileSync } = await import('node:fs');
    const { parse } = await import('yaml');
    const { REPO_ROOT } = await import('../paths.ts');
    const { join } = await import('node:path');
    const path = join(REPO_ROOT, 'registry', 'school-closures.yaml');
    if (!existsSync(path)) return; // not yet written
    const findings = schoolClosuresFindings(parse(readFileSync(path, 'utf8')), path, readRegistry());
    expect(findings).toEqual([]);
  });

  it('records the user decisions of 2026-12-05: three approved cases, Guildhall dropped', async () => {
    const { readFileSync } = await import('node:fs');
    const { parse } = await import('yaml');
    const { REPO_ROOT } = await import('../paths.ts');
    const { join } = await import('node:path');
    const doc = parse(readFileSync(join(REPO_ROOT, 'registry', 'school-closures.yaml'), 'utf8')) as {
      cases: Array<{ town: string; status: string; approved_by?: string; approved_on?: string; status_note?: string }>;
    };
    const by = new Map(doc.cases.map((c) => [c.town, c]));
    for (const town of ['town/plymouth', 'town/morgan', 'town/granville']) {
      expect(by.get(town)?.status, town).toBe('approved');
      expect(by.get(town)?.approved_by, town).toBe('user');
      expect(by.get(town)?.approved_on, town).toBe('2026-12-05');
    }
    expect(by.get('town/guildhall')?.status).toBe('rejected');
    expect(by.get('town/guildhall')?.status_note).toMatch(/^dropped by user 2026-12-05/);
  });
});
