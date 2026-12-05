/**
 * Household income brackets by Vermont town: 2000 SF3 table P052 and ACS
 * table B19001. Needed because a combined case (Granville-Hancock) has no
 * median to sum: its median is interpolated from the SUMMED brackets
 * (income-median.ts).
 *
 * SOURCES (variable lists read from each dataset's variables.json)
 *
 *   2000 SF3   P052001 total households; P052002-P052017 the 16 brackets
 *              ("Household income in 1999")
 *   ACS 5-yr   B19001_001 total; B19001_002-017 the 16 brackets; every vintage
 *              2009-2024, estimate (E) and margin of error (M)
 *
 * THE 16 BRACKETS ARE THE SAME IN EVERY VINTAGE. The labels of B19001_002E..017E
 * were compared across vintages 2009-2024: identical bounds, only the label
 * punctuation changes (a colon after "Total" from 2019). The brackets are
 * NOMINAL dollars of the data year: 2000 SF3 in 1999 dollars; each ACS vintage
 * in that vintage's own inflation-adjusted dollars (the last year of its
 * 5-year window), exactly as B19013. A "$200,000 or more" household in 2000 is
 * therefore not the same income as one in 2024, and the warehouse does not
 * adjust. Combine brackets only within one vintage.
 *
 * Bounds here are continuous (10000 to 15000 for "$10,000 to $14,999"), the
 * convention the interpolation uses.
 */

import type { RegistryEntity } from '../registry/types.ts';
import { rowGeoid, type CensusRows } from './api.ts';
import { readCell, type AcsValue } from './acs.ts';
import type { Unjoined } from './decennial.ts';
import { joinSubdivisions } from './town-join.ts';

export interface BracketBound {
  readonly lower: number;
  /** null for the open-ended top bracket. */
  readonly upper: number | null;
}

const LOWERS = [
  0, 10000, 15000, 20000, 25000, 30000, 35000, 40000, 45000, 50000, 60000, 75000, 100000, 125000, 150000, 200000,
] as const;

/** The 16 brackets, in table order. Identical for SF3 P052 and ACS B19001 in every vintage. */
export const SF3_INCOME_BRACKETS: readonly BracketBound[] = LOWERS.map((lower, i) => ({
  lower,
  upper: LOWERS[i + 1] ?? null,
}));
export const ACS_INCOME_BRACKETS: readonly BracketBound[] = SF3_INCOME_BRACKETS;

export const SF3_DATASET = '2000/dec/sf3';
const pad3 = (n: number) => String(n).padStart(3, '0');

/** Total households and the 16 brackets: P052001-P052017. */
export function sf3BracketVariables(): string[] {
  return Array.from({ length: 17 }, (_, i) => `P052${pad3(i + 1)}`);
}

/** Estimate and margin for B19001_001-017, in table order. */
export function acsBracketVariables(): string[] {
  return Array.from({ length: 17 }, (_, i) => [`B19001_${pad3(i + 1)}E`, `B19001_${pad3(i + 1)}M`]).flat();
}

function column(table: CensusRows, name: string, where: string): number {
  const at = table.header.indexOf(name);
  if (at < 0) {
    throw new Error(
      `${where}: the table has no ${name} column. Columns present: ${table.header.join(', ')}. ` +
        `Not falling back to a positional read.`,
    );
  }
  return at;
}

export interface Sf3Brackets {
  total: number;
  /** Households per bracket, in SF3_INCOME_BRACKETS order. */
  brackets: number[];
}

export function parseSf3Brackets(table: CensusRows): Map<string, Sf3Brackets> {
  const vars = sf3BracketVariables();
  const at = vars.map((v) => column(table, v, '2000 SF3 brackets'));
  const out = new Map<string, Sf3Brackets>();
  for (const row of table.rows) {
    const geoid = rowGeoid(table, row);
    const where = `2000 SF3 brackets ${geoid}`;
    const counts = vars.map((v, i) => {
      const cell = row[at[i] as number];
      const n = cell === null || cell === undefined || cell === '' ? NaN : Number(cell);
      if (!Number.isInteger(n) || n < 0) throw new Error(`${where}: ${v} is "${String(cell)}", not a household count.`);
      return n;
    });
    const [total, ...brackets] = counts as [number, ...number[]];
    const sum = brackets.reduce((a, b) => a + b, 0);
    if (sum !== total) {
      throw new Error(`${where}: the 16 brackets add up to ${sum} but the total is ${total}. A cell code is wrong.`);
    }
    out.set(geoid, { total, brackets });
  }
  return out;
}

export interface AcsBrackets {
  total: AcsValue;
  /** One estimate and margin per bracket, in ACS_INCOME_BRACKETS order. */
  brackets: AcsValue[];
}

