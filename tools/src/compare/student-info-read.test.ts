import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
import { readStudentInfo } from './student-info-read.ts';

const H =
  'SchoolYear,SupervisoryUnionIdentifier,SupervisoryUnionName,OrganizationIdentifier,OrganizationName,StudentInformationGroup,StudentInformationLabel,SchoolPercentage,SupervisoryUnionPercentage,StatePercentage';
const csv = (...rows: string[]) => [H, ...rows].join('\n');
const row = (
  id: string,
  group: string,
  label: string,
  school: string,
  union: string,
  year = 2026,
  su = 'SU001',
  name = `School ${id}`,
) => `${year},${su},UNION ${su},${id},${name},${group},${label},${school},${union},0.9`;
const att = (id: string, school: string, union = '0.9', year = 2026) =>
  row(id, 'Student Information', 'Attendance Rate', school, union, year);
const grad = (id: string, label: string, school: string, union = '0.8', year = 2026) =>
  row(id, 'Graduation Rate', label, school, union, year);

describe('readStudentInfo', () => {
  it('maps both graduation labels to one measure and ignores the dropout rows', () => {
    const r = readStudentInfo(
      csv(
        grad('PS001', 'Four-year', '0.85', '0.859', 2019),
        grad('PS001', '4-year Graduation Rate', '0.9', '0.8921', 2026),
        row('PS001', 'Dropout Rate', 'Four-year', '0.01', '0.02'),
        row('PS001', 'Graduation Rate', '6-year Graduation Rate', '0.95', '0.95'),
        row('PS001', 'Student Information', 'Truancy Rate', '0.1', '0.1'),
        att('PS002', '0.93', '0.94'),
        '2026,null,null,VT001,State of Vermont,Graduation Rate,4-year Graduation Rate,null,,0.8337',
        '2026,SU001,UNION SU001,SU001,UNION SU001,Graduation Rate,4-year Graduation Rate,0.5,0.5,0.8',
      ),
    );
    expect([...r.schools.keys()].sort()).toEqual(['attendance|PS002|2026', 'graduation|PS001|2019', 'graduation|PS001|2026']);
    expect(r.schools.get('graduation|PS001|2019')).toEqual({ state: 'value', value: 0.85, su: 'SU001', name: 'School PS001' });
    expect(r.schools.get('graduation|PS001|2026')).toMatchObject({ state: 'value', value: 0.9 });
    expect(r.unions.get('graduation|SU001|2019')).toEqual({ state: 'value', value: 0.859 });
    expect(r.unions.get('graduation|SU001|2026')).toEqual({ state: 'value', value: 0.8921 });
    expect(r.unions.get('attendance|SU001|2026')).toEqual({ state: 'value', value: 0.94 });
    expect(r.unions.size).toBe(3);
    expect(r.years.graduation).toEqual([2019, 2026]);
    expect(r.years.attendance).toEqual([2026]);
  });

  it('stops when a school has both graduation labels in one year', () => {
    // Review Focus 3
    const text = csv(grad('PS001', 'Four-year', '0.85'), grad('PS001', '4-year Graduation Rate', '0.85'));
    expect(() => readStudentInfo(text)).toThrow(/both graduation labels/);
    const differing = csv(grad('PS001', 'Four-year', '0.85'), grad('PS001', '4-year Graduation Rate', '0.9'));
    expect(() => readStudentInfo(differing)).toThrow(/both graduation labels/);
    // the same school in different years may use different labels
    expect(() =>
      readStudentInfo(csv(grad('PS001', 'Four-year', '0.85', '0.8', 2019), grad('PS001', '4-year Graduation Rate', '0.85', '0.8', 2026))),
    ).not.toThrow();
  });

  it('stops when a union has two different percents in one year', () => {
    expect(() => readStudentInfo(csv(att('PS001', '0.9', '0.94'), att('PS002', '0.9', '0.95')))).toThrow(/SU001/);
    const same = readStudentInfo(csv(att('PS001', '0.9', '0.94'), att('PS002', '0.9', '0.94')));
    expect(same.unions.get('attendance|SU001|2026')).toEqual({ state: 'value', value: 0.94 });
  });

  it('keeps one of two identical rows for a school and year, and stops when the two disagree', () => {
    const a = row('PS168', 'Student Information', 'Attendance Rate', '0.9', '0.94', 2026, 'SU001', 'SPELLING ONE');
    const b = row('PS168', 'Student Information', 'Attendance Rate', '0.9', '0.94', 2026, 'SU001', 'SPELLING TWO');
    const r = readStudentInfo(csv(a, b));
    expect(r.schools.size).toBe(1);
    expect(r.schools.get('attendance|PS168|2026')).toMatchObject({ state: 'value', value: 0.9 });
    const c = row('PS168', 'Student Information', 'Attendance Rate', '0.8', '0.94', 2026, 'SU001', 'SPELLING TWO');
    expect(() => readStudentInfo(csv(a, c))).toThrow(/PS168/);
    const d = row('PS168', 'Student Information', 'Attendance Rate', '0.9', '0.95', 2026, 'SU001', 'SPELLING TWO');
    expect(() => readStudentInfo(csv(a, d))).toThrow(/PS168/);
  });

  it('reads ***, null and empty as withheld, not_published and not_published', () => {
    const r = readStudentInfo(csv(att('PS001', '***'), att('PS002', 'null'), att('PS003', '')));
    expect(r.schools.get('attendance|PS001|2026')).toMatchObject({ state: 'withheld', value: null });
    expect(r.schools.get('attendance|PS002|2026')).toMatchObject({ state: 'not_published', value: null });
    expect(r.schools.get('attendance|PS003|2026')).toMatchObject({ state: 'not_published', value: null });
  });

  it('ignores null and empty union percents, so a union with none has no entry and no year', () => {
    const r = readStudentInfo(csv(att('PS001', '0.9', 'null'), att('PS002', '0.9', '')));
    expect(r.unions.size).toBe(0);
    expect(r.years.attendance).toEqual([]);
    expect(r.schools.size).toBe(2);
  });

  it('leaves out a union percent when the row has no union id, and never matches by name', () => {
    const r = readStudentInfo(csv('2006,null,null,PI004,null,Student Information,Attendance Rate,0.95,0.956,0.954'));
    expect(r.unions.size).toBe(0);
    expect(r.years.attendance).toEqual([]);
    expect(r.schools.get('attendance|PI004|2006')).toMatchObject({ state: 'value', value: 0.95 });
  });

  it('stops when a row from 2007 or later has a union percent but no union id', () => {
    for (const year of [2007, 2019, 2026]) {
      expect(() =>
        readStudentInfo(csv(`${year},null,null,PS001,School PS001,Student Information,Attendance Rate,0.95,0.956,0.954`)),
      ).toThrow(/no union id/);
    }
    // the same row with no union percent is fine in any year
    expect(() =>
      readStudentInfo(csv('2026,null,null,PS001,School PS001,Student Information,Attendance Rate,0.95,,0.954')),
    ).not.toThrow();
    // 2006 is still the last year allowed to lack a union id
    expect(() =>
      readStudentInfo(csv('2006,null,null,PS001,School PS001,Student Information,Attendance Rate,0.95,0.956,0.954')),
    ).not.toThrow();
  });

  it('stops on any other non-numeric text', () => {
    expect(() => readStudentInfo(csv(att('PS001', 'n/a')))).toThrow(/n\/a/);
    expect(() => readStudentInfo(csv(att('PS001', '***', '***')))).toThrow(/SupervisoryUnionPercentage/);
    expect(() => readStudentInfo(csv(att('PS001', '0.9', 'abc')))).toThrow(/abc/);
  });

  it('stops on a missing column', () => {
    expect(() => readStudentInfo('SchoolYear,OrganizationIdentifier\n2026,PS001')).toThrow(/missing column/);
  });

  it('the real file', () => {
    const r = readStudentInfo(readFileSync(PATHS.vedStudentInfo, 'utf8'));
    const n = (m: string, y: number, map: ReadonlyMap<string, unknown>) =>
      [...map.keys()].filter((k) => k.startsWith(`${m}|`) && k.endsWith(`|${y}`)).length;
    expect(n('attendance', 2026, r.schools)).toBe(282); // 285 rows; three schools appear twice under two spellings of their name
    expect(n('attendance', 2026, r.unions)).toBe(52);
    expect(n('graduation', 2026, r.schools)).toBe(55);
    expect(n('graduation', 2026, r.unions)).toBe(45);
    expect(n('graduation', 2019, r.unions)).toBe(48);
    expect(r.unions.get('attendance|SU001|2026')).toEqual({ state: 'value', value: 0.94470618 });
    expect(r.unions.get('attendance|SU001|2019')).toEqual({ state: 'value', value: 0.962400019 });
    expect(r.unions.get('graduation|SU001|2026')).toEqual({ state: 'value', value: 0.8921 });
    expect(r.unions.get('graduation|SU001|2019')).toEqual({ state: 'value', value: 0.859000027 });
    expect(
      [...r.schools].filter(([k, v]) => k.startsWith('graduation|') && k.endsWith('|2026') && v.state === 'withheld'),
    ).toHaveLength(2);
    expect(r.years.graduation).toContain(2019);
    for (const y of [2004, 2005, 2006]) expect(r.years.attendance).not.toContain(y);
  });
});
