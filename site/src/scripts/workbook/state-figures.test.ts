import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { DeflatorRecord, InputEstimate } from '@vt-budget/model';

import type { Mode } from '../adjusted-mode.ts';
import type { AoeCountsData } from '../aoe-count-plans.ts';
import type { CombinerData } from '../combiner-view.ts';
import { trimDeflator } from '../foundation-data.ts';
import { foundationSetOf, type RawParameterSet } from '../foundation-params.ts';
import { computeModel, parametersFor, type ModelComputed } from '../model-compute.ts';
import { liveSets, type ResolvedAdmData } from '../model-tool.ts';
import type { Scenario } from '../share-link.ts';
import { districtLoadValues, STATE_PART_BOXES, stateLoadFor, type DistrictLoadData } from '../state-parts.ts';
import { buildDraftWorkbook } from './build.ts';
import { evaluate } from './evaluate.test-support.ts';
import { checkCells, starts, type Start } from './starts.test-support.ts';
import type { Workbook } from './types.ts';

const stateStarts = starts().filter((s) => s.input.stateLoad !== null);

const idsOf = (book: Workbook): Set<string> => new Set(book.sheets.flatMap((s) => s.rows.flatMap((r) => r.map((c) => c?.id ?? ''))));
const startNamed = (name: string): Start => {
  const s = stateStarts.find((x) => x.name === name);
  if (s === undefined) throw new Error(`no start ${name}`);
  return s;
};

