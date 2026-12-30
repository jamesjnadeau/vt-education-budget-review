import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { DeflatorRecord, InputEstimate } from '@vt-budget/model';

import { trimDeflator } from '../foundation-data.ts';
import { foundationSetOf, type RawParameterSet } from '../foundation-params.ts';
import { computeModel, parametersFor } from '../model-compute.ts';
import { liveSets } from '../model-tool.ts';
import type { Scenario } from '../share-link.ts';
import { buildDraftWorkbook } from './build.ts';
import { evaluate } from './evaluate.test-support.ts';
import { checkCells, formulaRules, starts, type Start } from './starts.test-support.ts';
import type { Cell, Workbook } from './types.ts';

const GENERATED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'generated');
const read = <T>(name: string): T => JSON.parse(readFileSync(join(GENERATED, name), 'utf8')) as T;

const all = starts();
// The first 11 starts carry no State figures (the State sheet figures are published parts, not formulas).
const plain = all.filter((s) => s.input.stateLoad === null);

const NAME = (n: number): string => (n === 1 ? 'small-school-name' : `small-school-name-${n}`);
const ENROLL = (n: number): string => (n === 1 ? 'small-school-enrollment' : `small-school-enrollment-${n}`);
const SPARSE = 3;

function cellOf(book: Workbook, id: string): Cell {
  for (const row of book.sheets[SPARSE]!.rows) for (const c of row) if (c?.id === id) return c;
  throw new Error(`no cell ${id}`);
}

const sameNumber = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

