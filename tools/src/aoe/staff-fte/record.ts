/**
 * Builds one warehouse record per school year from the parsed DATA1 lines.
 *
 * Lines are grouped under their organization, in the order the sheet prints
 * them. Nothing is summed except the statewide totals, which are a check on
 * the file and not a replacement for it. Where a line looks wrong (an
 * "Invalid Code" category, a line repeated for the same organization,
 * category and function) it is kept as AOE published it and named under
 * `discrepancies`.
 *
 * Organizations are joined to the registry on AOE ID, ignoring case: AOE
 * prints five school IDs in lower case ("ps064"). A join that finds nothing
 * leaves `entity` null and lists the organization under `unresolved_orgs`.
 */

import type { RegistryEntity } from '../../registry/types.ts';
import type { StaffLine } from './parse.ts';

export interface OrgLine {
  readonly row: number;
  readonly subclass: string;
  readonly function: string;
  readonly category_no: number;
  readonly category: string;
  readonly total_fte: number;
  readonly staff_fte: number;
  readonly salary: number;
  readonly benefits: number;
}

export interface OrgRecord {
  readonly org_id: string;
  readonly name: string;
  readonly su_id: string;
  readonly su_name: string;
  readonly entity: string | null;
  readonly lines: ReadonlyArray<OrgLine>;
}

export type DiscrepancyKind =
  | 'invalid_code_category'
  | 'repeated_line'
  | 'category_name_conflict'
  | 'org_id_lower_case';

export interface Discrepancy {
  readonly kind: DiscrepancyKind;
  readonly org_id: string;
  readonly rows: ReadonlyArray<number>;
  readonly note: string;
}

export interface StaffFteRecord {
  readonly schema_version: '1.0';
  readonly source: string;
  readonly sheet: 'DATA1';
  readonly fiscal_year: number;
  readonly school_year_as_published: string;
  readonly statewide: {
    readonly lines: number;
    readonly orgs: number;
    readonly total_fte: number;
    readonly staff_fte: number;
    readonly salary: number;
    readonly benefits: number;
  };
  readonly orgs: ReadonlyArray<OrgRecord>;
  readonly discrepancies: ReadonlyArray<Discrepancy>;
  readonly unresolved_orgs: ReadonlyArray<{
    readonly org_id: string;
    readonly name: string;
    readonly note: string;
  }>;
  readonly extracted_by: string;
}

export interface BuildOptions {
  readonly source: string;
  readonly registry: ReadonlyMap<string, RegistryEntity>;
  readonly extracted_by: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** AOE ID (upper case) to registry slug. Two records on one ID would make the join a guess, so it throws. */
export function slugsByAoeId(registry: ReadonlyMap<string, RegistryEntity>): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of registry.values()) {
    if (!e.aoe_org_id) continue;
    const key = e.aoe_org_id.toUpperCase();
    if (out.has(key)) {
      throw new Error(`Registry records ${out.get(key)} and ${e.slug} both carry AOE ID ${e.aoe_org_id}`);
    }
    out.set(key, e.slug);
  }
  return out;
}

