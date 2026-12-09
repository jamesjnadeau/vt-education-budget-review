import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
import {
  assertCleanEnrollment,
  KNOWN_COLLECTIONS,
  readFallEnrollment,
} from './enrollment-read.ts';

const HEADER =
  'School Year,Supervisory Union Identifier,Supervisory Union Name,School Identifier,Organization Name,Preschool,Kindergarten Full Time,Kindergarten Part Time,First Grade,Second Grade,Third Grade,Fourth Grade,Fifth Grade,Sixth Grade,Seventh Grade,Eighth Grade,Ninth Grade,Tenth Grade,Eleventh Grade,Twelfth Grade,Adult Without Diploma,Adult With Diploma,Total,Non Preschool Total,Data Collection Name';
const row = (year: number, su: string, id: string, k: number, pre: number, coll = 'DC#06_FALL_ADM_Official') =>
  `${year},${su},SU,${id},School ${id},${pre},${k},0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,${k + pre},${k},${coll}`;
const csv = (...rows: string[]) => [HEADER, ...rows].join('\n');

describe('readFallEnrollment', () => {
  it('counts K-12 only and keeps the union id per school-year', () => {
    const r = readFallEnrollment(csv(row(2026, 'SU001', 'PS001', 10, 5)));
    expect(r.counts.get('PS001')!.get(2026)).toBe(10);
    expect(r.su.get('PS001|2026')).toBe('SU001');
    expect(r.names.get('PS001')).toBe('School PS001');
    expect(r.years).toEqual([2026]);
    expect(() => assertCleanEnrollment(r)).not.toThrow();
  });

  it('keeps the latest name for a school', () => {
    const r = readFallEnrollment(
      csv(row(2026, 'SU001', 'PS001', 10, 0).replace('School PS001', 'New Name'), row(2020, 'SU001', 'PS001', 9, 0)),
    );
    expect(r.names.get('PS001')).toBe('New Name');
  });

  it('an exact duplicate row counts once and is not a conflict', () => {
    const r = readFallEnrollment(csv(row(2016, 'SU001', 'PS001', 10, 0), row(2016, 'SU001', 'PS001', 10, 0)));
    expect(r.counts.get('PS001')!.get(2016)).toBe(10);
    expect(r.conflicting_school_years).toBe(0);
    expect(r.total_mismatches).toBe(0);
    expect(() => assertCleanEnrollment(r)).not.toThrow();
  });

  it('disagreeing rows: the school-year is dropped, counted once, and assertClean throws', () => {
    const r = readFallEnrollment(
      csv(row(2016, 'SU001', 'PS001', 10, 0), row(2016, 'SU001', 'PS001', 11, 0), row(2016, 'SU001', 'PS001', 10, 0)),
    );
    expect(r.conflicting_school_years).toBe(1);
    expect(r.counts.get('PS001')!.has(2016)).toBe(false);
    expect(r.su.has('PS001|2016')).toBe(false);
    expect(r.skipped_rows).toBe(0);
    expect(() => assertCleanEnrollment(r)).toThrow(/1 school-year.*disagree/);
  });

  it('a bad count cell: the row is skipped, counted, and assertClean throws', () => {
    const bad = row(2026, 'SU001', 'PS002', 10, 0).split(',');
    bad[6] = 'abc'; // Kindergarten Full Time
    const r = readFallEnrollment(csv(row(2026, 'SU001', 'PS001', 10, 0), bad.join(',')));
    expect(r.skipped_rows).toBe(1);
    expect(r.counts.get('PS002')).toBeUndefined();
    expect(r.counts.get('PS001')!.get(2026)).toBe(10);
    expect(() => assertCleanEnrollment(r)).toThrow(/1 fall row\(s\) skipped/);
  });

  it('a bad school year or a missing id is skipped too', () => {
    const r = readFallEnrollment(csv(row(2026, 'SU001', '', 10, 0), row(2026, 'SU001', 'PS001', 10, 0).replace('2026', 'x')));
    expect(r.skipped_rows).toBe(2);
  });

  it('a wrong total is counted, and assertClean throws', () => {
    const wrong = row(2026, 'SU001', 'PS001', 10, 5).split(',');
    wrong[22] = '99'; // Total
    const r = readFallEnrollment(csv(wrong.join(',')));
    expect(r.total_mismatches).toBe(1);
    expect(r.skipped_rows).toBe(0);
    expect(() => assertCleanEnrollment(r)).toThrow(/1 fall row\(s\) where the K-12 count does not match/);
  });

  it('adult columns are taken out of the total before comparing', () => {
    const adult = row(2026, 'SU001', 'PS001', 10, 5).split(',');
    adult[20] = '2'; // Adult Without Diploma
    adult[21] = '3'; // Adult With Diploma
    adult[22] = String(10 + 5 + 5);
    expect(readFallEnrollment(csv(adult.join(','))).total_mismatches).toBe(0);
  });

  it('an unknown collection is listed, and assertClean names it', () => {
    const r = readFallEnrollment(csv(row(2026, 'SU001', 'PS001', 10, 0), row(2018, 'SU001', 'PS001', 10, 0, 'New Thing')));
    expect(r.collections).toContain('New Thing');
    expect(r.collections).toEqual([...r.collections].sort());
    expect(r.years).toEqual([2026]); // only fall rows set the years
    expect(() => assertCleanEnrollment(r)).toThrow(/unknown collection "New Thing"/);
  });

  it('a missing column throws', () =>
    expect(() => readFallEnrollment('School Year,School Identifier\n2026,PS001')).toThrow(/column/));

  it('a missing column that only the audit needs throws', () =>
    expect(() => readFallEnrollment(csv(row(2026, 'SU001', 'PS001', 10, 0)).replace('Preschool', 'Pre'))).toThrow(
      /"Preschool" column/,
    ));

  it('the accept-list has the 21 collection names', () => {
    expect(KNOWN_COLLECTIONS).toHaveLength(21);
    expect(new Set(KNOWN_COLLECTIONS).size).toBe(21);
  });

  it('the real file is clean', () => {
    const r = readFallEnrollment(
      readFileSync(
        join(PATHS.intake, 'aoe-enrollment/2026-dashboard/Vermont-Education-Dashboard-Enrollment-2004-2026.csv'),
        'utf8',
      ),
    );
    expect(() => assertCleanEnrollment(r)).not.toThrow();
    expect(r.collections).toHaveLength(21);
    expect(r.years[0]).toBe(2004);
    expect(r.years.at(-1)).toBe(2026);
    expect([...r.counts.values()].filter((y) => y.has(2026))).toHaveLength(285);
    expect([...r.counts.values()].filter((y) => y.has(2020))).toHaveLength(292);
    expect([...r.counts.values()].reduce((t, y) => t + (y.get(2026) ?? 0), 0)).toBe(68199);
  });

  it('stops on an empty file (the parser it calls says so)', () => {
    expect(() => readFallEnrollment('')).toThrow(/empty/);
  });
});
