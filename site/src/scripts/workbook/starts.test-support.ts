/**
 * Test only: the starting what-ifs the workbook tests run from. Each is a real `computeModel` run on boxes a reader
 * could have, with the real generated data read from disk (never imported, so the files may be absent in a clean tree).
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { DeflatorRecord, InputEstimate } from '@vt-budget/model';

import type { Mode } from '../adjusted-mode.ts';
import type { AoeCountsData } from '../aoe-count-plans.ts';
import type { CombinerData } from '../combiner-view.ts';
import { trimDeflator } from '../foundation-data.ts';
import { foundationSetOf, type RawParameterSet } from '../foundation-params.ts';
import { computeModel, parametersFor, type ModelComputed } from '../model-compute.ts';
import { liveSets, type ResolvedAdmData } from '../model-tool.ts';
import type { Scenario } from '../share-link.ts';
import type { ProjectionOffer } from '../student-projection.ts';
import { districtLoadValues, STATE_PART_BOXES, stateLoadFor, type DistrictLoadData, type StateLoad } from '../state-parts.ts';
import type { WorkbookInput } from './types.ts';
import { evaluate } from './evaluate.test-support.ts';
import { nodeIndex } from './nodes.ts';
import { resolveRefs } from './refs.ts';
import type { Workbook } from './types.ts';

export interface Start {
  readonly name: string;
  readonly input: WorkbookInput;
  rerun(changes: Record<string, string>): ModelComputed;
}

const GENERATED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'generated');
const read = <T>(name: string): T => JSON.parse(readFileSync(join(GENERATED, name), 'utf8')) as T;

/** The boxes a reader types on a typed start; the older-year counts only where the adjusted option reads them. */
function typedBoxes(adjusted: boolean): Scenario {
  return {
    'prek-1': '40',
    'k5-1': '200',
    'g68-1': '100',
    'g912-1': '120',
    'prek-2': '42',
    'k5-2': '205',
    'g68-2': '98',
    'g912-2': '124',
    'state-placed': '2',
    econ: '120',
    el: '10',
    ...(adjusted ? { 'econ-prior': '115', 'el-prior': '8' } : {}),
    density: '40',
    spending: '12000000',
    cla: '0.85',
    'statewide-avg': '14000',
    'act84-decrease': '0.05',
    'fy2025-spending': '11000000',
    'foundation-rate': '1',
    'foundation-yield': '9000',
  };
}

type Offer = Extract<ProjectionOffer, { ok: true }>;

/** A projection that scales every foundation year's students by one factor. */
function offerOf(factor: number): Offer {
  const years = { 2030: factor, 2031: factor, 2032: factor, 2033: factor, 2034: factor } as unknown as Offer['factor'];
  return { ok: true, base: 1000, factor: years, low: years, high: years };
}

export function starts(): Start[] {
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

  const make = (
    name: string,
    mode: Mode,
    options: { entity?: string; projection?: Offer } = {},
  ): Start => {
    const adjusted = mode.kind === 'live' && mode.adjusted;
    const typed = typedBoxes(adjusted);
    const scenario: Scenario = { ...typed };
    let stateLoad: StateLoad | null = null;
    if (options.entity !== undefined) {
      const values = districtLoadValues(options.entity, mode, data);
      if (values === null) throw new Error(`${name}: ${options.entity} has no State figures`);
      stateLoad = stateLoadFor(options.entity, mode, data, new Set());
      if (stateLoad === null) throw new Error(`${name}: ${options.entity} has no State load`);
      for (const id of Object.keys(scenario)) {
        // The load decides the count's boxes; a blank outside them takes the typed figure.
        if (STATE_PART_BOXES.includes(id)) delete scenario[id];
        else if ((values[id] ?? '') !== '') scenario[id] = values[id] as string;
      }
      for (const id of STATE_PART_BOXES) if (values[id] !== undefined) scenario[id] = values[id];
    }
    const parameters = parametersFor(mode, sets);
    const estimates = new Map<string, InputEstimate>();
    const run = (boxes: Scenario): ModelComputed => {
      const computed = computeModel((id) => boxes[id] ?? '', {
        mode,
        parameters,
        foundation: { set: foundationSet, series },
        estimates,
        stateLoad,
        ...(options.projection === undefined ? {} : { projection: options.projection }),
      });
      if (computed === null) throw new Error(`${name}: no parameter file for the mode`);
      return computed;
    };
    const computed = run(scenario);
    const set = mode.kind === 'live' ? sets.find((s) => s.fiscal_year === mode.year) : undefined;
    return {
      name,
      input: {
        page: 'funding_taxes',
        mode,
        computed,
        scenario,
        estimates,
        filled: new Set(Object.keys(scenario).filter((id) => scenario[id] !== '')),
        stateLoad,
        districtName: options.entity ?? null,
        yearStatus: mode.kind === 'live' ? `FY${mode.year} (${set?.status ?? 'no file'})` : 'Example numbers',
        link: '',
        madeOn: '2026-12-29',
        includeCompare: computed.result.compare !== null,
      },
      rerun: (changes) => run({ ...scenario, ...changes }),
    };
  };

  const live = (year: number, adjusted = false): Mode => ({ kind: 'live', year, adjusted });
  const out: Start[] = [
    make('example', { kind: 'example' }),
    make('FY2025', live(2025)),
    make('FY2026', live(2026)),
    make('FY2026 adjusted', live(2026, true)),
    make('FY2027', live(2027)),
    make('FY2028', live(2028)),
  ];
  for (const factor of [0.98, 0.97, 0.96, 0.95, 0.94]) {
    out.push(make(`FY2027 projected ${factor}`, live(2027), { projection: offerOf(factor) }));
  }
  for (const entity of STATE_DISTRICTS) out.push(make(`FY2026 State ${entity}`, live(2026), { entity }));
  for (const entity of STATE_DISTRICTS) out.push(make(`FY2026 State adjusted ${entity}`, live(2026, true), { entity }));
  return out;
}