export function buildYear(lines: ReadonlyArray<StaffLine>, opts: BuildOptions): StaffFteRecord {
  const years = new Set(lines.map((l) => l.fiscal_year));
  if (years.size !== 1) throw new Error(`Expected lines from one school year, got ${[...years].join(', ')}`);
  const fiscal_year = [...years][0] as number;

  const slugs = slugsByAoeId(opts.registry);
  const byOrg = new Map<string, { head: StaffLine; lines: StaffLine[] }>();
  for (const l of lines) {
    const entry = byOrg.get(l.org_id);
    if (!entry) {
      byOrg.set(l.org_id, { head: l, lines: [l] });
      continue;
    }
    if (entry.head.su_id !== l.su_id || entry.head.org_name !== l.org_name) {
      throw new Error(
        `${l.org_id} appears with two supervisory unions or names in ${fiscal_year} ` +
          `(row ${entry.head.source_row} and row ${l.source_row}); the grouping would hide that`,
      );
    }
    entry.lines.push(l);
  }

  const discrepancies: Discrepancy[] = [];
  const unresolved_orgs: StaffFteRecord['unresolved_orgs'][number][] = [];
  const orgs: OrgRecord[] = [];
  for (const [org_id, { head, lines: ls }] of byOrg) {
    const entity = slugs.get(org_id.toUpperCase()) ?? null;
    if (entity === null) {
      unresolved_orgs.push({
        org_id,
        name: head.org_name,
        note: `AOE ID "${org_id}" matches no registry record. Kept with entity null.`,
      });
    }
    if (entity !== null && org_id !== org_id.toUpperCase()) {
      discrepancies.push({
        kind: 'org_id_lower_case',
        org_id,
        rows: ls.map((l) => l.source_row),
        note: `AOE printed the ID "${org_id}" in lower case; matched to the registry ignoring case.`,
      });
    }
    const seen = new Map<string, number[]>();
    for (const l of ls) {
      const key = `${l.category_no}|${l.function}`;
      seen.set(key, [...(seen.get(key) ?? []), l.source_row]);
      if (l.category === 'Invalid Code') {
        discrepancies.push({
          kind: 'invalid_code_category',
          org_id,
          rows: [l.source_row],
          note: `Category ${l.category_no} is named "Invalid Code" in the file; ${l.total_fte} FTE kept as published.`,
        });
      }
    }
    for (const [key, rows] of seen) {
      if (rows.length > 1) {
        discrepancies.push({
          kind: 'repeated_line',
          org_id,
          rows,
          note: `Category and function "${key}" appear on ${rows.length} lines for this organization; all kept, none merged.`,
        });
      }
    }
    orgs.push({
      org_id,
      name: head.org_name,
      su_id: head.su_id,
      su_name: head.su_name,
      entity,
      lines: ls.map((l) => ({
        row: l.source_row,
        subclass: l.subclass,
        function: l.function,
        category_no: l.category_no,
        category: l.category,
        total_fte: l.total_fte,
        staff_fte: l.staff_fte,
        salary: l.salary,
        benefits: l.benefits,
      })),
    });
  }

  const names = new Map<number, Map<string, number[]>>();
  for (const l of lines) {
    const m = names.get(l.category_no) ?? new Map<string, number[]>();
    m.set(l.category, [...(m.get(l.category) ?? []), l.source_row]);
    names.set(l.category_no, m);
  }
  for (const [no, m] of names) {
    if (m.size > 1) {
      discrepancies.push({
        kind: 'category_name_conflict',
        org_id: '*',
        rows: [...m.values()].map((rows) => rows[0] as number).sort((a, b) => a - b),
        note: `Category ${no} carries ${m.size} names this year: ${[...m.keys()].map((n) => `"${n}"`).join(', ')}.`,
      });
    }
  }

  const sum = (pick: (l: StaffLine) => number): number => round2(lines.reduce((n, l) => n + pick(l), 0));
  const first = lines[0] as StaffLine;
  return {
    schema_version: '1.0',
    source: opts.source,
    sheet: 'DATA1',
    fiscal_year,
    school_year_as_published: `${first.fiscal_year - 1}-${first.fiscal_year}`,
    statewide: {
      lines: lines.length,
      orgs: orgs.length,
      total_fte: sum((l) => l.total_fte),
      staff_fte: sum((l) => l.staff_fte),
      salary: sum((l) => l.salary),
      benefits: sum((l) => l.benefits),
    },
    orgs,
    discrepancies,
    unresolved_orgs,
    extracted_by: opts.extracted_by,
  };
}

/** The year's lines split out of a multi-year parse, keyed by school year. */
export function splitYears(lines: ReadonlyArray<StaffLine>): Map<number, StaffLine[]> {
  const out = new Map<number, StaffLine[]>();
  for (const l of lines) out.set(l.fiscal_year, [...(out.get(l.fiscal_year) ?? []), l]);
  return out;
}
