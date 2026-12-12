import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PATHS } from '../paths.ts';
import { countBounds, readAssessmentExtract } from './assessment-read.ts';

const read = (name: string) => readFileSync(join(PATHS.assessmentDir, name), 'utf8');
const H = 'school_year,school_id,school_name,test,indicator,school_value,union_value';
const T = 'Number of Students Tested';
const P = 'Total Proficient and Above';
const csv = (...rows: string[]) => [H, ...rows].join('\n');
/** The two rows (tested, proficient) of one test: [schoolTested, schoolPct, unionTested, unionPct]. */
const pair = (year: string, id: string, test: string, [st, sp, ut, up]: string[]) => [
  `${year},${id},School ${id},${test},${T},${st},${ut}`,
  `${year},${id},School ${id},${test},${P},${sp},${up}`,
];
const M3 = 'Math Grade 03';

describe('countBounds', () => {
  it('exact mode', () => {
    expect(countBounds('0.366666666666667', 150, 'exact')).toEqual({ low: 55, high: 55 });
    expect(countBounds('0.5', 250, 'exact')).toEqual({ low: 125, high: 125 });
    expect(countBounds('0.5', 7, 'exact')).toBeNull();
  });
  it('two_places mode: every count that cuts off or rounds to the percent', () => {
    expect(countBounds('0.37', 29, 'two_places')).toEqual({ low: 11, high: 11 });
    expect(countBounds('0.4', 1235, 'two_places')).toEqual({ low: 488, high: 506 });
    expect(countBounds('0.37', 200, 'two_places')).toEqual({ low: 73, high: 75 });
  });
});