describe('Sparse areas sheet', () => {
  it('has starts without State figures', () => {
    expect(plain.length).toBe(11);
  });

  for (const start of plain) {
    describe(start.name, () => {
      const book = buildDraftWorkbook(start.input);

      it('is the third sheet, named by step', () => {
        expect(book.sheets[SPARSE]?.name).toBe('4 Sparse areas');
      });

      it('has all ten rows', () => {
        for (let n = 1; n <= 10; n++) {
          expect(cellOf(book, `box.${NAME(n)}`).format).toBe('text');
          expect(cellOf(book, `box.${ENROLL(n)}`).style).toBe('entry');
        }
      });

      it('matches the site unchanged', () => {
        expect(checkCells(start, book)).toEqual([]);
      });

      it.each([35.9, 36, 54.9, 55, 55.1, 99.9, 100, null])('matches the site at density %s', (d) => {
        expect(checkCells(start, book, { 'box.density': d })).toEqual([]);
      });

      it.each([[1], [3], [10]])('matches the site for a school in row %i at each enrollment', (n) => {
        for (const e of [99, 100, 249, 249.5, 250, 0, null]) {
          for (const d of [40, 54.9, 55, 55.1]) {
            expect(
              checkCells(start, book, { [`box.${NAME(n)}`]: 'Some School', [`box.${ENROLL(n)}`]: e, 'box.density': d }),
            ).toEqual([]);
          }
        }
      });

      it('matches the site for rows 1 and 3 with row 2 blank', () => {
        const changes = {
          'box.small-school-name': 'A',
          'box.small-school-enrollment': 80,
          'box.small-school-name-3': 'C',
          'box.small-school-enrollment-3': 150,
          'box.density': 30,
        };
        expect(checkCells(start, book, changes)).toEqual([]);
      });

      it('matches the site for an enrollment with no name, a name of spaces, and the same name twice', () => {
        expect(checkCells(start, book, { 'box.small-school-enrollment-2': 90, 'box.density': 30 })).toEqual([]);
        expect(checkCells(start, book, { 'box.small-school-name-2': '   ', 'box.small-school-enrollment-2': 90, 'box.density': 30 })).toEqual([]);
        expect(
          checkCells(start, book, {
            'box.small-school-name': 'Twin',
            'box.small-school-enrollment': 40,
            'box.small-school-name-2': 'Twin',
            'box.small-school-enrollment-2': 60,
            'box.density': 30,
          }),
        ).toEqual([]);
      });

      it('lets a school be added in row 7 of a workbook downloaded with no schools', () => {
        const changes = { 'box.small-school-name-7': 'Late', 'box.small-school-enrollment-7': 55, 'box.density': 30 };
        expect(checkCells(start, book, changes)).toEqual([]);
        const got = evaluate(book, changes);
        expect(got('school.weight.7')).toBeGreaterThan(0);
        expect(got('school.total')).toBeGreaterThan(0);
        expect(got('school.total')).not.toBe(evaluate(book, { 'box.density': 30 })('school.total'));
      });

      it('gives #N/A, not 0, through the cells that read a blank density', () => {
        const got = evaluate(book, { 'box.density': null });
        expect(got('school.total')).toBe('#N/A');
        expect(got('sparse.weighted_total')).toBe('#N/A');
        expect(got('sparse.pick')).toBe('#N/A');
        expect(got('sparse.weight')).toBe('#N/A');
        expect(got('school.count')).toBe('#N/A');
        expect(checkCells(start, book, { 'box.density': null })).toEqual([]);
      });

      it('gives #N/A through the carried students total when a count is blank', () => {
        const got = evaluate(book, { 'box.prek-1': null });
        expect(got('sparse.weight')).toBe('#N/A');
        expect(got('sparse.weighted_total')).toBe('#N/A');
        expect(checkCells(start, book, { 'box.prek-1': null })).toEqual([]);
      });

      it('stores the value the formulas work out', () => {
        const got = evaluate(book);
        const bad: string[] = [];
        for (const row of book.sheets[SPARSE]!.rows) {
          for (const c of row) {
            if (!c?.id || c.formula === undefined) continue;
            const v = got(c.id);
            const s = c.value ?? null;
            const ok =
              s === null ? v === null || (typeof v === 'string' && v.startsWith('#')) : typeof s === 'number' ? typeof v === 'number' && sameNumber(s, v) : s === v;
            if (!ok) bad.push(`${c.id}: stored ${String(s)}, evaluated ${String(v)}`);
          }
        }
        expect(bad).toEqual([]);
      });

      it('follows the formula rules', () => {
        expect(formulaRules(book)).toEqual([]);
      });
    });
  }

  it('example mode: the ceiling is 50', () => {
    const start = plain.find((s) => s.name === 'example') as Start;
    const book = buildDraftWorkbook(start.input);
    for (const d of [50, 50.1]) {
      const changes = { 'box.small-school-name': 'A', 'box.small-school-enrollment': 80, 'box.density': d };
      expect(checkCells(start, book, changes)).toEqual([]);
    }
    expect(evaluate(book, { 'box.small-school-name': 'A', 'box.small-school-enrollment': 80, 'box.density': 50 })('school.count')).toBe('yes');
    expect(evaluate(book, { 'box.small-school-name': 'A', 'box.small-school-enrollment': 80, 'box.density': 50.1 })('school.count')).toBe('no');
  });

  it('writes names trimmed, a name of spaces blank, and notes for rows', () => {
    const base = plain.find((s) => s.name === 'FY2026') as Start;
    const scenario: Scenario = {
      ...base.input.scenario,
      'small-school-name': '  Hill School ',
      'small-school-name-2': '   ',
      'small-school-name-3': 'No count',
      'small-school-enrollment-2': '50',
      'small-school-enrollment': '80',
    };
    const estimates = new Map<string, InputEstimate>([['small-school-enrollment', { how: 'worked out from the school’s grades' }]]);
    const computed = base.rerun({ ...scenario });
    const input = { ...base.input, scenario, computed, estimates };
    const book = buildDraftWorkbook(input);
    expect(cellOf(book, 'box.small-school-name').value).toBe('Hill School');
    expect(cellOf(book, 'box.small-school-name-2').value ?? null).toBeNull();
    const noteOf = (id: string): string => {
      for (const row of book.sheets[SPARSE]!.rows) if (row.some((c) => c?.id === id)) return String(row[2]?.value ?? '');
      return '';
    };
    expect(noteOf('box.small-school-name-3')).toBe('needs an enrollment to count');
    expect(noteOf('box.small-school-enrollment')).toBe('worked out from the school’s grades');
    expect(noteOf('box.small-school-enrollment-2')).not.toBe('needs an enrollment to count');
  });

  describe('the student-loss floor', () => {
    const raw = read<RawParameterSet[]>('parameters.json');
    const FY2025 = plain.find((s) => s.name === 'FY2025') as Start;
    const sets = liveSets(raw).map((s) =>
      s.fiscal_year === 2025
        ? { ...s, parameters: s.parameters.map((p) => (p.key === 'membership.hold_harmless_applies' ? { ...p, value: true } : p)) }
        : s,
    );
    const mode = { kind: 'live', year: 2025, adjusted: false } as const;
    const parameters = parametersFor(mode, sets);
    const series: DeflatorRecord = trimDeflator(read<DeflatorRecord>('deflator.json'), 2025);
    const estimates = new Map<string, InputEstimate>();
    const scenario: Scenario = { ...FY2025.input.scenario, 'prior-year-membership': '600' };
    const run = (boxes: Scenario) => {
      const computed = computeModel((id) => boxes[id] ?? '', {
        mode,
        parameters,
        foundation: { set: foundationSetOf(raw), series },
        estimates,
        stateLoad: null,
      });
      if (computed === null) throw new Error('no run');
      return computed;
    };
    const start: Start = {
      name: 'FY2025 with the floor on',
      input: { ...FY2025.input, computed: run(scenario), scenario, estimates },
      rerun: (changes) => run({ ...scenario, ...changes }),
    };
    const book = buildDraftWorkbook(start.input);

    it('turns the floor on in the changed copy', () => {
      expect(start.input.computed.floorApplies).toBe(true);
    });

    it('has the floor rows', () => {
      expect(cellOf(book, 'sparse.before_floor').formula).toBeDefined();
      expect(cellOf(book, 'box.prior-year-membership').style).toBe('entry');
      expect(cellOf(book, 'sparse.floor').formula).toContain('law.membership.hold_harmless_floor');
      expect(cellOf(book, 'sparse.weighted_total').formula).toMatch(/^MAX\(/);
    });

    it('matches the site with last year’s count above, below and blank', () => {
      expect(checkCells(start, book)).toEqual([]);
      for (const v of [1, 100, 599, 600, 5000, 100000, 0, null]) {
        expect(checkCells(start, book, { 'box.prior-year-membership': v })).toEqual([]);
      }
      expect(evaluate(book, { 'box.prior-year-membership': null })('sparse.weighted_total')).toBe('#N/A');
      expect(evaluate(book, { 'box.prior-year-membership': 100000 })('sparse.weighted_total')).toBeGreaterThan(
        evaluate(book, { 'box.prior-year-membership': 1 })('sparse.weighted_total') as number,
      );
    });

    it('matches the site with a school and a density change', () => {
      const changes = { 'box.small-school-name': 'A', 'box.small-school-enrollment': 80, 'box.density': 30, 'box.prior-year-membership': 900 };
      expect(checkCells(start, book, changes)).toEqual([]);
    });

    it('stores the value the formulas work out', () => {
      const got = evaluate(book);
      for (const row of book.sheets[SPARSE]!.rows) {
        for (const c of row) {
          if (!c?.id || c.formula === undefined || typeof c.value !== 'number') continue;
          expect(sameNumber(c.value, got(c.id) as number)).toBe(true);
        }
      }
    });

    it('follows the formula rules', () => {
      expect(formulaRules(book)).toEqual([]);
    });
  });

  it('gives sparse.weight 0, not #N/A, at density 100 with a blank grade box', () => {
    const start = plain[0]!;
    expect(checkCells(start, buildDraftWorkbook(start.input), { 'box.density': 100, 'box.prek-1': null })).toEqual([]);
  });

  it('has no year the page can load with the floor on (add prior-year-membership to SHARE_FIELDS, then remove this test)', () => {
    const years = liveSets(read<RawParameterSet[]>('parameters.json'))
      .filter((s) => s.parameters.some((p) => p.key === 'membership.hold_harmless_applies' && p.value === true))
      .map((s) => s.fiscal_year);
    expect(years, 'add prior-year-membership to SHARE_FIELDS, then remove this test').toEqual([]);
  });
});
