import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
import { EXTRACT_HEADER, extractRows, toCsvText } from './assessment-extract.ts';

const H2026 = ['SchoolYear', 'School Identifier', 'Organization Name', 'Test Name', 'Indicator Label', 'Assessment Group', 'Assessment Label', 'School Value', 'Supervisory Union Value', 'State Value'];
const HXLSX = ['SchoolYear', 'SchoolIdentifier', 'OrgName', 'TestName', 'IndicatorLabel', 'AssessLabel', 'SchoolValue', 'SupervisoryUnionValue'];
const H2025 = ['SchoolYear', 'SchoolIdentifier', 'OrgName', 'TestName', 'IndicatorLabel', 'AssessLabel', 'Value_W', 'Value_W_SUSD'];
const PROF = 'Total Proficient and Above';
const TESTED = 'Number of Students Tested';

const r2026 = (id: string, name: string, test: string, ind: string, label: string, sv: string, uv: string) =>
  ['2026', id, name, test, ind, 'grp', label, sv, uv, '0.5'];
const rXlsx = (id: string, name: string, test: string, ind: string, label: string, sv: string | number | null, uv: string | number | null) =>
  [2024, id, name, test, ind, label, sv, uv];

describe('extractRows', () => {
  it('accepts each of the three layouts and writes the same seven columns', () => {
    const a = extractRows([H2026, r2026('PS001', 'A School', 'Math Grade 03', PROF, 'All Students', '0.4', '0.5')]);
    const b = extractRows([HXLSX, ['2024', 'PS001', 'A School', 'Math Grade 03', PROF, 'All Students', '0.4', '0.5']]);
    const c = extractRows([H2025, ['2025', 'PS001', 'A School', 'Math Grade 03', PROF, 'All Students', '0.4', '0.5']]);
    for (const out of [a, b, c]) {
      expect(out[0]).toEqual([...EXTRACT_HEADER]);
      expect(out).toHaveLength(2);
      expect(out[1]!.slice(1)).toEqual(['PS001', 'A School', 'Math Grade 03', PROF, '0.4', '0.5']);
    }
    expect(a[1]![0]).toBe('2026');
    expect(b[1]![0]).toBe('2024');
    expect(c[1]![0]).toBe('2025');
  });

  it('stops on an unknown header and prints it', () => {
    expect(() => extractRows([['SY', 'ORG_ID', 'Test_Name'], ['2027', 'PS001', 'Math Grade 03']])).toThrow(/SY, ORG_ID, Test_Name/);
  });

  it('stops on an empty file', () => {
    expect(() => extractRows([])).toThrow(/empty/i);
  });

  it('keeps only all-students English and math rows for the two indicators, and only PS/PI ids (not VT001, SU…, or "null")', () => {
    const out = extractRows([
      H2026,
      r2026('PS001', 'Keep ELA', 'English Language Arts Grade 03', PROF, 'All Students', '0.4', '0.5'),
      r2026('PI002', 'Keep Math', 'Math Grade 04', TESTED, 'All Students', '25', '300'),
      r2026('PS003', 'Other group', 'Math Grade 04', TESTED, 'English Learners', '25', '300'),
      r2026('PS004', 'Science', 'Science Grade 05', TESTED, 'All Students', '25', '300'),
      r2026('PS005', 'Other indicator', 'Math Grade 04', 'Average Score', 'All Students', '25', '300'),
      r2026('VT001', 'State', 'Math Grade 04', TESTED, 'All Students', '25', '300'),
      r2026('SU061', 'Union', 'Math Grade 04', TESTED, 'All Students', '25', '300'),
      r2026('null', 'Null id', 'Math Grade 04', TESTED, 'All Students', '25', '300'),
      r2026('PS6x', 'Bad id', 'Math Grade 04', TESTED, 'All Students', '25', '300'),
      r2026('PS007', 'Math no space', 'MathGrade 04', TESTED, 'All Students', '25', '300'),
    ]);
    expect(out.slice(1).map((r) => r[1])).toEqual(['PI002', 'PS001']);
  });

  it('copies *** and numbers as text and sorts by school, test, indicator', () => {
    const out = extractRows([
      HXLSX,
      rXlsx('PS002', 'B', 'Math Grade 03', TESTED, 'All Students', 12, 340),
      rXlsx('PS001', 'A', 'Math Grade 04', TESTED, 'All Students', '***', '***'),
      rXlsx('PS001', 'A', 'Math Grade 03', TESTED, 'All Students', 0.3333333333333333, 0.5),
      rXlsx('PS001', 'A', 'Math Grade 03', PROF, 'All Students', 0.25, null),
    ]);
    expect(out.slice(1)).toEqual([
      ['2024', 'PS001', 'A', 'Math Grade 03', TESTED, '0.3333333333333333', '0.5'],
      ['2024', 'PS001', 'A', 'Math Grade 03', PROF, '0.25', ''],
      ['2024', 'PS001', 'A', 'Math Grade 04', TESTED, '***', '***'],
      ['2024', 'PS002', 'B', 'Math Grade 03', TESTED, '12', '340'],
    ]);
  });

  it('returns rows that join to a CSV with a quoted school name that holds a comma', () => {
    const out = extractRows([H2026, r2026('PS001', 'Smith, Jones School', 'Math Grade 03', PROF, 'All Students', '0.4', '0.5')]);
    expect(out[1]![2]).toBe('Smith, Jones School');
    expect(toCsvText([['a', 'b,c', 'say "hi"', '***', '']])).toBe('a,"b,c","say ""hi""",***,\n');
    expect(toCsvText(out).split('\n')[1]).toBe('2026,PS001,"Smith, Jones School",Math Grade 03,Total Proficient and Above,0.4,0.5');
  });
});

describe('the committed extracts', () => {
  const dir = join(PATHS.warehouse, 'aoe-assessment');
  const PINNED: Record<number, { bytes: number; sha256: string; rows: number; schools: number }> = {
    2026: { bytes: 98264493, sha256: '263406663117134162324e7007968cef6472facce3e7687589147fe6abfbd60c', rows: 4084, schools: 276 },
    2024: { bytes: 20280442, sha256: '57ba53f7d7b8b790aac6ebecf643841526e8e4728bd6e79033a520b71b6f82da', rows: 4284, schools: 284 },
  };

  it('match sources.json', () => {
  const sources = JSON.parse(readFileSync(join(dir, 'sources.json'), 'utf8')) as {
    schema_version: string;
    files: { file_year: number; download: { bytes: number; sha256: string }; extract: { file: string; rows: number; sha256: string } }[];
  };
    expect(sources.schema_version).toBe('1.0');
    expect(sources.files.map((f) => f.file_year)).toEqual([2024, 2026]);
    for (const f of sources.files) {
      const path = join(dir, f.extract.file);
      expect(existsSync(path)).toBe(true);
      const buf = readFileSync(path);
      expect(createHash('sha256').update(buf).digest('hex')).toBe(f.extract.sha256);
      const lines = buf.toString('utf8').split('\n').filter((l) => l !== '');
      expect(lines.length - 1).toBe(f.extract.rows);
      expect(f.extract.rows).toBe(PINNED[f.file_year]!.rows);
      const schools = new Set(lines.slice(1).map((l) => l.split(',')[1]));
      expect(schools.size).toBe(PINNED[f.file_year]!.schools);
      expect(f.download.bytes).toBe(PINNED[f.file_year]!.bytes);
      expect(f.download.sha256).toBe(PINNED[f.file_year]!.sha256);
    }
  });
});