describe('readAssessmentExtract', () => {
  it('reads school and union counts, subject from the test name', () => {
    const r = readAssessmentExtract(
      csv(...pair('2026', 'PS001', M3, ['20.0', '0.5', '40.0', '0.25']), ...pair('2026', 'PS001', 'English Language Arts Grade 04', ['10', '0.3', '10', '0.3'])),
    );
    expect(r.file_year).toBe(2026);
    expect(r.exact).toBe(true);
    expect(r.school_figures_usable).toBe(true);
    expect([...r.schools.keys()].sort()).toEqual(['ela|PS001', 'math|PS001']);
    const m = r.schools.get('math|PS001')!;
    expect(m.name).toBe('School PS001');
    expect(m.grades.get(M3)).toEqual({ low: 10, high: 10, tested: 20 });
    expect(m.union_grades.get(M3)).toEqual({ low: 10, high: 10, tested: 40 });
  });

  it('a grade with a hidden percent or a hidden number tested is withheld on all three fields', () => {
    const r = readAssessmentExtract(
      csv(
        ...pair('2026', 'PS001', M3, ['20', '***', '40', '0.25']), // hidden percent
        ...pair('2026', 'PS002', M3, ['***', '0.5', '40', '0.25']), // hidden tested
        ...pair('2026', 'PS003', M3, ['20', '0.5', '***', '***']), // union hidden, school published
      ),
    );
    const none = { low: null, high: null, tested: null };
    expect(r.schools.get('math|PS001')!.grades.get(M3)).toEqual(none);
    expect(r.schools.get('math|PS001')!.union_grades.get(M3)).toEqual({ low: 10, high: 10, tested: 40 });
    expect(r.schools.get('math|PS002')!.grades.get(M3)).toEqual(none);
    expect(r.schools.get('math|PS003')!.grades.get(M3)).toEqual({ low: 10, high: 10, tested: 20 });
    expect(r.schools.get('math|PS003')!.union_grades.get(M3)).toEqual(none);
    expect(r.school_figures_usable).toBe(true);
  });

  it('a union figure that matches no whole count stops the read, naming the school and test', () => {
    const text = csv(...pair('2026', 'PS001', M3, ['20', '0.5', '7', '0.5']));
    expect(() => readAssessmentExtract(text)).toThrow(/School PS001.*Math Grade 03.*0\.5.*7/);
  });

  it('a school figure that matches no whole count marks school figures unusable and does not stop', () => {
    // 0.5 x 7 is no whole number; the rest of the file is exact, so the file stays in exact mode.
    const r = readAssessmentExtract(csv(...pair('2026', 'PS001', M3, ['7', '0.5', '40', '0.25'])));
    expect(r.exact).toBe(false); // the odd school figure also breaks the whole-file test
    expect(r.school_figures_usable).toBe(false);
    expect(r.schools.get('math|PS001')!.grades.get(M3)).toEqual({ low: null, high: null, tested: 7 });
  });

  it('chooses the mode for the whole file: two places when any figure is not a whole count, even if others look whole', () => {
    const r = readAssessmentExtract(
      csv(
        ...pair('2024', 'PS001', M3, ['29', '0.37', '29', '0.37']), // 11/29 cut off
        ...pair('2024', 'PS002', M3, ['10', '0.5', '20', '0.5']), // whole by chance
      ),
    );
    expect(r.exact).toBe(false);
    expect(r.school_figures_usable).toBe(true);
    expect(r.schools.get('math|PS001')!.grades.get(M3)).toEqual({ low: 11, high: 11, tested: 29 });
    expect(r.schools.get('math|PS002')!.grades.get(M3)).toEqual({ low: 5, high: 5, tested: 10 });
    expect(r.schools.get('math|PS002')!.union_grades.get(M3)).toEqual({ low: 10, high: 10, tested: 20 });
  });

  it('mode is chosen for the whole file: one two_places-only figure makes 0.5 of 250 is 124 to 127 (cut off: 125-127; rounded: 124-126)', () => {
    const r = readAssessmentExtract(
      csv(
        ...pair('2024', 'PS001', M3, ['29', '0.37', '29', '0.37']), // not a whole count: the file is two_places
        ...pair('2024', 'PS002', M3, ['250', '0.5', '250', '0.5']),
      ),
    );
    expect(r.exact).toBe(false);
    expect(r.schools.get('math|PS002')!.grades.get(M3)).toEqual({ low: 124, high: 127, tested: 250 });
    expect(r.schools.get('math|PS002')!.union_grades.get(M3)).toEqual({ low: 124, high: 127, tested: 250 });
  });
  it('mode is chosen for the whole file: a union figure that is only valid in two_places has the same effect', () => {
    const r = readAssessmentExtract(
      csv(
        ...pair('2024', 'PS001', M3, ['250', '0.5', '29', '0.37']), // union 0.37 of 29 is not whole
        ...pair('2024', 'PS002', 'Math Grade 04', ['250', '0.5', '250', '0.5']),
      ),
    );
    expect(r.exact).toBe(false);
    expect(r.schools.get('math|PS002')!.grades.get('Math Grade 04')).toEqual({ low: 124, high: 127, tested: 250 });
  });
  it('mirror: when every figure is a whole count the file is exact and 0.5 of 250 is 125', () => {
    const r = readAssessmentExtract(
      csv(
        ...pair('2024', 'PS001', M3, ['150', '0.366666666666667', '150', '0.366666666666667']),
        ...pair('2024', 'PS002', M3, ['250', '0.5', '250', '0.5']),
      ),
    );
    expect(r.exact).toBe(true);
    expect(r.schools.get('math|PS002')!.grades.get(M3)).toEqual({ low: 125, high: 125, tested: 250 });
    expect(r.schools.get('math|PS001')!.grades.get(M3)).toEqual({ low: 55, high: 55, tested: 150 });
  });
  it('tested 0 with percent 0 reads as a published 0 of 0 (low 0, high 0, tested 0), in either mode', () => {
    const zero = pair('2026', 'PS001', M3, ['0', '0', '0', '0']);
    const a = readAssessmentExtract(csv(...zero));
    expect(a.exact).toBe(true);
    expect(a.schools.get('math|PS001')!.grades.get(M3)).toEqual({ low: 0, high: 0, tested: 0 });
    const b = readAssessmentExtract(csv(...zero.map((l) => l.replace('2026', '2024')), ...pair('2024', 'PS002', M3, ['29', '0.37', '29', '0.37'])));
    expect(b.exact).toBe(false);
    expect(b.schools.get('math|PS001')!.grades.get(M3)).toEqual({ low: 0, high: 0, tested: 0 });
    expect(b.school_figures_usable).toBe(true);
    // A nonzero percent of nobody: two_places finds no count; exact mode cannot tell (percent x 0 is 0), so it reads 0 of 0.
    const c = readAssessmentExtract(csv(...pair('2024', 'PS001', M3, ['0', '0.5', '40', '0.25']), ...pair('2024', 'PS002', M3, ['29', '0.37', '29', '0.37'])));
    expect(c.school_figures_usable).toBe(false);
    expect(readAssessmentExtract(csv(...pair('2026', 'PS001', M3, ['0', '0.5', '40', '0.25']))).schools.get('math|PS001')!.grades.get(M3)).toEqual({ low: 0, high: 0, tested: 0 });
  });
  it('stops on two school years in one file, and on text that is neither a number nor ***', () => {
    expect(() => readAssessmentExtract(csv(...pair('2026', 'PS001', M3, ['20', '0.5', '20', '0.5']), ...pair('2024', 'PS002', M3, ['20', '0.5', '20', '0.5'])))).toThrow(/exactly one school year/);
    expect(() => readAssessmentExtract(csv(...pair('2026', 'PS001', M3, ['20', 'n/a', '20', '0.5'])))).toThrow(/neither a number nor \*\*\*/);
    expect(() => readAssessmentExtract(csv(...pair('2026', 'PS001', M3, ['<10', '0.5', '20', '0.5'])))).toThrow(/neither a number nor \*\*\*/);
  });

  it('stops on a wrong header, an unknown test or indicator, and a missing row', () => {
    expect(() => readAssessmentExtract('a,b\n1,2')).toThrow(/header/);
    expect(() => readAssessmentExtract(csv('2026,PS001,S,Science Grade 05,' + T + ',1,1'))).toThrow(/Science/);
    expect(() => readAssessmentExtract(csv('2026,PS001,S,' + M3 + ',Something,1,1'))).toThrow(/indicator/);
    expect(() => readAssessmentExtract(csv(`2026,PS001,S,${M3},${T},20,20`))).toThrow(/lacks/);
  });

  it('the 2026 extract', () => {
    const r = readAssessmentExtract(read('2026-all-students-ela-math.csv'));
    expect(r.file_year).toBe(2026);
    expect(r.exact).toBe(true);
    expect(r.school_figures_usable).toBe(true);
    expect(new Set([...r.schools.keys()].map((k) => k.split('|')[1]))).toHaveLength(276);
  });
  it('the 2024 extract', () => {
    const r = readAssessmentExtract(read('2024-all-students-ela-math.csv'));
    expect(r.file_year).toBe(2024);
    expect(r.exact).toBe(false);
    // Corrected 2026-12-09: the plan pinned false, but all 1,300 school percents match a whole count.
    expect(r.school_figures_usable).toBe(true);
    expect(new Set([...r.schools.keys()].map((k) => k.split('|')[1]))).toHaveLength(284);
  });
});