/**
 * ACS B19001 for one vintage. Sentinels become `estimate: null` with a
 * `blank_reason` (as in acs.ts); a missing margin beside a real estimate keeps
 * the estimate with `moe: null`. Brackets must add up to the total wherever
 * none is blank.
 */
export function parseAcsBrackets(table: CensusRows, vintage: number): Map<string, AcsBrackets> {
  const base = `ACS ${vintage} brackets`;
  const cols = Array.from({ length: 17 }, (_, i) => ({
    e: column(table, `B19001_${pad3(i + 1)}E`, base),
    m: column(table, `B19001_${pad3(i + 1)}M`, base),
    code: `B19001_${pad3(i + 1)}`,
  }));
  const out = new Map<string, AcsBrackets>();
  for (const row of table.rows) {
    const geoid = rowGeoid(table, row);
    const where = `${base} ${geoid}`;
    const values = cols.map((c): AcsValue => {
      const estimate = readCell(row[c.e], `${c.code}E`, where);
      if (estimate.kind === 'sentinel') return { estimate: null, moe: null, blank_reason: estimate.reason };
      const moe = readCell(row[c.m], `${c.code}M`, where);
      return { estimate: estimate.value, moe: moe.kind === 'number' ? moe.value : null };
    });
    const [total, ...brackets] = values as [AcsValue, ...AcsValue[]];
    if (values.every((v) => v.estimate !== null)) {
      const sum = brackets.reduce((n, b) => n + (b.estimate as number), 0);
      if (sum !== total.estimate) {
        throw new Error(`${where}: the 16 brackets add up to ${sum} but the total is ${total.estimate}.`);
      }
    }
    out.set(geoid, { total, brackets });
  }
  return out;
}

export interface BracketsAcsInput {
  readonly vintage: number;
  readonly towns: ReadonlyMap<string, AcsBrackets>;
  readonly names: ReadonlyMap<string, string>;
}

export interface BracketsInput {
  readonly decennial2000: {
    readonly towns: ReadonlyMap<string, Sf3Brackets>;
    readonly names: ReadonlyMap<string, string>;
  } | null;
  readonly acs: readonly BracketsAcsInput[];
}

export interface BracketsWarehouseTown {
  entity: string;
  /** The latest period's GEOID. */
  geoid: string;
  /** "2000" for SF3, "acs-<vintage>" for each ACS vintage. */
  geoid_by_period: Record<string, string>;
  decennial_2000?: Sf3Brackets;
  acs: Record<string, AcsBrackets>;
}

export interface BracketsUnjoined extends Omit<Unjoined, 'year'> {
  period: string;
}

/** Joins by registry name (so respelled towns line up), listing every unjoined subdivision by name. */
export function assembleBrackets(
  input: BracketsInput,
  registry: ReadonlyMap<string, RegistryEntity>,
): { towns: BracketsWarehouseTown[]; unjoined: BracketsUnjoined[] } {
  const byEntity = new Map<string, BracketsWarehouseTown>();
  const unjoined: BracketsUnjoined[] = [];

  const place = <T>(
    period: string,
    towns: ReadonlyMap<string, T>,
    names: ReadonlyMap<string, string>,
    set: (record: BracketsWarehouseTown, value: T) => void,
  ): void => {
    const subdivisions = [...towns.keys()].map((geoid) => ({ geoid, name: names.get(geoid) ?? geoid }));
    for (const joined of joinSubdivisions(subdivisions, registry)) {
      if (!joined.entity) {
        unjoined.push({ geoid: joined.geoid, name: joined.name, period });
        continue;
      }
      let record = byEntity.get(joined.entity);
      if (!record) {
        record = { entity: joined.entity, geoid: joined.geoid, geoid_by_period: {}, acs: {} };
        byEntity.set(joined.entity, record);
      }
      record.geoid = joined.geoid;
      record.geoid_by_period[period] = joined.geoid;
      set(record, towns.get(joined.geoid) as T);
    }
  };

  if (input.decennial2000) {
    place('2000', input.decennial2000.towns, input.decennial2000.names, (r, v) => {
      r.decennial_2000 = v;
    });
  }
  for (const { vintage, towns, names } of [...input.acs].sort((a, b) => a.vintage - b.vintage)) {
    place(`acs-${vintage}`, towns, names, (r, v) => {
      r.acs[String(vintage)] = v;
    });
  }

  const order = (p: string) => (p === '2000' ? 0 : Number(p.slice(4)));
  unjoined.sort((a, b) => order(a.period) - order(b.period) || a.geoid.localeCompare(b.geoid));
  return {
    towns: [...byEntity.values()].sort((a, b) => a.entity.localeCompare(b.entity)),
    unjoined,
  };
}
