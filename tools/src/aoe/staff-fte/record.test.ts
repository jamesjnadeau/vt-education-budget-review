import { describe, expect, it } from 'vitest';

import type { RegistryEntity } from '../../registry/types.ts';
import type { StaffLine } from './parse.ts';
import { buildYear, slugsByAoeId, splitYears } from './record.ts';

function entity(slug: string, type: RegistryEntity['type'], aoe_org_id: string): RegistryEntity {
  return { slug, type, aoe_org_id } as never;
}

const REGISTRY = new Map(
  [entity('school/alpha', 'school', 'PS001'), entity('su/first', 'su', 'SU001')].map((e) => [e.slug, e]),
);
const OPTS = { source: 'intake/aoe-staff-fte/fy2026/book.xlsx', registry: REGISTRY, extracted_by: 'Test Person' };

function l(over: Partial<StaffLine> = {}): StaffLine {
  return {
    source_row: 2,
    fiscal_year: 2026,
    su_id: 'SU001',
    su_name: 'FIRST SU',
    org_id: 'PS001',
    org_name: 'ALPHA SCHOOL',
    subclass: 'Teacher',
    function: '0-',
    category_no: 102,
    category: 'Kindergarten Teachers',
    total_fte: 1,
    staff_fte: 1,
    salary: 50000.5,
    benefits: 20000,
    ...over,
  };
}

describe('buildYear', () => {
  it('groups lines under their organization and totals the year', () => {
    const r = buildYear([l(), l({ source_row: 3, category_no: 103, category: 'Elementary Teachers', total_fte: 2.5, staff_fte: 2.5 }), l({ source_row: 4, org_id: 'SU001', org_name: 'FIRST SU', category_no: 501, category: 'Superintendents' })], OPTS);
    expect(r.orgs.map((o) => [o.org_id, o.entity, o.lines.length])).toEqual([
      ['PS001', 'school/alpha', 2],
      ['SU001', 'su/first', 1],
    ]);
    expect(r.statewide).toEqual({ lines: 3, orgs: 2, total_fte: 4.5, staff_fte: 4.5, salary: 150001.5, benefits: 60000 });
    expect(r.school_year_as_published).toBe('2025-2026');
    expect(r.discrepancies).toEqual([]);
  });

  it('keeps an organization the registry lacks, with entity null and a note', () => {
    const r = buildYear([l({ org_id: 'Alt01', org_name: 'CAP' })], OPTS);
    expect(r.orgs[0]?.entity).toBeNull();
    expect(r.unresolved_orgs).toEqual([expect.objectContaining({ org_id: 'Alt01', name: 'CAP' })]);
    // Not a case problem: the ID has nothing to match.
    expect(r.discrepancies).toEqual([]);
  });

  it('matches an ID ignoring case and says so', () => {
    const r = buildYear([l({ org_id: 'ps001' })], OPTS);
    expect(r.orgs[0]?.entity).toBe('school/alpha');
    expect(r.discrepancies).toEqual([expect.objectContaining({ kind: 'org_id_lower_case', org_id: 'ps001', rows: [2] })]);
  });

  it('names repeated lines and invalid codes without merging or dropping them', () => {
    const r = buildYear(
      [l(), l({ source_row: 3, total_fte: 0.5, staff_fte: 0.5 }), l({ source_row: 4, category_no: 113, category: 'Invalid Code', total_fte: 0.2, staff_fte: 0.2 })],
      OPTS,
    );
    expect(r.orgs[0]?.lines).toHaveLength(3);
    expect(r.discrepancies.map((d) => [d.kind, d.rows])).toEqual([
      ['invalid_code_category', [4]],
      ['repeated_line', [2, 3]],
    ]);
  });

  it('names a category number that carries two names in one year', () => {
    const r = buildYear([l({ category_no: 510, category: 'Bookkeeper' }), l({ source_row: 3, org_id: 'SU001', category_no: 510, category: 'SU/SD Bookkeeper' })], OPTS);
    expect(r.discrepancies).toEqual([expect.objectContaining({ kind: 'category_name_conflict', org_id: '*', rows: [2, 3] })]);
  });

  it('refuses to group an organization that changes supervisory union mid-year', () => {
    expect(() => buildYear([l(), l({ source_row: 3, su_id: 'SU002' })], OPTS)).toThrow(/two supervisory unions or names/);
  });

  it('refuses lines from two school years', () => {
    expect(() => buildYear([l(), l({ fiscal_year: 2025 })], OPTS)).toThrow(/one school year/);
  });
});

describe('slugsByAoeId', () => {
  it('throws when two records share an ID rather than guess', () => {
    const dup = new Map([entity('school/a', 'school', 'PS001'), entity('school/b', 'school', 'ps001')].map((e) => [e.slug, e]));
    expect(() => slugsByAoeId(dup)).toThrow(/both carry AOE ID/);
  });
});

describe('splitYears', () => {
  it('keeps each school year apart', () => {
    const m = splitYears([l(), l({ fiscal_year: 2025 }), l()]);
    expect([...m].map(([y, ls]) => [y, ls.length])).toEqual([[2026, 2], [2025, 1]]);
  });
});
