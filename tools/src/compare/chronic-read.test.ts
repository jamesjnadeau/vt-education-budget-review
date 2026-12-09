import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
import { readChronicAbsence } from './chronic-read.ts';

const H =
  'SchoolYear,ADMINORGID,ADMINORGNAME,OrganizationIdentifier,OrganizationName,OrganizationType,GroupDescription,GroupType,ChronicallyAbsentCount,ChronicallyAbsentPercent,NotChronicallyAbsentCount';
const csv = (...rows: string[]) => [H, ...rows].join('\n');
const school = (id: string, abs: string, notAbs: string, year = 2026, group = 'All students') =>
  `${year},SU061,BARRE SD,${id},School ${id},School,${group},All students,${abs},0.5,${notAbs}`;

describe('readChronicAbsence', () => {
  it('keeps school and union counts for all-students rows and skips other groups and the state row', () => {
    const r = readChronicAbsence(
      csv(
        school('PS001', '20', '80'),
        school('PS001', '5', '50', 2026, 'English Language Learner'),
        '2026,SU061,BARRE SD,SU061,BARRE SD,Authorizing District,All students,All students,100,0.2,400',
        '2025,SU062,OTHER SD,SU062,OTHER SD,LEA,All students,Everyone,0,0,300',
        '2026,null,null,VT001,State of Vermont,State,All students,All students,13833,0.2,54668',
      ),
    );
    expect([...r.schools.keys()]).toEqual(['PS001|2026']);
    expect(r.schools.get('PS001|2026')).toEqual({ absent: 20, not_absent: 80, su: 'SU061', name: 'School PS001' });
    expect(r.unions.get('SU061|2026')).toEqual({ absent: 100, not_absent: 400 });
    expect(r.unions.get('SU062|2025')).toEqual({ absent: 0, not_absent: 300 });
    expect(r.unions.size).toBe(2);
    expect(r.years).toEqual([2025, 2026]);
    expect(r.one_sided_rows).toBe(0);
  });

  it('ignores the GroupType spelling and a leading byte-order mark', () => {
    const r = readChronicAbsence('\uFEFF' + csv(school('PS001', '111', '50')).replace('All students,All students', 'All students,Whatever'));
    expect(r.schools.get('PS001|2026')).toMatchObject({ absent: 111, not_absent: 50 });
  });

  it('a row with either count hidden is withheld on both, and is counted in one_sided_rows when only one is hidden', () => {
    // Review Focus 2
    const r = readChronicAbsence(
      [H, '2026,SU061,BARRE SD,PS276,SPAULDING UHS,School,All students,All students,19,0.76,***'].join('\n'),
    );
    expect(r.schools.get('PS276|2026')).toMatchObject({ absent: null, not_absent: null });
    expect(r.one_sided_rows).toBe(1);
  });

  it('withholds both when the absent count is the hidden one, and does not count a fully hidden row as one-sided', () => {
    const r = readChronicAbsence(
      csv(school('PS001', '***', '60'), school('PS002', '***', '***'), '2026,SU061,BARRE SD,SU061,BARRE SD,LEA,All students,All students,30,0.4,***'),
    );
    expect(r.schools.get('PS001|2026')).toMatchObject({ absent: null, not_absent: null });
    expect(r.schools.get('PS002|2026')).toMatchObject({ absent: null, not_absent: null });
    expect(r.unions.get('SU061|2026')).toEqual({ absent: null, not_absent: null });
    expect(r.one_sided_rows).toBe(2);
  });

  it('never works a hidden count back out from the percent', () => {
    const r = readChronicAbsence(csv(school('PS001', '19', '***')));
    expect(r.schools.get('PS001|2026')!.not_absent).toBeNull();
    expect(r.schools.get('PS001|2026')!.absent).toBeNull();
  });

  it.each(['1', '7', '11'])('stops on a published count from 1 to 11 (%s), in either column', (n) => {
    // Review Focus 1
    expect(() => readChronicAbsence(csv(school('PS001', n, '63')))).toThrow(/1 to 11/);
    expect(() => readChronicAbsence(csv(school('PS001', '63', n)))).toThrow(/1 to 11/);
    expect(() =>
      readChronicAbsence(csv('2026,SU001,X,SU001,X,LEA,All students,All students,' + n + ',0.1,63')),
    ).toThrow(/1 to 11/);
  });

  it('accepts 0 and 12', () => {
    const r = readChronicAbsence(csv(school('PS001', '0', '12')));
    expect(r.schools.get('PS001|2026')).toMatchObject({ absent: 0, not_absent: 12 });
  });

  it.each(['<10', 'n/a', '', '**', '*', 'NULL', '12.5', '-3'])('stops on a marker it does not know (%j)', (m) => {
    // Review Focus 1
    expect(() => readChronicAbsence(csv(school('PS001', m, '63')))).toThrow(/count/);
    expect(() => readChronicAbsence(csv(school('PS001', '63', m)))).toThrow(/count/);
  });

  it('does not look at counts on rows for other groups', () => {
    const r = readChronicAbsence(csv(school('PS001', '20', '80'), school('PS001', '<10', '5', 2026, 'Female')));
    expect(r.schools.size).toBe(1);
  });

  it('never reads the percent column', () => {
    const r = readChronicAbsence(
      csv('2026,SU061,BARRE SD,PS001,S,School,All students,All students,20,garbage,80'),
    );
    expect(r.schools.get('PS001|2026')).toMatchObject({ absent: 20, not_absent: 80 });
  });

  it('stops on a second all-students row for the same school and year', () => {
    expect(() => readChronicAbsence(csv(school('PS001', '20', '80'), school('PS001', '20', '80')))).toThrow(/twice|second|duplicate/i);
  });

  it('stops on a second all-students row for the same union and year', () => {
    const u = '2026,SU061,BARRE SD,SU061,BARRE SD,LEA,All students,All students,20,0.2,80';
    expect(() => readChronicAbsence(csv(u, u.replace(',LEA,', ',Authorizing District,')))).toThrow(/twice|second|duplicate/i);
  });

  it('stops on an unknown OrganizationType', () => {
    expect(() =>
      readChronicAbsence(csv('2026,SU061,B,X1,X,Supervisory Union,All students,All students,20,0.2,80')),
    ).toThrow(/OrganizationType/);
  });

  it('stops on a missing column', () => {
    expect(() => readChronicAbsence(H.replace(',NotChronicallyAbsentCount', '') + '\n')).toThrow(/NotChronicallyAbsentCount/);
  });

  it('stops on a bad year or a short row', () => {
    expect(() => readChronicAbsence(csv(school('PS001', '20', '80', 'x' as unknown as number)))).toThrow(/year/i);
    expect(() => readChronicAbsence(csv('2026,SU061,B,PS001'))).toThrow(/column|short/i);
  });

  it('the real file', () => {
    const r = readChronicAbsence(readFileSync(PATHS.vedChronic, 'utf8'));
    expect(r.years).toEqual([2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]);
    const in26 = [...r.schools].filter(([k]) => k.endsWith('|2026'));
    expect(in26).toHaveLength(283);
    expect(in26.filter(([, v]) => v.absent === null)).toHaveLength(68);
    const u26 = [...r.unions].filter(([k]) => k.endsWith('|2026'));
    expect(u26).toHaveLength(52);
    expect(u26.filter(([, v]) => v.absent === null)).toHaveLength(7);
    expect(r.unions.get('SU001|2019')).toEqual({ absent: 160, not_absent: 1351 });
    expect(r.unions.get('SU031|2026')).toEqual({ absent: null, not_absent: null });
    expect(r.one_sided_rows).toBe(6);
  });
});