/** The districts the State starts load. */
const STATE_DISTRICTS = ['town/milton', 'town/brighton', 'ud/kingdom-east-64'];

const sameNumber = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * Runs the book's formulas with `changes` (cell id to new value; null blanks it) and the site's own engine on the
 * same boxes, and returns every cell whose number differs. `box.x` ids are the form's box `x`.
 */
export function checkCells(
  start: Start,
  book: Workbook,
  changes: Record<string, string | number | null> = {},
): Array<{ id: string; site: number | string | null; workbook: number | string | null }> {
  const evaluated = evaluate(book, changes);
  const boxes: Record<string, string> = {};
  for (const [id, v] of Object.entries(changes)) {
    boxes[id.startsWith('box.') ? id.slice(4) : id] = v === null ? '' : String(v);
  }
  const index = nodeIndex(start.rerun(boxes));
  const mismatches: Array<{ id: string; site: number | string | null; workbook: number | string | null }> = [];
  for (const sheet of book.sheets) {
    for (const row of sheet.rows) {
      for (const cell of row) {
        if (!cell?.nodes || cell.nodes.length === 0 || cell.id === undefined) continue;
        const name = cell.nodes.find((n) => index.has(n));
        if (name === undefined) continue;
        const site = (index.get(name) as { value: number | null }).value;
        const got = evaluated(cell.id);
        const gotValue = typeof got === 'boolean' ? String(got) : got;
        const ok =
          site === null
            ? gotValue === null || gotValue === '' || (typeof gotValue === 'string' && gotValue.startsWith('#'))
            : typeof gotValue === 'number' && sameNumber(site, gotValue);
        if (!ok) mismatches.push({ id: cell.id, site, workbook: gotValue });
      }
    }
  }
  return mismatches;
}

/**
 * Rules every sheet's formulas follow: the only typed numbers are 0, the 8 in `COUNT(...)<8` and the places of
 * ROUND/ROUNDUP; only carry rows (ids `Sheet:id`) read another sheet. Pass the draft book (references as `{id}`).
 */
export function formulaRules(book: Workbook): string[] {
  const errors: string[] = [];
  const resolved = resolveRefs(book);
  book.sheets.forEach((sheet, s) => {
    sheet.rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        if (!cell || cell.formula === undefined) return;
        const where = `${sheet.name} row ${r + 1}: ${cell.id ?? ''}`;
        const bare = cell.formula
          .replace(/\{[^{}]*\}/g, '')
          .replace(/<8/g, '')
          .replace(/(ROUND|ROUNDUP)\(.*,[1-9]\)/g, '');
        for (const m of bare.matchAll(/(?<![\w.])\d+(?:\.\d+)?/g)) {
          if (m[0] !== '0') errors.push(`${where}: typed number ${m[0]} in ${cell.formula}`);
        }
        const isCarry = (cell.id ?? '').includes(':');
        const final = resolved.sheets[s]?.rows[r]?.[c]?.formula ?? '';
        if (!isCarry && final.includes('!')) errors.push(`${where}: reads another sheet in ${final}`);
      });
    });
  });
  return errors;
}