describe('State figures', () => {
  it('has six State starts', () => {
    expect(stateStarts.length).toBe(6);
  });

  for (const start of stateStarts) {
    describe(start.name, () => {
      const book = buildDraftWorkbook(start.input);
      const ids = idsOf(book);

      it('matches the site unchanged', () => {
        expect(checkCells(start, book)).toEqual([]);
      });

      const sold = (box: string): number => {
        const t = (start.input.scenario[box] ?? '').trim();
        return t === '' ? 0 : Number(t);
      };
      const named = (box: string): boolean => box.startsWith('small-school-name');

      for (const box of STATE_PART_BOXES) {
        it(`matches the site with ${box} blank, 0 and changed`, () => {
          if (!ids.has(`box.${box}`)) return;
          const tries: Array<string | number | null> = named(box) ? [null, 'Some School'] : [null, 0, sold(box) + 7];
          for (const v of tries) {
            expect(checkCells(start, book, { [`box.${box}`]: v })).toEqual([]);
          }
        });
      }

      it('has the As loaded and Changed? cells on the State boxes', () => {
        for (const box of STATE_PART_BOXES) {
          if (named(box) || box.startsWith('small-school')) continue;
          if (!ids.has(`box.${box}`)) continue;
          expect(ids.has(`changed.${box}`), `changed.${box}`).toBe(true);
          expect(ids.has(`loaded.${box}`), `loaded.${box}`).toBe(box !== 'state-placed');
        }
        expect(ids.has('changed.counts')).toBe(true);
        expect(ids.has('changed.schools')).toBe(true);
      });

      it('matches the site with density and a grade box both changed', () => {
        expect(checkCells(start, book, { 'box.density': 20, 'box.g68-2': 90 })).toEqual([]);
        expect(checkCells(start, book, { 'box.density': null, 'box.k5-1': 0 })).toEqual([]);
      });

      it('matches the site with density and a school both changed', () => {
        for (const d of [20, 60, 120]) {
          expect(
            checkCells(start, book, { 'box.density': d, 'box.small-school-name': 'A', 'box.small-school-enrollment': 80 }),
          ).toEqual([]);
        }
      });

      it('matches the site with low-income and a grade box both changed', () => {
        expect(checkCells(start, book, { 'box.econ': 11, 'box.prek-1': 5 })).toEqual([]);
        expect(checkCells(start, book, { 'box.econ': null, 'box.g912-2': 0 })).toEqual([]);
      });

      it('matches the site with a name alone or an enrollment alone', () => {
        expect(checkCells(start, book, { 'box.small-school-name': 'A' })).toEqual([]);
        expect(checkCells(start, book, { 'box.small-school-enrollment': 80 })).toEqual([]);
        expect(checkCells(start, book, { 'box.small-school-name-4': 'D', 'box.small-school-enrollment-4': 120 })).toEqual([]);
      });
    });
  }

  describe('named cases', () => {
    const brighton = startNamed('FY2026 State town/brighton');
    const brightonBook = buildDraftWorkbook(brighton.input);
    const milton = startNamed('FY2026 State town/milton');
    const miltonBook = buildDraftWorkbook(milton.input);

    it('0 typed into a grade box that loaded blank switches the counts to the worked values', () => {
      const changes = { 'box.prek-1': 0 };
      const got = evaluate(brightonBook, changes);
      expect(got('changed.prek-1')).toBe('yes');
      expect(got('changed.counts')).toBe('yes');
      expect(evaluate(brightonBook)('changed.counts')).toBe('no');
      // The other seven boxes are blank, so the worked values (and the total) are #N/A, as on the site.
      expect(String(got('students.total'))).toBe('#N/A');
      expect(checkCells(brighton, brightonBook, changes)).toEqual([]);
      const filled = { ...changes, 'box.k5-1': 70, 'box.g68-1': 38, 'box.g912-1': 0, 'box.prek-2': 12, 'box.k5-2': 74, 'box.g68-2': 40, 'box.g912-2': 0 };
      const all = evaluate(brightonBook, filled);
      expect(all('students.band.k5')).toBe(72);
      expect(checkCells(brighton, brightonBook, filled)).toEqual([]);
    });

    it('clearing a loaded 0 for English learners gives #N/A', () => {
      const changes = { 'box.el': null };
      const got = evaluate(brightonBook, changes);
      expect(got('changed.el')).toBe('yes');
      expect(String(got('weights.english'))).toBe('#N/A');
      expect(String(got('sparse.weighted_total'))).toBe('#N/A');
      expect(checkCells(brighton, brightonBook, changes)).toEqual([]);
    });

    it('typing the loaded number back returns to the State’s amount', () => {
      const away = evaluate(miltonBook, { 'box.econ': 500 });
      expect(away('changed.econ')).toBe('yes');
      expect(away('weights.poverty')).not.toBe(evaluate(miltonBook)('weights.poverty'));
      const back = evaluate(miltonBook, { 'box.econ': 622.31 });
      expect(back('changed.econ')).toBe('no');
      expect(back('weights.poverty')).toBe(640.98);
      expect(checkCells(milton, miltonBook, { 'box.econ': 622.31 })).toEqual([]);
    });

    it('one school listed replaces the State’s whole small-school amount', () => {
      const kingdom = startNamed('FY2026 State ud/kingdom-east-64');
      const book = buildDraftWorkbook(kingdom.input);
      expect(evaluate(book)('school.total')).toBe(59.91);
      const changes = { 'box.small-school-name': 'A', 'box.small-school-enrollment': 80 };
      const got = evaluate(book, changes);
      expect(got('changed.schools')).toBe('yes');
      expect(got('school.total')).not.toBe(59.91);
      expect(got('school.total')).toBe(got('worked.school.total'));
      expect(checkCells(kingdom, book, changes)).toEqual([]);
    });

    it('state-placed 0 is no change; a number is', () => {
      expect(evaluate(miltonBook, { 'box.state-placed': 0 })('changed.state-placed')).toBe('no');
      expect(evaluate(miltonBook, { 'box.state-placed': 3 })('changed.state-placed')).toBe('yes');
      expect(evaluate(miltonBook)('changed.state-placed')).toBe('no');
    });
  });

  describe('every district the State has figures for', () => {
    const GENERATED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'generated');
    const read = <T>(name: string): T => JSON.parse(readFileSync(join(GENERATED, name), 'utf8')) as T;

    it(
      'matches sparse.weighted_total, plain and adjusted, unchanged',
      () => {
        const raw = read<RawParameterSet[]>('parameters.json');
        const sets = liveSets(raw);
        const foundationSet = foundationSetOf(raw);
        const series: DeflatorRecord = trimDeflator(read<DeflatorRecord>('deflator.json'), 2025);
        const data: DistrictLoadData = {
          combiner: read<CombinerData>('combiner.json'),
          resolved: read<ResolvedAdmData>('resolved-adm.json'),
          aoeCounts: read<AoeCountsData>('aoe-counts.json'),
          sets,
        };
        const template = stateStarts[0]!.input;
        let runs = 0;
        for (const entity of Object.keys(data.combiner.districts).sort()) {
          for (const adjusted of [false, true]) {
            const mode: Mode = { kind: 'live', year: 2026, adjusted };
            const stateLoad = stateLoadFor(entity, mode, data, new Set());
            if (stateLoad === null) continue;
            const values = districtLoadValues(entity, mode, data) ?? {};
            const scenario: Scenario = {
              spending: '12000000',
              cla: '0.85',
              'statewide-avg': '14000',
              'act84-decrease': '0.05',
              'fy2025-spending': '11000000',
              'foundation-rate': '1',
              'foundation-yield': '9000',
              ...Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '')),
            };
            const estimates = new Map<string, InputEstimate>();
            const computed: ModelComputed | null = computeModel((id) => scenario[id] ?? '', {
              mode,
              parameters: parametersFor(mode, sets),
              foundation: { set: foundationSet, series },
              estimates,
              stateLoad,
            });
            if (computed === null) throw new Error(`${entity}: no run`);
            const input = {
              ...template,
              mode,
              computed,
              scenario,
              estimates,
              filled: new Set(Object.keys(scenario)),
              stateLoad,
              districtName: entity,
              includeCompare: false,
            };
            const book = buildDraftWorkbook(input);
            const got = evaluate(book)('sparse.weighted_total');
            const start: Start = { name: entity, input, rerun: () => computed };
            const bad = checkCells(start, book).filter((m) => m.id === 'sparse.weighted_total');
            expect(bad, `${entity} ${adjusted ? 'adjusted' : 'plain'}`).toEqual([]);
            expect(typeof got === 'number' && Number.isFinite(got), `${entity} ${adjusted}`).toBe(true);
            runs += 1;
          }
        }
        expect(runs).toBe(244);
      },
      120_000,
    );
  });
});
